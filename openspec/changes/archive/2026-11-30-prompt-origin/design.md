## Context
- `parseHook` of the Claude plugin returns `{kind: "prompt", text}` for UserPromptSubmit. awd (`#prompt` in `daemon/src/sessions/manager.ts`) gives each prompt that has no AW prefix the source `typed` and the actor `human@<device>`.
- The UserPromptSubmit payload has `prompt` and `prompt_id`, and no origin. The transcript line with the same `promptId` has `promptSource` (`typed`, `queued`, `sdk`, `system`), `origin.kind` and `turnOrigin`.
- Captures of this machine (Claude Code 2.1.318 to 2.1.332, 2026-11-05 to 2026-11-30):
  - The timestamp of the `user` line is before the hook, but a real run shows that the line is written to the file later.
  - A notification that arrives during a turn ("absorbed mid-turn") has only a `queued_command` attachment, and its hook `prompt_id` is the id of the person prompt of the turn.
  - `<agent-message>` lines have no `promptSource` and no `origin`.
  - AW deliveries (`[AW answer …]`) have `promptSource` `typed`.
- The apps parse `<agent-message>` themselves (`agentMessage` of `shared/client/src/gates.ts`, `AgentMessage.kt`).

## Goals / Non-Goals

**Goals:**
- A Claude Code notice shows only in Session, with a label.
- The Claude plugin is the only place that knows the Claude Code prompt formats.
- A person text in the terminal shows in Activity as today.

**Non-Goals:**
- No migration of old events.
- No change to the Notification hook (`idle_prompt` changes only the state).

## Decisions
1. **Origin in the plugin, from the tags only.** `parseHook` returns `origin`, `label`, `from` and `body` from the tags of the prompt text. It stays sync and pure. Alternative: read `promptSource` of the transcript line with the `prompt_id` of the payload. Rejected after a real run (Claude Code 2.1.332, haiku, 2026-11-30): the line is not in the file when the hook runs (a typed prompt: about 100 ms later), and a notice during a turn has the `prompt_id` of the person prompt, so the line says `typed`. Risk: a new kind of system prompt of a later version shows as typed until its tag is added.
2. **The summary is decoded.** Claude Code escapes `<`, `>` and `&` in `<summary>`. The label decodes them.
3. **New sources `system` and `agent`, and optional `label`, `from`, `body`.** `text` keeps the raw prompt (principle 8). The apps show `label` and `body` and parse no vendor frame (principle 9). Alternative: a new event type `message.system`. Rejected: more contract change for the same data.
4. **Actor of `system` and `agent`: the agent of the session** (`claude@<device>`). A person did not write the text.
5. **Activity rule:** `system` goes to Session. `agent` is a message row with the author agent, the who `label` and the note "arrived in the terminal". Session shows `label` above the raw text for each `message.human` with a label.
6. **Fixture move.** `contracts/fixtures/activity/agent-message.json` moves to `plugins/agent-claude/src/fixtures/agent-message.json`: only the plugin reads the frame now. `cases.json` gets rows with the sources `system` and `agent`.
7. **The first input and AW prefixes keep priority.** awd checks `[AW …]` prefixes and the first input before it uses the plugin origin.

## Risks / Trade-offs
- [A device with an older app reads an unknown source] → zod rejects the event, and the old app shows it as "not applied" in Session. Devices update in one release.
- [Claude Code adds a new kind of system prompt] → it shows as typed until the plugin knows its tag.
- [An old subagent report (source `typed`) shows as a person message] → accepted by the person: no backward compatibility.
- [A person pastes a text that starts with `<task-notification>`] → it is `system` and shows only in Session. Accepted: such a paste is rare.
