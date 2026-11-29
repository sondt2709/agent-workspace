// End-to-end tests of the rule "only a person starts or resumes a session" (openspec
// agent-session-link, design decision 3) with awd, a real tmux on a private socket, aw-launch and
// the fake claude: a crash stops the session with its cause, a person event resumes it, a usage
// limit and an agent error wait for the person, a failed start waits for a new person start, an
// unknown agent plugin fails the start, and the session link is in `session.started`.
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { tempDir } from "../testing.ts";
import { startSessionDaemon, TEST_TMUX, waitFor, type SessionTestDaemon } from "./testing.ts";

let awd: SessionTestDaemon | null = null;

afterEach(async () => {
  await awd?.close();
  awd = null;
});

type Row = { type: string; hlc: string; event: unknown };
const data = (row: { event: unknown }) => (row.event as { data: Record<string, unknown> }).data;
const by = (row: { event: unknown }) => (row.event as { by?: string }).by ?? "";
const text = (row: { event: unknown }) => {
  const value = data(row).text;
  return typeof value === "string" ? value : "";
};

async function launchOf(awd: SessionTestDaemon, session: string) {
  return JSON.parse(await readFile(join(awd.home, "sessions", session, "launch.json"), "utf8")) as {
    mode: string;
    agent?: string;
    args: string[];
  };
}

describe.skipIf(!TEST_TMUX)("only a person starts or resumes a session", () => {
  it("stops a killed agent as crashed with the cause, opens no window, and claims no more", async () => {
    awd = await startSessionDaemon();
    const task = await awd.createTask("reply ready");
    await awd.waitRow(task.id, (r) => r.type === "message.agent" && text(r) === "ready");
    const session = awd.session(task.id);
    const pid = awd.server.daemon.sessions!.list().find((s) => s.id === session)!.pid!;
    process.kill(pid, "SIGKILL");
    const ended = await awd.waitRow(task.id, (r) => r.type === "session.ended", 30_000);
    expect(data(ended)).toEqual({ session, reason: "crashed" });
    const comment = await awd.waitRow(
      task.id,
      (r) => r.type === "comment.added" && text(r).startsWith("Session stopped on"),
    );
    expect(text(comment)).toBe("Session stopped on macbook-pro: the agent exited.");
    // 2 pane checks later: no new window, no resume, no new claim, no Take over terminal.
    await awd.waitChecks(session, 25);
    const rows = await awd.rows(task.id);
    expect(rows.some((r) => r.type === "session.resumed")).toBe(false);
    expect(rows.filter((r) => r.type === "task.claimed")).toHaveLength(1);
    expect(rows.some((r) => r.type === "gate.opened")).toBe(false);
    expect((await awd.host.list()).filter((p) => !p.dead && p.name === `aw-${task.id}`)).toEqual(
      [],
    );
    expect(awd.server.daemon.sessions!.list().find((s) => s.id === session)!.state).toBe("failed");
    expect((await awd.task(task.id)).session).toMatchObject({ session, state: "ended" });
  }, 90_000);

  it("resumes the crashed session with --resume at a person resume request, once", async () => {
    awd = await startSessionDaemon();
    const task = await awd.createTask("reply ready");
    await awd.waitRow(task.id, (r) => r.type === "message.agent" && text(r) === "ready");
    const session = awd.session(task.id);
    const pid = awd.server.daemon.sessions!.list().find((s) => s.id === session)!.pid!;
    process.kill(pid, "SIGKILL");
    const ended = await awd.waitRow(task.id, (r) => r.type === "session.ended", 30_000);
    // The person resumes later than the stop: the message names the time of the stop.
    await new Promise((r) => setTimeout(r, 2100));
    // An agent or AW event never resumes: only the person event of the phone.
    await awd.eventFrom("pixel-9", task.id, "session.resume_requested", { session });
    // The first `session.resumed` shows the session running: its MCP token is there already.
    await awd.waitRow(task.id, (r) => r.type === "session.resumed");
    expect(await awd.token(session)).toMatch(/\S/);
    const resumed = await awd.waitRow(
      task.id,
      (r) => r.type === "session.resumed" && text(r).startsWith("[AW resume]"),
      30_000,
    );
    expect(resumed.hlc > ended.hlc).toBe(true);
    expect(text(resumed)).toContain(
      `A person resumed this session after the agent process stopped at ${ended.hlc.slice(11, 19)} UTC.`,
    );
    const launch = await launchOf(awd, session);
    expect(launch.mode).toBe("resume");
    expect(launch.args.slice(0, 2)).toEqual(["--resume", session]);
    expect((await awd.task(task.id)).session).toMatchObject({ session, state: "running" });
    // The same request is not handled again after the next crash.
    const record = () => awd!.server.daemon.sessions!.list().find((s) => s.id === session)!;
    await waitFor(() => record().pid !== undefined && record().pid !== pid, 10_000);
    expect(record().resumes).toBe(0);
    process.kill(record().pid!, "SIGKILL");
    await awd.waitRow(task.id, (r) => r.type === "session.ended" && r.hlc > resumed.hlc, 30_000);
    await awd.waitChecks(session, 25);
    const rows = await awd.rows(task.id);
    expect(
      rows.filter((r) => r.type === "session.resumed" && text(r).startsWith("[AW resume]")),
    ).toHaveLength(1);
    expect(rows.filter((r) => r.type === "task.claimed")).toHaveLength(1);
  }, 120_000);

  it("starts again with --session-id at the resume when the agent had no conversation", async () => {
    const once = join(await tempDir("awx-"), "exited");
    awd = await startSessionDaemon({ fakeEnv: { FAKE_CLAUDE_EXIT_ONCE: once } });
    const task = await awd.createTask("reply started again");
    const ended = await awd.waitRow(
      task.id,
      (r) => r.type === "session.ended" && data(r).reason === "crashed",
      30_000,
    );
    expect(existsSync(once)).toBe(true);
    const session = String(data(ended).session);
    await awd.eventFrom("pixel-9", task.id, "session.resume_requested", { session });
    await awd.waitRow(
      task.id,
      (r) => r.type === "message.agent" && text(r) === "started again",
      30_000,
    );
    const launch = await launchOf(awd, session);
    expect(launch.mode).toBe("new");
    expect(launch.args.slice(0, 2)).toEqual(["--session-id", session]);
    const first = (await awd.rows(task.id)).filter(
      (r) => r.type === "message.human" && data(r).source === "first",
    );
    expect(first.map(text)).toEqual(["reply started again"]);
  }, 60_000);

  it("waits for the person at a usage limit and an agent error, and the resume sends one notice", async () => {
    awd = await startSessionDaemon();
    const reset = Math.floor(Date.now() / 1000) + 2 * 3600;
    const status = JSON.stringify({
      rate_limits: {
        five_hour: { used_percentage: 100, resets_at: reset },
        seven_day: { used_percentage: 40, resets_at: reset + 3 * 24 * 3600 },
      },
    });
    const task = await awd.createTask(`statusline ${status}`);
    await awd.waitRow(task.id, (r) => r.type === "message.agent");
    const session = awd.session(task.id);
    await awd.sendMessage("pixel-9", task.id, session, "stop-failure rate_limit");
    const paused = await awd.waitRow(task.id, (r) => r.type === "task.paused");
    expect(data(paused)).toMatchObject({
      cause: "usage_limit",
      resumes_at: new Date(reset * 1000).toISOString(),
    });
    expect(String(data(paused).next_step)).not.toMatch(/continue/i);
    // Claude Code asks for a key after a stale auto resume: AW presses none.
    await awd.sendMessage("pixel-9", task.id, session, "notify quota_auto_resume_stale");
    await awd.waitRow(task.id, (r) => r.type === "message.agent" && text(r).startsWith("Notified"));
    await awd.waitChecks(session, 12);
    expect(await awd.screen(task.id)).not.toContain("[empty Enter]");

    // An agent error waits for the person: no retry notice.
    await awd.sendMessage("pixel-9", task.id, session, "stop-failure server_error");
    const error = await awd.waitRow(
      task.id,
      (r) => r.type === "task.paused" && data(r).cause === "agent_error",
    );
    expect(data(error)).toMatchObject({
      needs_human: true,
      next_step: "Agent error (server_error).",
    });
    await awd.waitChecks(session, 12);
    const notices = (rows: Row[]) =>
      rows.filter((r) => r.type === "message.sent" && by(r) === "aw@macbook-pro");
    expect(notices(await awd.rows(task.id))).toEqual([]);

    // "Resume session" of the person: one notice, and the pause ends.
    await awd.eventFrom("pixel-9", task.id, "session.resume_requested", { session });
    const notice = await awd.waitRow(
      task.id,
      (r) => r.type === "message.sent" && by(r) === "aw@macbook-pro",
    );
    expect(text(notice)).toBe("The person resumed the session. Continue the interrupted step.");
    await awd.waitRow(task.id, (r) => r.type === "task.resumed");
    await awd.waitRow(
      task.id,
      (r) => r.type === "message.human" && data(r).delivery_id === data(notice).id,
    );
    await awd.waitChecks(session, 12);
    expect(notices(await awd.rows(task.id))).toHaveLength(1);
    expect((await awd.task(task.id)).paused).toBeNull();
  }, 120_000);

  it("asks the person at the usage limit reset and sends the agent nothing", async () => {
    awd = await startSessionDaemon();
    const task = await awd.createTask("reply ready");
    await awd.waitRow(task.id, (r) => r.type === "message.agent" && text(r) === "ready");
    const session = awd.session(task.id);
    const reset = Math.floor(Date.now() / 1000) + 4;
    const status = JSON.stringify({
      rate_limits: {
        five_hour: { used_percentage: 100, resets_at: reset },
        seven_day: { used_percentage: 40, resets_at: reset + 3 * 24 * 3600 },
      },
    });
    await awd.sendMessage("pixel-9", task.id, session, `statusline ${status}`);
    await awd.waitRow(
      task.id,
      (r) => r.type === "message.agent" && text(r).startsWith("Statusline"),
    );
    await awd.sendMessage("pixel-9", task.id, session, "stop-failure rate_limit");
    await awd.waitRow(task.id, (r) => r.type === "task.paused" && data(r).cause === "usage_limit");
    // After the reset: the pause asks the person, and no text went to the agent.
    const asked = await awd.waitRow(
      task.id,
      (r) => r.type === "task.paused" && data(r).needs_human === true,
      20_000,
    );
    expect(data(asked)).toMatchObject({ cause: "usage_limit" });
    await awd.waitChecks(session, 12);
    expect(
      (await awd.rows(task.id)).filter(
        (r) => r.type === "message.sent" && by(r) === "aw@macbook-pro",
      ),
    ).toEqual([]);
  }, 60_000);

  it("fails the start of an unknown agent with one comment, and opens no window", async () => {
    awd = await startSessionDaemon();
    const reply = await awd.client.createTask("acme", {
      project: "billing-api",
      title: "Codex task",
      first_message: "reply never",
      assignee: "codex@macbook-pro",
    });
    const id = String((reply.task as { id: string }).id);
    const comment = await awd.waitRow(
      id,
      (r) => r.type === "comment.added" && text(r).startsWith("The session did not start"),
    );
    expect(text(comment)).toBe("The session did not start on macbook-pro: no agent plugin codex.");
    await new Promise((r) => setTimeout(r, 1500));
    const rows = await awd.rows(id);
    expect(rows.filter((r) => r.type === "comment.added")).toHaveLength(1);
    expect(rows.some((r) => r.type === "task.claimed")).toBe(false);
    expect(await awd.host.list()).toEqual([]);
  }, 60_000);

  it("tries a failed start again only at a newer person start", async () => {
    awd = await startSessionDaemon({ tmuxFailsOnce: true });
    const task = await awd.createTask("reply opened at the second start");
    const failed = (r: Row) =>
      r.type === "comment.added" && text(r).startsWith("The session did not start");
    const comment = await awd.waitRow(task.id, failed);
    expect(text(comment)).toContain("fake tmux failure");
    expect(text(comment)).not.toContain("tries again");
    await new Promise((r) => setTimeout(r, 2000));
    expect((await awd.rows(task.id)).filter((r) => r.type === "task.claimed")).toHaveLength(1);
    // "Start session" of a person on another device.
    await awd.eventFrom("ubuntu-01", task.id, "task.assigned", { assignee: "claude@macbook-pro" });
    await awd.waitRow(
      task.id,
      (r) => r.type === "message.agent" && text(r) === "opened at the second start",
    );
    const claims = (await awd.rows(task.id)).filter((r) => r.type === "task.claimed");
    expect(claims.map((r) => data(r).epoch)).toEqual([1, 2]);
  }, 60_000);

  it("writes the agent and host link in session.started, and the agent in launch.json", async () => {
    awd = await startSessionDaemon();
    const task = await awd.createTask("reply ready");
    const started = await awd.waitRow(task.id, (r) => r.type === "session.started");
    const session = String(data(started).session);
    const record = awd.server.daemon.sessions!.manager(session).record(session)!;
    expect(data(started).agent_ref).toEqual({ session_id: session, name: task.key });
    expect(data(started).host_ref).toEqual({
      window: record.pane!.window,
      pane: record.pane!.pane,
    });
    expect((await launchOf(awd, session)).agent).toBe("claude");
  }, 60_000);

  it("closes an open Continue after usage limit gate at the first check with Session ended", async () => {
    awd = await startSessionDaemon();
    const task = await awd.createTask("reply ready");
    await awd.waitRow(task.id, (r) => r.type === "message.agent" && text(r) === "ready");
    // A gate of an older awd of this device.
    const service = awd.server.daemon.workspace("acme");
    const gate = service.files.newId();
    await service.files.writeEvent(
      `tasks/${task.id}/log/macbook-pro.jsonl`,
      "gate.opened",
      {
        gate,
        kind: "continue_after_limit",
        version: 1,
        title: "Continue after usage limit",
        text: "AW continued this session 3 times after a usage limit.",
        options: ["Continue", "Wait"],
      },
      { task: task.id, by: "aw@macbook-pro" },
    );
    await service.refresh();
    const resolved = await awd.waitRow(
      task.id,
      (r) => r.type === "gate.resolved" && data(r).gate === gate,
    );
    expect(data(resolved)).toMatchObject({ answer: "Session ended", answer_event: null });
  }, 60_000);
});
