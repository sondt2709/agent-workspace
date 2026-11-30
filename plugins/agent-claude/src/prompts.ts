// The origin of each prompt of Claude Code (openspec prompt-origin). Claude Code sends its own texts
// to the UserPromptSubmit hook: a task notification when a background command ends, and an agent
// message frame for a subagent report or a teammate message. Only this plugin knows these formats.
// The tags decide: the transcript line of a prompt is not in the file when the hook runs, and a
// notice during a turn has the prompt id of the person prompt (Claude Code 2.1.332, 2026-11-30).
import type { PromptOrigin } from "@aw/plugin-api";

/** The origin fields of one prompt. */
export interface PromptFields {
  origin: PromptOrigin;
  label: string | null;
  from: string | null;
  body: string | null;
}

const NOTICE = "Claude Code notice";
const NOTIFICATION_OPEN = "<task-notification>";
const SUMMARY = /<summary>([\s\S]*?)<\/summary>/;

/** The origin fields of a prompt from its text alone: the tags of Claude Code 2.1.331 and 2.1.332. */
export function promptFields(text: string): PromptFields {
  if (text.trimStart().startsWith(NOTIFICATION_OPEN)) {
    return { origin: "system", label: noticeLabel(text), from: null, body: null };
  }
  const message = agentMessage(text);
  if (message) {
    return {
      origin: "agent",
      label: message.kind === "subagent_report" ? "Subagent report" : "Agent message",
      from: message.from,
      body: message.body,
    };
  }
  return { origin: "person", label: null, from: null, body: null };
}

/**
 * The label of a text of Claude Code: "Claude Code notice: <summary>" of a task notification
 * (`&lt;`, `&gt;`, `&quot;` and `&amp;` decoded), else "Claude Code notice".
 */
export function noticeLabel(text: string): string {
  const summary = SUMMARY.exec(text)?.[1]?.trim();
  if (!summary) return NOTICE;
  const decoded = summary
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&amp;", "&");
  return `${NOTICE}: ${decoded}`;
}

/** A message of another agent of the session in the text of a prompt. */
export interface AgentMessage {
  /** `subagent_report`: the final report of a subagent; `agent_message`: a teammate message. */
  kind: "subagent_report" | "agent_message";
  from: string;
  /** The text of the agent, with the frame of Claude Code and the common indent removed. */
  body: string;
}

const OPEN_TAG = /^<agent-message from="([^"]*)">\s*$/;
const CLOSE_TAG = "</agent-message>";
const HAND_BACK = "[Subagent hand-back]";
const REPORT_FOLLOWS = "The report follows:";

/**
 * The message of another agent in the text of a prompt, or null for a person text. Claude Code
 * sends a subagent report or a teammate message to the UserPromptSubmit hook as
 * `<agent-message from="<id>">` … `</agent-message>`; the transcript form has one prefix line
 * ending in ":" and a note after the tag. `src/fixtures/agent-message.json`.
 */
export function agentMessage(text: string): AgentMessage | null {
  const lines = text.split("\n");
  const open = lines.findIndex((l) => OPEN_TAG.test(l.trim()));
  if (open < 0 || open > 1) return null;
  if (open === 1 && !lines[0]!.trim().endsWith(":")) return null;
  let close = -1;
  for (let i = lines.length - 1; i > open; i--) {
    if (lines[i]!.trim() === CLOSE_TAG) {
      close = i;
      break;
    }
  }
  if (close < 0) return null;
  const from = OPEN_TAG.exec(lines[open]!.trim())![1]!;
  let inner = lines.slice(open + 1, close);
  let kind: AgentMessage["kind"] = "agent_message";
  if (inner[0]?.startsWith(HAND_BACK)) {
    kind = "subagent_report";
    const follows = inner.findIndex((l) => l.trimEnd().endsWith(REPORT_FOLLOWS));
    inner = inner.slice(follows < 0 ? 1 : follows + 1);
  }
  return { kind, from, body: dedent(inner) };
}

/** The lines with the common indent of the non-empty lines removed, and no empty first or last line. */
function dedent(lines: readonly string[]): string {
  const filled = lines.filter((l) => l.trim() !== "");
  const indent = Math.min(...filled.map((l) => l.length - l.trimStart().length));
  const cut = filled.length === 0 ? [] : lines.map((l) => (l.trim() === "" ? "" : l.slice(indent)));
  while (cut.length > 0 && cut[0] === "") cut.shift();
  while (cut.length > 0 && cut.at(-1) === "") cut.pop();
  return cut.join("\n");
}
