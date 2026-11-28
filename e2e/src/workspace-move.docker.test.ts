// "Move folder" and "Change folder" on 2 awd containers (e2e/compose.yaml; openspec
// workspace-move). macbook-pro moves its workspace folder to another file system (a tmpfs at
// /mnt/disk), then the person moves it with a plain mv and points AW to it again. ubuntu-01 keeps
// each file and gets no conflict copy. Run it with "task e2e". Each step writes one
// "EVIDENCE {json}" line to stdout.
import type { SyncStatusReply, Task, WorkspaceSummary } from "@aw/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  aw,
  awJson,
  compose,
  copyBetween,
  exec,
  waitFor,
  WORKSPACE,
  type Device,
} from "./compose.ts";

const A: Device = "macbook-pro";
const B: Device = "ubuntu-01";
const PROJECT_SLUG = "demo-api";
/** The new folder on the other file system of macbook-pro. */
const DISK = "/mnt/disk/demo";
/** The folder of the plain mv. */
const MOVED = "/mnt/disk/demo-moved";

function evidence(step: string, data: Record<string, unknown>): void {
  process.stdout.write(`EVIDENCE ${JSON.stringify({ step, ...data })}\n`);
}

async function sh(device: Device, script: string, ...args: string[]): Promise<string> {
  const result = await exec(device, ["sh", "-c", script, "sh", ...args]);
  if (result.code !== 0) throw new Error(`${script}: ${result.stderr}`);
  return result.stdout;
}

const status = (device: Device) => awJson<SyncStatusReply>(device, ["sync", "status"]);
const tasks = (device: Device) => awJson<Task[]>(device, ["task", "list"]);
const spaces = (device: Device) => awJson<WorkspaceSummary[]>(device, ["workspace", "list"]);
/** The count of files below the tasks folder of a workspace folder. */
const fileCount = async (device: Device, root: string) =>
  Number((await sh(device, 'find "$1/tasks" -type f | wc -l', root)).trim());
const conflictCopies = async (device: Device, root: string) =>
  (await sh(device, 'find "$1" -name "*.sync-conflict-*"', root)).trim();

async function createTask(device: Device, title: string): Promise<Task> {
  return awJson<{ task: Task }>(device, [
    "task",
    "create",
    "--project",
    PROJECT_SLUG,
    "--title",
    title,
    "--first-message",
    title,
  ]).then((reply) => reply.task);
}

beforeAll(async () => {
  await compose(["down", "-v", "--remove-orphans"]);
  const up = await compose(["up", "-d", "--build"]);
  if (up.code !== 0) throw new Error(`docker compose up failed: ${up.stderr}`);
  for (const device of [A, B]) {
    await waitFor(
      async () => (await status(device)).engine === "running",
      60_000,
      `engine on ${device}`,
    );
  }
}, 600_000);

afterAll(async () => {
  await compose(["down", "-v", "--remove-orphans"]);
});

describe("move a workspace folder between file systems", () => {
  let first: Task;

  it("1. syncs a workspace between the 2 devices", async () => {
    expect((await aw(A, ["workspace", "init", WORKSPACE, "--name", "demo"])).code).toBe(0);
    expect((await aw(A, ["project", "add", PROJECT_SLUG])).code).toBe(0);
    await exec(B, ["mkdir", "-p", `${WORKSPACE}/tasks`]);
    await copyBetween(A, B, WORKSPACE, ["tasks/workspace.yaml", "tasks/schemas"]);
    expect((await aw(B, ["workspace", "init", WORKSPACE])).code).toBe(0);
    const [idA, idB] = [(await status(A)).sync_id!, (await status(B)).sync_id!];
    const peer = (device: Device, id: string, name: Device, role: string) =>
      aw(device, [
        "sync",
        "peer",
        "add",
        id,
        `tcp://${name}:22300`,
        "--name",
        name,
        "--role",
        role,
      ]);
    expect((await peer(A, idB, B, "remote")).code).toBe(0);
    expect((await peer(B, idA, A, "local")).code).toBe(0);
    await waitFor(async () => (await status(A)).peers[0]?.connected, 30_000, "A connected to B");
    first = await createTask(A, "Made before the move");
    await waitFor(
      async () => (await tasks(B)).some((t) => t.id === first.id),
      60_000,
      "the first task on ubuntu-01",
    );
    evidence("synced", { task: first.key, files_b: await fileCount(B, WORKSPACE) });
  }, 180_000);

  it("2. moves the folder to another file system, and ubuntu-01 loses no file", async () => {
    const filesBefore = await fileCount(B, WORKSPACE);
    const df = await sh(A, 'stat -f -c %T "$1" "$2"', WORKSPACE, "/mnt/disk");
    const result = await aw(A, ["workspace", "move", DISK]);
    expect(result.code, result.stderr).toBe(0);
    expect(result.stdout).toContain(`Moved the workspace demo to ${DISK}`);
    expect((await exec(A, ["test", "-e", WORKSPACE])).code).not.toBe(0);
    const [ws] = await spaces(A);
    expect(ws).toMatchObject({ path: DISK, ready: true });
    // A task of ubuntu-01 after the move arrives in the new folder of macbook-pro.
    const after = await createTask(B, "Made after the move");
    await waitFor(
      async () => (await tasks(A)).some((t) => t.id === after.id),
      60_000,
      "the task of ubuntu-01 on macbook-pro",
    );
    expect((await exec(A, ["test", "-f", `${DISK}/tasks/${after.id}/task.yaml`])).code).toBe(0);
    expect(await fileCount(B, WORKSPACE)).toBeGreaterThanOrEqual(filesBefore);
    expect((await tasks(B)).map((t) => t.id)).toContain(first.id);
    expect(await conflictCopies(B, WORKSPACE)).toBe("");
    expect(await conflictCopies(A, DISK)).toBe("");
    evidence("moved", {
      file_systems: df.trim().split("\n"),
      stdout: result.stdout.trim(),
      files_b_before: filesBefore,
      files_b_after: await fileCount(B, WORKSPACE),
    });
  }, 180_000);

  it("3. a plain mv gives folder missing, sends no delete, and Change folder brings it back", async () => {
    const filesBefore = await fileCount(B, WORKSPACE);
    await sh(A, 'mv "$1" "$2"', DISK, MOVED);
    await waitFor(
      async () => (await spaces(A))[0]?.folder_problem?.code === "missing",
      60_000,
      "the state folder missing on macbook-pro",
    );
    const statusText = (await aw(A, ["status"])).stdout;
    expect(statusText).toContain(`Folder missing: ${DISK}`);
    // awd wrote nothing at the old path, and ubuntu-01 keeps each file.
    await new Promise((resolve) => setTimeout(resolve, 15_000));
    expect((await exec(A, ["test", "-e", DISK])).code).not.toBe(0);
    expect(await fileCount(B, WORKSPACE)).toBeGreaterThanOrEqual(filesBefore);
    const set = await aw(A, ["workspace", "set-folder", MOVED]);
    expect(set.code, set.stderr).toBe(0);
    const third = await createTask(B, "Made after Change folder");
    await waitFor(
      async () => (await tasks(A)).some((t) => t.id === third.id),
      60_000,
      "the third task on macbook-pro",
    );
    expect((await exec(A, ["test", "-f", `${MOVED}/tasks/${third.id}/task.yaml`])).code).toBe(0);
    expect(await conflictCopies(B, WORKSPACE)).toBe("");
    evidence("set-folder", {
      status: statusText.split("\n").filter((l) => l.includes("Folder")),
      stdout: set.stdout.trim(),
      files_b_before: filesBefore,
      files_b_after: await fileCount(B, WORKSPACE),
    });
  }, 180_000);
});
