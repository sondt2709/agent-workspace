// The origin of each prompt of Claude Code (openspec prompt-origin): the tags of the prompt text,
// with fixtures copied from Claude Code 2.1.331 and 2.1.332.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseHook } from "./claude.ts";
import { agentMessage, type AgentMessage, noticeLabel, promptFields } from "./prompts.ts";

const fixture = <T>(name: string): T =>
  JSON.parse(
    readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), "utf8"),
  ) as T;

const notice = fixture<{ notification: string }>("task-notification.json");

const LABEL =
  'Claude Code notice: Background command "pnpm test > test.log 2>&1" completed (exit code 0)';

describe("agent messages (src/fixtures/agent-message.json)", () => {
  const f = fixture<{ cases: { name: string; text: string; expected: AgentMessage | null }[] }>(
    "agent-message.json",
  );
  it.each(f.cases.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    expect(agentMessage(c.text)).toEqual(c.expected);
  });
});

describe("prompt fields from the text", () => {
  it("gives a task notification the origin system and the summary as the label", () => {
    expect(promptFields(notice.notification)).toEqual({
      origin: "system",
      label: LABEL,
      from: null,
      body: null,
    });
  });

  it("gives a notification with no summary the plain label", () => {
    expect(noticeLabel("<task-notification>\n<status>killed</status>\n</task-notification>")).toBe(
      "Claude Code notice",
    );
  });

  it("gives a subagent report the origin agent, the sender and the body", () => {
    const f = fixture<{ cases: { text: string; expected: AgentMessage | null }[] }>(
      "agent-message.json",
    );
    const report = f.cases[0]!;
    expect(promptFields(report.text)).toEqual({
      origin: "agent",
      label: "Subagent report",
      from: report.expected!.from,
      body: report.expected!.body,
    });
    const teammate = f.cases.find((c) => c.expected?.kind === "agent_message")!;
    expect(promptFields(teammate.text).label).toBe("Agent message");
  });

  it("keeps a person text, also one that names the tag later", () => {
    for (const text of ["Use cents.", "Why did <task-notification> show up?"]) {
      expect(promptFields(text)).toEqual({ origin: "person", label: null, from: null, body: null });
    }
  });

  it("parseHook gives the fields of UserPromptSubmit", () => {
    expect(
      parseHook("UserPromptSubmit", {
        prompt: notice.notification,
        prompt_id: "5653356a-0000-4000-8000-000000000002",
      }),
    ).toEqual({
      kind: "prompt",
      text: notice.notification,
      origin: "system",
      label: LABEL,
      from: null,
      body: null,
    });
  });
});
