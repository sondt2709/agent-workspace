// The origin of each prompt (openspec prompt-origin): a task notification of Claude Code is a
// `system` prompt of the agent, a subagent report an `agent` prompt, and a person text stays typed.
import type { EventRow } from "@aw/core";
import { afterEach, describe, expect, it } from "vitest";
import { startSessionDaemon, TEST_TMUX, type SessionTestDaemon } from "./testing.ts";

let awd: SessionTestDaemon | null = null;

afterEach(async () => {
  await awd?.close();
  awd = null;
});

const data = (row: EventRow) => (row.event as { data: Record<string, unknown> }).data;
const by = (row: EventRow) => (row.event as { by?: string }).by;
const text = (row: EventRow) =>
  typeof data(row).text === "string" ? (data(row).text as string) : "";

describe.skipIf(!TEST_TMUX)("prompt origin", () => {
  it("records a task notification as system, a subagent report as agent, a typed text as typed", async () => {
    awd = await startSessionDaemon();
    const task = await awd.createTask(
      [
        "steps",
        'bg-done Background command "sleep 1 && echo a>b" completed (exit code 0)',
        "agent-report ## Report\\n\\nAll tests pass.",
        "reply Use cents.",
      ].join("\n"),
    );
    const notice = await awd.waitRow(
      task.id,
      (r) => r.type === "message.human" && text(r).startsWith("<task-notification>"),
    );
    expect(data(notice)).toMatchObject({
      source: "system",
      label: 'Claude Code notice: Background command "sleep 1 && echo a>b" completed (exit code 0)',
      from: null,
      body: null,
    });
    expect(by(notice)).toBe("claude@macbook-pro");

    const report = await awd.waitRow(
      task.id,
      (r) => r.type === "message.human" && text(r).startsWith("<agent-message "),
    );
    expect(data(report)).toMatchObject({
      source: "agent",
      label: "Subagent report",
      body: "## Report\n\nAll tests pass.",
    });
    expect(String(data(report).from)).toMatch(/^a[0-9a-f]{16}$/);
    expect(by(report)).toBe("claude@macbook-pro");

    // A text that a person types in the terminal (a step of the fake agent) stays typed.
    const typed = await awd.waitRow(
      task.id,
      (r) => r.type === "message.human" && text(r) === "reply Use cents.",
    );
    expect(data(typed)).toMatchObject({ source: "typed", label: null });
    expect(by(typed)).toBe("human@macbook-pro");
  }, 90_000);
});
