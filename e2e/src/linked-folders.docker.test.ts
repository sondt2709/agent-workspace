// The linked folders on 2 awd containers (openspec knowledge-linked-folders): macbook-pro links a
// folder, ubuntu-01 gets it at its default path, and its agent gets that path. Then an edit on each
// side, a new ignore rule, "Delete copies", a restart with a missing folder, a new path, the unlink,
// the ignore rules from the app on each computer, and the edit of the card. Run it with "task e2e". Each step writes one "EVIDENCE {json}" line to stdout.
import type { SyncStatusReply, Task } from "@aw/client";
import type { PairingView } from "@aw/client/identity";
import type { LinkedFolder, LinkedFolderList, LinkedFolderPreview } from "@aw/client/knowledge";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { aw, awJson, compose, exec, waitFor, WORKSPACE, type Device } from "./compose.ts";

const A: Device = "macbook-pro";
const B: Device = "ubuntu-01";
const NOTES = "/aw/team-notes";
/** The default path on the other computer: next to the workspace folder. */
const NOTES_B = `${WORKSPACE}-linked/team-notes`;
const SECRET = "synthetic-key-value";

function evidence(step: string, data: Record<string, unknown>): void {
  process.stdout.write(`EVIDENCE ${JSON.stringify({ step, ...data })}\n`);
}

const status = (device: Device) => awJson<SyncStatusReply>(device, ["sync", "status"]);
const folders = async (device: Device) =>
  (await awJson<LinkedFolderList>(device, ["kb", "folders"])).folders;
const folder = async (device: Device): Promise<LinkedFolder | undefined> =>
  (await folders(device))[0];

async function write(device: Device, path: string, content: string): Promise<void> {
  const result = await exec(
    device,
    ["sh", "-c", 'mkdir -p "$(dirname "$1")" && cat > "$1"', "sh", path],
    content,
  );
  if (result.code !== 0) throw new Error(result.stderr);
}

async function read(device: Device, path: string): Promise<string | null> {
  const result = await exec(device, ["cat", path]);
  return result.code === 0 ? result.stdout : null;
}

/** A request of the desktop app: the CLI has no command that writes the ignore rules. */
const REQUEST = `
const [method, path, body] = process.argv.slice(1);
const options = { socketPath: "/aw/state/run/awd.sock", path, method, headers: { "content-type": "application/json" } };
const request = require("node:http").request(options, (reply) => {
  reply.pipe(process.stdout);
  reply.on("end", () => { process.exitCode = reply.statusCode === 200 ? 0 : 1; });
});
request.end(body);`;
async function api<T>(device: Device, method: string, path: string, body: unknown): Promise<T> {
  const url = `/v1/workspaces/-/knowledge/folders${path}`;
  const result = await exec(device, ["node", "-e", REQUEST, method, url, JSON.stringify(body)]);
  if (result.code !== 0) throw new Error(`${method} ${url}: ${result.stdout}${result.stderr}`);
  return JSON.parse(result.stdout) as T;
}

/** The files of a linked folder, without the files of the sync engine. */
async function list(device: Device, path: string): Promise<string[]> {
  const result = await exec(device, [
    "find",
    path,
    "-type",
    "f",
    "-not",
    "-path",
    "*/.stfolder*",
    "-not",
    "-name",
    ".stignore",
    "-printf",
    "%P\n",
  ]);
  return result.stdout.split("\n").filter(Boolean).sort();
}

const has = (device: Device, path: string, content: string, what: string) =>
  waitFor(async () => (await read(device, path)) === content, 90_000, what, 500);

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
  expect((await aw(A, ["workspace", "init", WORKSPACE, "--name", "demo"])).code).toBe(0);
  for (const slug of ["billing-api", "web-shop"]) {
    expect((await aw(A, ["project", "add", slug])).code).toBe(0);
  }
  await waitFor(
    async () =>
      (await exec(A, ["test", "-f", `${WORKSPACE}/tasks/devices/${A}/device.yaml`])).code === 0,
    30_000,
    "the own record of A",
  );
  const offer = await awJson<PairingView>(A, ["device", "add", "--no-wait"]);
  const joined = await awJson<PairingView>(B, [
    "pair",
    offer.code!,
    "--path",
    WORKSPACE,
    "--no-wait",
  ]);
  await waitFor(
    async () =>
      (await aw(A, ["--json", "device", "approve", offer.id, joined.check_code!])).code === 0,
    60_000,
    "the approval of ubuntu-01",
    1000,
  );
  await waitFor(
    async () => (await status(A)).peers.find((p) => p.device === B && p.connected),
    120_000,
    "A connected to B",
  );
}, 900_000);

afterAll(async () => {
  await compose(["down", "-v", "--remove-orphans"]);
});

describe("a linked folder on 2 computers", () => {
  it("1. the preview changes nothing, and names the files and the computers", async () => {
    await write(A, `${NOTES}/README.md`, "# Team notes\n");
    await write(A, `${NOTES}/docs/deploy.md`, "The deploy of the invoice service.\n");
    await write(A, `${NOTES}/logs/run.log`, "log 1\n");
    await write(A, `${NOTES}/logs/keep.txt`, "keep\n");
    await write(A, `${NOTES}/.env`, `KEY=${SECRET}\n`);
    await write(A, `${NOTES}/node_modules/a/index.js`, "x\n");
    await write(A, `${NOTES}/build/out.bin`, "x\n");
    await write(A, `${NOTES}/.gitignore`, "build/\n");
    const preview = await aw(A, ["kb", "link", NOTES]);
    expect(preview.code).toBe(1);
    expect(preview.stdout).toContain("5 files");
    expect(preview.stdout).toContain(`AW syncs the files to: ${B}`);
    expect(await folders(A)).toEqual([]);
    evidence("preview", { text: preview.stdout });
  }, 60_000);

  it("2. ubuntu-01 gets the files at its default path, and no ignored file", async () => {
    const linked = await awJson<LinkedFolder>(A, [
      "kb",
      "link",
      NOTES,
      "--yes",
      "--description",
      "How the team works",
      "--start",
      "README.md",
      "--project",
      "billing-api",
    ]);
    expect(linked).toMatchObject({ folder: NOTES, origin: true });
    await has(B, `${NOTES_B}/docs/deploy.md`, "The deploy of the invoice service.\n", "the files");
    await waitFor(async () => (await folder(B))?.state === "synced", 60_000, "synced on B", 500);
    expect(await list(B, NOTES_B)).toEqual([
      ".gitignore",
      "README.md",
      "docs/deploy.md",
      "logs/keep.txt",
      "logs/run.log",
    ]);
    // The card has no path of a computer, and the key value is nowhere on B.
    const card = await read(B, `${WORKSPACE}/knowledge/${linked.card}`);
    expect(card).not.toContain("/aw/");
    expect((await exec(B, ["grep", "-rl", SECRET, "/aw"])).stdout).toBe("");
    evidence("linked", { b: await folder(B), files: await list(B, NOTES_B), card });
  }, 180_000);

  it("3. the agent context of each computer has the path of that computer", async () => {
    const make = async (project: string) =>
      (
        await awJson<{ task: Task }>(A, [
          "task",
          "create",
          "--project",
          project,
          "--title",
          `Task of ${project}`,
          "--first-message",
          "Read the notes",
        ])
      ).task;
    const own = await make("billing-api");
    const other = await make("web-shop");
    const context = async (device: Device, task: Task) =>
      (await aw(device, ["kb", "context", task.id])).stdout;
    await waitFor(async () => (await context(B, other)) !== "", 60_000, "the tasks on B", 500);
    const onB = await context(B, own);
    expect(onB).toContain(NOTES_B);
    expect(onB).toContain("How the team works");
    expect(await context(A, own)).toContain(`${NOTES}`);
    expect(await context(A, own)).not.toContain(NOTES_B);
    expect(await context(B, other)).not.toContain(NOTES_B);
    const search = await aw(B, ["kb", "search", "invoice"]);
    expect(search.stdout).toContain(`${NOTES_B}/docs/deploy.md:1`);
    evidence("context", { b: onB, search: search.stdout });
  }, 120_000);

  it("4. an edit on each computer arrives on the other one", async () => {
    await write(B, `${NOTES_B}/docs/from-b.md`, "From ubuntu-01\n");
    await has(A, `${NOTES}/docs/from-b.md`, "From ubuntu-01\n", "the file of B on A");
    await write(A, `${NOTES}/README.md`, "# Team notes 2\n");
    await has(B, `${NOTES_B}/README.md`, "# Team notes 2\n", "the edit of A on B");
    evidence("both ways", { a: await list(A, NOTES), b: await list(B, NOTES_B) });
  }, 200_000);

  it("5. a new rule keeps the old copies until the person deletes them", async () => {
    await write(A, `${NOTES}/.awignore`, "*.log\n");
    // The health of B names the copy on the screen of A.
    const seen = await waitFor(
      async () =>
        (await folder(A))?.computers.find((c) => c.device === B && c.ignored_copies === 1),
      180_000,
      "the copy of B on A",
      1000,
    );
    expect(seen.ignored_paths).toEqual(["logs/run.log"]);
    expect(await read(B, `${NOTES_B}/logs/run.log`)).toBe("log 1\n");
    // A new log of A does not sync.
    await write(A, `${NOTES}/logs/new.log`, "new\n");
    expect((await aw(A, ["kb", "clean", "team-notes"])).code).toBe(0);
    await waitFor(
      async () => (await read(B, `${NOTES_B}/logs/run.log`)) === null,
      120_000,
      "the delete on B",
      500,
    );
    // The computer that linked the folder keeps its file, and the other file of the folder stays.
    expect(await read(A, `${NOTES}/logs/run.log`)).toBe("log 1\n");
    expect(await read(B, `${NOTES_B}/logs/keep.txt`)).toBe("keep\n");
    expect(await read(B, `${NOTES_B}/logs/new.log`)).toBeNull();
    evidence("clean", { before: seen, a: await list(A, NOTES), b: await list(B, NOTES_B) });
  }, 400_000);

  it("6. a missing folder on ubuntu-01 deletes nothing on macbook-pro, also after a restart", async () => {
    const before = await list(A, NOTES);
    expect((await exec(B, ["mv", NOTES_B, "/aw/moved-notes"])).code).toBe(0);
    await compose(["restart", B]);
    await waitFor(async () => (await status(B)).engine === "running", 60_000, "the engine of B");
    await waitFor(async () => (await folder(B))?.state === "missing", 60_000, "missing on B", 500);
    await waitFor(
      async () => (await status(A)).peers.find((p) => p.device === B && p.connected),
      120_000,
      "A connected to B again",
    );
    await write(A, `${NOTES}/docs/later.md`, "Later\n");
    await new Promise((resolve) => setTimeout(resolve, 10_000));
    expect(await list(A, NOTES)).toEqual([...before, "docs/later.md"].sort());
    expect((await exec(B, ["test", "-e", NOTES_B])).code).toBe(1);

    // The person gives the new path. The files are there, and the new file arrives.
    expect((await aw(B, ["kb", "edit", "team-notes", "--path", "/aw/moved-notes"])).code).toBe(0);
    await has(B, "/aw/moved-notes/docs/later.md", "Later\n", "the new file at the new path");
    expect(await list(A, NOTES)).toEqual([...before, "docs/later.md"].sort());
    evidence("missing", { a: await list(A, NOTES), b: await list(B, "/aw/moved-notes") });
  }, 400_000);

  it("7. the unlink stops the sync on both computers and keeps the files", async () => {
    expect((await aw(A, ["kb", "unlink", "team-notes"])).code).toBe(0);
    await waitFor(async () => (await folders(B)).length === 0, 90_000, "the unlink on B", 500);
    await write(A, `${NOTES}/after.md`, "After\n");
    await new Promise((resolve) => setTimeout(resolve, 10_000));
    expect(await read(B, "/aw/moved-notes/after.md")).toBeNull();
    expect(await read(B, "/aw/moved-notes/README.md")).toBe("# Team notes 2\n");
    expect(await read(A, `${NOTES}/README.md`)).toBe("# Team notes 2\n");
    expect((await exec(B, ["test", "-e", "/aw/moved-notes/.stfolder"])).code).toBe(1);
    evidence("unlink", { a: await list(A, NOTES), b: await list(B, "/aw/moved-notes") });
  }, 200_000);

  it("8. the rules of the app apply before the first file leaves, and change on each computer", async () => {
    const media = "/aw/media";
    const mediaB = `${WORKSPACE}-linked/media`;
    await write(A, `${media}/plan.md`, "Plan\n");
    await write(A, `${media}/drafts/one.md`, "One\n");
    await write(A, `${media}/recordings/call.txt`, `${SECRET}\n`);
    const first = await api<LinkedFolderPreview>(A, "POST", "/preview", { path: media });
    const rule = first.folders.find((f) => f.path === "recordings")!.rule!;
    const text = `${rule}\n`;
    const next = await api<LinkedFolderPreview>(A, "POST", "/preview", {
      path: media,
      ignore: text,
    });
    expect([first.files, next.files]).toEqual([3, 2]);
    expect(await list(A, media)).not.toContain(".awignore");
    const linked = await api<LinkedFolder>(A, "POST", "", {
      path: media,
      name: "media",
      ignore: { text, base: first.ignore.hash },
    });
    await has(B, `${mediaB}/plan.md`, "Plan\n", "the files of media");
    await has(B, `${mediaB}/.awignore`, text, "the rules on B");
    await waitFor(async () => (await folder(B))?.state === "synced", 60_000, "synced on B", 500);
    const files = await list(B, mediaB);
    expect(files).toEqual([".awignore", "drafts/one.md", "plan.md"]);
    expect((await exec(B, ["grep", "-rl", SECRET, "/aw"])).stdout).toBe("");

    // The person changes the rules on the other computer.
    const onB = await api<LinkedFolderPreview>(B, "POST", `/${linked.id}/preview`, {});
    expect(onB.ignore.text).toBe(text);
    // awd names the line that it does not use as written, so the test sees when A has the new rules.
    const both = `${text}/drafts/\n[[:x:]]\n`;
    await api(B, "PATCH", `/${linked.id}`, { ignore: { text: both, base: onB.ignore.hash } });
    await has(A, `${media}/.awignore`, both, "the rules of B on A");
    await waitFor(
      async () => (await folder(A))?.rules.some((r) => r.line === 3),
      90_000,
      "the new rules in awd of A",
      500,
    );
    await new Promise((resolve) => setTimeout(resolve, 3_000));
    await write(A, `${media}/drafts/two.md`, "Two\n");
    await write(A, `${media}/last.md`, "Last\n");
    await has(B, `${mediaB}/last.md`, "Last\n", "the last file");
    expect(await list(B, mediaB)).not.toContain("drafts/two.md");
    evidence("rules", { preview: next, files, b: await list(B, mediaB) });
  }, 400_000);

  it("9. an edit of the card moves no file, also when the delete of the old card comes first", async () => {
    const media = "/aw/media";
    const mediaB = `${WORKSPACE}-linked/media`;
    const before = { a: await list(A, media), b: await list(B, mediaB) };
    const onB = (what: string, seen: (f: LinkedFolder) => boolean) =>
      waitFor(
        async () => {
          const at = await folder(B);
          return at?.state === "synced" && seen(at) ? at : undefined;
        },
        90_000,
        what,
        500,
      );
    const edit = (device: Device, ...argv: string[]) =>
      awJson<LinkedFolder>(device, ["kb", "edit", "media", ...argv]);

    // The other computer edits too: it checks the start file in its own copy.
    expect((await aw(B, ["kb", "edit", "media", "--start", "PLAN.md"])).code).toBe(2);
    await edit(B, "--start", "plan.md");
    await waitFor(async () => (await folder(A))?.start === "plan.md", 90_000, "the edit of B", 500);
    await edit(A, "--name", "handbook", "--description", "Runbooks");
    const named = await onB("the new name", (f) => f.name === "handbook");
    expect(named).toMatchObject({ description: "Runbooks", start: "plan.md", folder: mediaB });

    const moved = await awJson<LinkedFolder>(A, [
      ..."kb edit handbook --project billing-api".split(" "),
    ]);
    expect(moved).toMatchObject({ card: "projects/billing-api/media.md", folder: media });
    const own = await onB("the card of the project", (f) => f.project === "billing-api");
    expect(own).toMatchObject({ id: named.id, folder: mediaB });
    expect(await read(B, `${WORKSPACE}/knowledge/shared/media.md`)).toBeNull();
    expect({ a: await list(A, media), b: await list(B, mediaB) }).toEqual(before);

    // The delete arrives first: the folder stops, then starts again at the same path.
    const knowledge = `${WORKSPACE}/knowledge`;
    const card = (await read(A, `${knowledge}/${moved.card}`))!;
    expect((await exec(A, ["rm", `${knowledge}/${moved.card}`])).code).toBe(0);
    await waitFor(async () => (await folders(B)).length === 0, 90_000, "no card on B", 500);
    await write(B, `${mediaB}/while-off.md`, "Off\n");
    await write(A, `${knowledge}/shared/media.md`, card);
    const back = await onB("the card again", (f) => f.project === null);
    expect(back).toMatchObject({ id: named.id, folder: mediaB });
    await has(A, `${media}/while-off.md`, "Off\n", "the file that B wrote with no card");
    await write(A, `${media}/last.md`, "Last 2\n");
    await has(B, `${mediaB}/last.md`, "Last 2\n", "the edit of A");
    expect({ a: await list(A, media), b: await list(B, mediaB) }).toEqual({
      a: [...before.a, "while-off.md"].sort(),
      b: [...before.b, "while-off.md"].sort(),
    });
    evidence("edit", { named, moved, back, before, b: await list(B, mediaB) });
  }, 400_000);
});
