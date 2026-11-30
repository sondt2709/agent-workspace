// Tests of the folder check, the state "folder missing", Change folder and Move folder (openspec
// workspace-move).
import { SetupClient } from "@aw/client/setup";
import { FakeClock } from "@aw/core";
import { cp, lstat, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { startTestDaemon, waitFor, type TestDaemon } from "../testing.ts";
import { OPEN_RETRY_MS } from "./daemon.ts";

let d: TestDaemon;

afterEach(async () => {
  await d?.close();
});

const exists = (path: string) =>
  lstat(path).then(
    () => true,
    () => false,
  );

describe("folder check", () => {
  it("creates no file at the old path when the folder is missing at a start", async () => {
    d = await startTestDaemon({ workspace: true });
    const [ws] = await d.client.workspaces();
    await d.server.close();
    const moved = join(d.userHome, "Moved");
    await rename(d.folder, moved);
    await d.restart();
    expect(await exists(d.folder)).toBe(false);
    const [after] = await d.client.workspaces();
    expect(after).toMatchObject({ id: ws!.id, ready: false, path: d.folder });
    expect(after!.folder_problem).toMatchObject({ code: "missing" });
    // Move the folder back for close().
    await rename(moved, d.folder);
  });

  it("gives the state folder missing after a plain mv while awd runs, and no stub", async () => {
    d = await startTestDaemon({ workspace: true });
    const moved = join(d.userHome, "Moved");
    await rename(d.folder, moved);
    // The heartbeat writes into the workspace folder: the old path must stay missing.
    await d.server.daemon.heartbeatOnce();
    expect(await exists(d.folder)).toBe(false);
    const [after] = await d.client.workspaces();
    expect(after).toMatchObject({ ready: false });
    expect(after!.folder_problem).toMatchObject({ code: "missing" });
    const status = await d.aw(["status"]);
    expect(status.stdout).toContain(`Folder missing: ${d.folder}`);
    expect(status.stdout).toContain("workspace set-folder <new path>, or aw --workspace");
    await rename(moved, d.folder);
  });

  it("keeps the name, and opens the workspace again when the folder comes back", async () => {
    const clock = new FakeClock("2026-11-29T10:00:00.000Z");
    d = await startTestDaemon({ clock, workspace: true });
    await d.client.createTask("-", {
      project: "billing-api",
      title: "Check the move",
      first_message: "x",
    });
    await d.server.close();
    const moved = join(d.userHome, "Moved");
    await rename(d.folder, moved);
    await d.restart();
    const [missing] = await d.client.workspaces();
    // The name comes from the local index: the page "The folder of acme is missing".
    expect(missing).toMatchObject({
      name: "acme",
      ready: false,
      folder_problem: { code: "missing" },
    });
    // A disk that the person mounts again: the same path is back.
    await rename(moved, d.folder);
    clock.advance(OPEN_RETRY_MS);
    await waitFor(async () => (await d.client.workspaces())[0]!.ready);
    const [open] = await d.client.workspaces();
    expect(open).toMatchObject({ name: "acme", tasks: 1, folder_problem: null, error: null });
  });

  it("removes a workspace whose folder is missing", async () => {
    d = await startTestDaemon({ workspace: true });
    const [ws] = await d.client.workspaces();
    await d.server.close();
    const moved = join(d.userHome, "Moved");
    await rename(d.folder, moved);
    await d.restart();
    const reply = await new SetupClient(d.client).removeWorkspace(ws!.id);
    expect(reply).toMatchObject({ id: ws!.id, files_kept: true });
    expect(await d.client.workspaces()).toEqual([]);
    const config = parse(await readFile(join(d.home, "config.yaml"), "utf8")) as {
      workspaces: unknown[];
    };
    expect(config.workspaces).toEqual([]);
    expect(await exists(d.folder)).toBe(false);
    await rename(moved, d.folder);
  });
});

const tasksPath = async (d: TestDaemon) => {
  const config = parse(await readFile(join(d.home, "config.yaml"), "utf8")) as {
    workspaces: { id: string; path: string }[];
  };
  return config.workspaces.map((w) => w.path);
};

describe("Change folder", () => {
  it("registers the moved folder, and the tasks are back", async () => {
    d = await startTestDaemon({ workspace: true });
    await d.client.createTask("-", {
      project: "billing-api",
      title: "Keep me",
      first_message: "x",
    });
    const moved = join(d.userHome, "Work", "acme");
    await mkdir(join(d.userHome, "Work"), { recursive: true });
    await rename(d.folder, moved);
    await d.server.daemon.heartbeatOnce();
    const result = await d.aw(["workspace", "set-folder", moved]);
    expect(result.code, result.stderr).toBe(0);
    expect(result.stdout).toContain(`The workspace acme uses the folder ${moved} now.`);
    const [ws] = await d.client.workspaces();
    expect(ws).toMatchObject({ path: moved, ready: true, tasks: 1, folder_problem: null });
    expect(await tasksPath(d)).toEqual([moved]);
    // The heartbeat writes into the new folder, and the old path stays missing.
    await d.server.daemon.heartbeatOnce();
    expect(await exists(join(moved, "tasks", "devices", "macbook-pro"))).toBe(true);
    expect(await exists(d.folder)).toBe(false);
    await rename(moved, d.folder);
  });

  it("finds the workspace by its name after an open retry (openspec fix-missing-root-merge)", async () => {
    const clock = new FakeClock("2026-11-30T10:00:00.000Z");
    d = await startTestDaemon({ clock, workspace: true });
    const moved = join(d.userHome, "Work", "acme");
    await mkdir(join(d.userHome, "Work"), { recursive: true });
    await rename(d.folder, moved);
    await d.server.daemon.heartbeatOnce();
    // The open retry puts a new service with no view in the slot. The name still selects the
    // workspace: awd answers not_ready (found, not open), never not_found.
    const lookup = () => {
      try {
        d.server.daemon.workspace("acme");
        return "open";
      } catch (error) {
        return (error as { code?: string }).code;
      }
    };
    expect(lookup()).toBe("not_ready");
    clock.advance(OPEN_RETRY_MS);
    for (let i = 0; i < 10; i++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(lookup()).toBe("not_ready");
    }
    const result = await d.aw(["--workspace", "acme", "workspace", "set-folder", moved]);
    expect(result.code, result.stderr).toBe(0);
    expect(result.stdout).toContain(`The workspace acme uses the folder ${moved} now.`);
    await rename(moved, d.folder);
  });

  it("refuses a valid current folder, and a folder of another workspace", async () => {
    d = await startTestDaemon({ workspace: true });
    const valid = await d.aw(["workspace", "set-folder", join(d.userHome, "x")]);
    expect(valid.code).not.toBe(0);
    expect(valid.stderr).toContain("aw workspace move");
    const other = await d.client.initWorkspace({ path: join(d.userHome, "other"), name: "other" });
    const moved = join(d.userHome, "Moved");
    await rename(d.folder, moved);
    await d.server.daemon.heartbeatOnce();
    const setup = new SetupClient(d.client);
    const [acme] = (await d.client.workspaces()).filter((w) => w.name === "acme");
    const error = await setup
      .setWorkspaceFolder(acme!.id, { path: other.workspace.path })
      .catch((e: unknown) => e as Error);
    expect((error as Error).message).toContain("has the workspace other");
    expect(await tasksPath(d)).toContain(d.folder);
    await rename(moved, d.folder);
  });
});

describe("Move folder", () => {
  it("moves the workspace into a location on the same disk", async () => {
    d = await startTestDaemon({ workspace: true });
    await d.client.createTask("-", {
      project: "billing-api",
      title: "Keep me",
      first_message: "x",
    });
    const result = await d.aw(["workspace", "move", "--in", join(d.userHome, "Work")]);
    expect(result.code, result.stderr).toBe(0);
    const to = join(d.userHome, "Work", "acme");
    expect(result.stdout).toContain(`Moved the workspace acme to ${to}`);
    expect(await exists(d.folder)).toBe(false);
    const [ws] = await d.client.workspaces();
    expect(ws).toMatchObject({ path: to, ready: true, tasks: 1 });
    expect(await tasksPath(d)).toEqual([to]);
    expect(await exists(join(d.home, "moves", `${ws!.id}.json`))).toBe(false);
    await rename(to, d.folder);
  });

  it("copies the workspace to another disk, with the file times, and removes the old folder", async () => {
    let first = true;
    d = await startTestDaemon({
      workspace: true,
      moveFs: {
        rename: async (from, to) => {
          // The first rename is the workspace folder: another disk gives EXDEV.
          if (first) {
            first = false;
            throw Object.assign(new Error("cross-device link not permitted"), { code: "EXDEV" });
          }
          await rename(from, to);
        },
      },
    });
    const file = join(d.folder, "tasks", "workspace.yaml");
    const before = (await lstat(file)).mtimeMs;
    const to = join(d.userHome, "Disk", "acme");
    const reply = await new SetupClient(d.client).moveWorkspace("-", { path: to });
    expect(reply.workspace).toMatchObject({ path: to, ready: true });
    // fs.cp keeps the time in microseconds (utimes), not in nanoseconds.
    expect((await lstat(join(to, "tasks", "workspace.yaml"))).mtimeMs).toBeCloseTo(before, 0);
    expect(await exists(d.folder)).toBe(false);
    expect(await exists(`${to}.aw-moving`)).toBe(false);
    await rename(to, d.folder);
  });

  it("keeps the old folder and removes the partial copy when the copy fails", async () => {
    d = await startTestDaemon({
      workspace: true,
      moveFs: {
        rename: () =>
          Promise.reject(Object.assign(new Error("cross-device link"), { code: "EXDEV" })),
        // A disk that gets full in the middle of the copy.
        cp: async (_from, to) => {
          await mkdir(join(String(to), "tasks"), { recursive: true });
          throw Object.assign(new Error("no space left on device"), { code: "ENOSPC" });
        },
      },
    });
    const to = join(d.userHome, "Disk", "acme");
    const result = await d.aw(["workspace", "move", to]);
    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain("no space left on device");
    expect(result.stderr).toContain(`The workspace stays in ${d.folder}`);
    expect(await exists(`${to}.aw-moving`)).toBe(false);
    expect(await tasksPath(d)).toEqual([d.folder]);
    const [ws] = await d.client.workspaces();
    expect(ws).toMatchObject({ path: d.folder, ready: true });
    expect(await exists(join(d.home, "moves", `${ws!.id}.json`))).toBe(false);
  });

  it("refuses a folder that is not empty, and a folder inside the workspace", async () => {
    d = await startTestDaemon({ workspace: true });
    const full = join(d.userHome, "full");
    await mkdir(full, { recursive: true });
    await writeFile(join(full, "notes.txt"), "a note\n");
    const notEmpty = await d.aw(["workspace", "move", full]);
    expect(notEmpty.stderr).toContain("is not empty");
    const inside = await d.aw(["workspace", "move", join(d.folder, "sub")]);
    expect(inside.code).not.toBe(0);
    expect(await tasksPath(d)).toEqual([d.folder]);
    expect((await d.client.workspaces())[0]).toMatchObject({ ready: true });
  });

  it("finishes a move at the start when awd stopped after the copy", async () => {
    d = await startTestDaemon({ workspace: true });
    const [ws] = await d.client.workspaces();
    await d.server.close();
    const to = join(d.userHome, "Disk", "acme");
    // The state of a copy to another disk that stopped after "copied".
    await mkdir(join(d.userHome, "Disk"), { recursive: true });
    await cp(d.folder, `${to}.aw-moving`, { recursive: true, preserveTimestamps: true });
    await mkdir(join(d.home, "moves"), { recursive: true });
    await writeFile(
      join(d.home, "moves", `${ws!.id}.json`),
      JSON.stringify({ kind: "aw-move", v: 1, id: ws!.id, from: d.folder, to, step: "copied" }),
    );
    await d.restart();
    expect((await d.client.workspaces())[0]).toMatchObject({ path: to, ready: true });
    expect(await exists(d.folder)).toBe(false);
    expect(await exists(`${to}.aw-moving`)).toBe(false);
    await rename(to, d.folder);
  });

  it("rolls back a move at the start when awd stopped during the copy", async () => {
    d = await startTestDaemon({ workspace: true });
    const [ws] = await d.client.workspaces();
    await d.server.close();
    const to = join(d.userHome, "Disk", "acme");
    await mkdir(`${to}.aw-moving/tasks`, { recursive: true });
    await mkdir(join(d.home, "moves"), { recursive: true });
    await writeFile(
      join(d.home, "moves", `${ws!.id}.json`),
      JSON.stringify({ kind: "aw-move", v: 1, id: ws!.id, from: d.folder, to, step: "moving" }),
    );
    await d.restart();
    expect((await d.client.workspaces())[0]).toMatchObject({ path: d.folder, ready: true });
    expect(await exists(`${to}.aw-moving`)).toBe(false);
    expect(await exists(join(d.home, "moves", `${ws!.id}.json`))).toBe(false);
  });
});
