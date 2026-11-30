// A running session and a moved workspace folder (openspec workspace-move): "Move folder" refuses
// while the session runs, a plain move gives the state "folder missing" with the session still in
// tmux, and "Change folder" gives the session back to its manager.
import { SetupClient } from "@aw/client/setup";
import { mkdir, rename } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { otherDevice } from "../testing.ts";
import { listRecords } from "./records.ts";
import { startSessionDaemon, TEST_TMUX, type SessionTestDaemon } from "./testing.ts";

let awd: SessionTestDaemon | null = null;
let back: (() => Promise<void>) | null = null;

afterEach(async () => {
  await back?.();
  back = null;
  await awd?.close();
  awd = null;
});

const data = (row: { event: unknown }) => (row.event as { data: Record<string, unknown> }).data;

describe.skipIf(!TEST_TMUX)("a moved workspace folder with a running session", () => {
  it("refuses the move, keeps the session in the state folder missing, and adopts it again", async () => {
    const d = await startSessionDaemon();
    awd = d;
    const task = await d.createTask("ask Which limit per client? | 100/min|1000/min");
    const opened = await d.waitRow(
      task.id,
      (r) => r.type === "gate.opened" && data(r).kind === "question",
    );
    const session = d.session(task.id);
    const setup = new SetupClient(d.client);

    // Move refuses while the session runs, and names it by task.
    const refused = await setup
      .moveWorkspace("acme", { parent: join(d.userHome, "Work") })
      .catch((e: unknown) => e as Error & { details?: { sessions?: unknown[] } });
    expect((refused as Error).message).toContain(
      `Sessions of the workspace run on this device: ${task.key}.`,
    );
    expect((refused as { details?: { sessions?: unknown[] } }).details?.sessions).toEqual([
      { id: session, task: task.id, key: task.key, title: task.title },
    ]);

    // A plain move: the state folder missing, and the session still runs in tmux.
    const moved = join(d.userHome, "Work", "acme");
    await mkdir(join(d.userHome, "Work"), { recursive: true });
    await rename(d.folder, moved);
    back = () => rename(moved, d.folder).catch(() => undefined);
    // The file watcher can merge the moved folder before the heartbeat checks it: that merge must
    // keep the view, so the session manager stops no session (openspec fix-missing-root-merge).
    await d.server.daemon
      .workspace("acme")
      .refresh()
      .catch(() => undefined);
    await d.server.daemon.heartbeatOnce();
    const [missing] = await d.client.workspaces();
    expect(missing).toMatchObject({ ready: false, folder_problem: { code: "missing" } });
    expect(await d.screen(task.id)).toContain("Which limit per client?");

    // Change folder: the manager adopts the session, and the answer reaches the agent.
    await setup.setWorkspaceFolder("acme", { path: moved });
    const files = otherDevice(moved, "pixel-9", { role: "mobile" });
    await files.writeEvent(
      `tasks/${task.id}/log/pixel-9.jsonl`,
      "gate.answered",
      { gate: String(data(opened).gate), version: 1, answer: "1000/min", comment: null },
      { task: task.id, by: "human@pixel-9" },
    );
    await d.server.daemon.workspace("acme").refresh();
    const reply = await d.waitRow(
      task.id,
      (r) => r.type === "message.agent" && String(data(r).text).includes("Got: 1000/min"),
    );
    expect(reply.event).toMatchObject({ by: "claude@macbook-pro" });
    // The same session: no second session.started.
    expect((await d.rows(task.id)).filter((r) => r.type === "session.started")).toHaveLength(1);
    // close() removes d.folder: the workspace is in `moved` now.
    back = () => rename(moved, d.folder).catch(() => undefined);
  }, 90_000);

  it("stops no session when a merge misses the tasks of a moved folder", async () => {
    // openspec fix-missing-root-merge: the folder can move while a merge reads it, so the merge
    // misses the task files. A moved `tasks` folder gives that merge each time.
    const d = await startSessionDaemon();
    awd = d;
    const task = await d.createTask("ask Which limit per client? | 100/min|1000/min");
    await d.waitRow(task.id, (r) => r.type === "gate.opened");
    const session = d.session(task.id);
    const away = join(d.userHome, "tasks-away");
    await rename(join(d.folder, "tasks"), away);
    back = () => rename(away, join(d.folder, "tasks")).catch(() => undefined);
    const service = d.server.daemon.workspace();
    await service.refresh();
    expect(service.view.tasks).toEqual([]);
    // The session manager checks the view, then "folder missing" detaches it: the session
    // continues in tmux, and its record stays running.
    await d.waitChecks(session, 1).catch(() => undefined);
    const record = (await listRecords(d.home)).find((r) => r.id === session);
    expect(record?.state).toBe("running");
    expect(await d.screen(task.id)).toContain("Which limit per client?");
  }, 90_000);

  it("stops the running sessions and moves, with stop_sessions", async () => {
    const d = await startSessionDaemon();
    awd = d;
    const task = await d.createTask("ask Which limit per client? | 100/min|1000/min");
    await d.waitRow(task.id, (r) => r.type === "gate.opened" && data(r).kind === "question");
    const session = d.session(task.id);
    const to = join(d.userHome, "Work", "acme");
    const reply = await new SetupClient(d.client).moveWorkspace("acme", {
      path: to,
      stop_sessions: true,
    });
    back = () => rename(to, d.folder).catch(() => undefined);
    expect(reply.workspace).toMatchObject({ path: to, ready: true });
    const info = d.server.daemon.sessions!.list().find((s) => s.id === session);
    expect(info?.state).not.toBe("running");
    await d.waitRow(task.id, (r) => r.type === "session.ended");
  }, 90_000);
});
