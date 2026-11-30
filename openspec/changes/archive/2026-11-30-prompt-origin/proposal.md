## Why
Claude Code sends its own texts to the UserPromptSubmit hook: a `<task-notification>` when a background command ends, and an `<agent-message>` frame for a subagent report or a teammate message. awd records each such prompt as `message.human` with the source `typed`. So Activity shows internal notices (task id, tool-use id, a file in `/tmp`) as "human@<device> · typed in the terminal". The apps also parse the Claude Code frame of `<agent-message>` themselves, which puts a vendor format outside its plugin (principle 9).

## What Changes
- The Claude plugin gives each prompt an origin: `person`, `system` (a text of Claude Code, for example a task notification) or `agent` (a message of another agent of the session). It uses the tags of Claude Code (`<task-notification>`, `<agent-message>`). It gives a label, and for `agent` the sender and the body without the frame.
- `message.human` gets the sources `system` and `agent`, and the optional fields `label`, `from` and `body`. `text` keeps the raw prompt.
- awd records the origin of the plugin. The actor of a `system` or `agent` row is the agent, not a person.
- Activity leaves out `system` rows. Session shows them with the label ("Claude Code notice: …"). An `agent` row shows in Activity as a subagent report or an agent message, from the event fields.
- **BREAKING**: the apps no longer parse `<agent-message>`. `agentMessage` of `shared/client` and `AgentMessage.kt` of `android/control` are removed. An old subagent report (source `typed`) shows as a person message. Old events are not migrated.
- The fake agent gets the commands `bg-done` and `agent-report`.

## Capabilities

### New Capabilities

### Modified Capabilities
- `agent-claude-plugin`: the adapter gives the origin, the label, the sender and the body of each prompt; the fake agent sends task notifications and agent messages.
- `agent-sessions`: "Thread from hooks" records the sources `system` and `agent` and the agent as the actor.
- `workspace-schemas`: `message.human` has the sources `system` and `agent` and the fields `label`, `from`, `body`.
- `desktop-app`: Activity leaves out `system` rows and shows `agent` rows from the event fields; Session shows the label.
- `android-app`: the same rules on the phone.

## Impact
- `plugins/agent-claude/src/claude.ts`, `plugins/agent-claude/src/testing/fake-claude.ts`.
- `shared/plugin-api/src/agent-runtime.ts`: the fields of the `prompt` hook event.
- `shared/schema/src/events.ts` and the generated `contracts/schemas/`, `contracts/samples/`, `contracts/openapi.yaml`, `android/shared/generated/`.
- `daemon/src/sessions/manager.ts` (`#prompt`).
- `shared/client/src/gates.ts`, `desktop/src/renderer/src/activity-model.ts`, `desktop/src/renderer/src/components/Thread.tsx`.
- `android/control` (`Activity.kt`, `Thread.kt`, `AgentMessage.kt`), `android/app` Session rows.
- `contracts/fixtures/activity/cases.json`; `contracts/fixtures/activity/agent-message.json` moves to the plugin tests.
- A device with an older app shows a `system` or `agent` row as "not applied" in Session until it updates.
