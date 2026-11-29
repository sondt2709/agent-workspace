## Context

A session starts today when a task gets an assignee `claude@<device>`: the claim loop of `SessionManager.sync()` claims it and opens a window. After that, awd keeps the session alive by itself. It resumes a dead pane, continues after a usage limit, retries an agent error, sends a nudge, retries a failed start after 60 s, starts a new parent session for a done subtask, and starts or resumes the triage session on its schedule. The decision and the prototype (`AW Agent Session Prototype` v6) replace this with a rule: only a person starts or resumes a session.

Claude is hard-coded in the core. `makeAdapter` always returns `ClaudeAdapter`. The UI shows "Agent teams" and `claude@`. `session_options.agent_teams` is an AW field.

The phone has no awd. It acts only by writing person events to its own log (`android-app` "Phone actions"). Each new person action must therefore be an event, not only an API route.

A test on Orca 1.4.268 showed that a plain `orca terminal create` tab that runs `claude` becomes an Orca agent tab (`agentIdentity: claude`, listed by `orca agent list`). Orca's hooks in the user Claude settings do this. So host-orca does not need `orca agent launch`.

## Goals / Non-Goals

**Goals:**
- Only a person event starts, resumes or stops a session of a task or of the triage.
- One current session for each task and each source, with a link that a plugin fills.
- The UI shows the agents, hosts and options that the plugins describe for the selected device.
- New task, the Inbox card and Start session preselect the last choices of the project.
- The same on the desktop and the phone.

**Non-Goals:**
- A second agent plugin (Codex). `describe()` makes it possible; the plugin is a later change.
- `orca agent launch` and a basic link for agents with no AW plugin.
- "Link an existing session", for a session started outside AW.
- An "Ask for an update" button. With no nudge, the person writes a message.
- Moving the other Claude code out of `manager.ts` (settings, auth, doctor).

## Decisions

### 1. Start is the person `task.assigned`
"Start session" writes the person event `task.assigned {assignee: agent@device, session_host, session_options}`. This is the event that New session and Assign write today.
- **Why:** the claim protocol, the phone writer, the queue and "Start again after a person assignment" already use it. No event migration is needed.
- **Change:** only a person `task.assigned` (or a person `task.created` with an assignee) starts a session. An agent `task.created` never gets an assignee.
- **Alternative:** a new `session.start_requested` event. Rejected: it is a second way to say the same thing, and old devices do not read it.

### 2. Resume is the new person event `session.resume_requested {session}`
- **Owner device:**
  - When the pane is dead, it opens a new window with `--resume <id>`. With no conversation yet, it starts again with `--session-id` and the first input.
  - When the pane is alive and the task has a pause (usage limit, agent error), it delivers the notice "[AW notice] The person resumed the session. Continue the interrupted step."
- **Events:** awd writes `session.resumed`, clears the pause with `task.resumed`, and resets the resume count.
- **Alternative:** a new `task.assigned`. Rejected: it starts a new conversation and loses the context of the agent.

### 3. awd does nothing to an agent on its own

| Path today | New behavior |
|---|---|
| Dead pane (crash, reboot) → `#resume` | `session.ended {reason: crashed}` (or `device_restart`), push "Session stopped: <cause>", the task shows Resume |
| Usage limit → continue notice, Enter at `quota_auto_resume_stale` | The pause stays with `resumes_at`. At the reset: a push, no input. Claude Code's own auto-resume (`quota_auto_resume_fired`) is the agent's action: AW writes `task.resumed` as today |
| Agent error → retry notices at 1, 2, 4 min | Pause `agent_error` with `needs_human`, push, Resume |
| Turn with no update → nudge | Removed |
| Failed start → retry after 60 s | One comment with the cause, no retry. The task shows "Start session" again |
| Done subtask, parent not running → new parent session | No start. The notice waits for the next session of the parent |
| Project switch "Assign new subtasks to the default device" | Removed. A subtask waits for "Start session" |
| Triage item with a dead pane → `--resume` | The item waits. Sources shows the session stopped, with Resume |

These stay, because a person action causes them or they touch no agent:
- The claim and start after a person start, including the queue of a busy agent and a wait for a dependency.
- The Enter on the trust screen during the start.
- The reopen of a window whose `aw-launch` exited with 3 (awd not ready).
- The adoption of a live window after an awd restart.
- Gate answers, person messages and notices to a running session.
- The scheduled triage batches to a running triage session that a person started.
- The wake branch.

### 4. Session link
- `session.started` gets `agent_ref: Record<string,string> | null` and `host_ref: Record<string,string> | null`.
- The new event `session.linked {session, agent_ref?, host_ref?}` adds the values that come later, for example the Orca session id. The newest value of each key wins.
- `name` and `terminal` stay for old readers.
- **Who fills each part:**
  - Claude: `{session_id, name}`. The session id is the AW session id, because AW sets `--session-id`.
  - tmux: `{window, pane}`.
  - Orca: `{worktree, terminal}`, then `{orca_session}`. host-orca reads it from `orca agent list --json` by the pane key `<tabId>:<leafId>` after the first hook.
- **Why maps:** the core shows and stores them without knowing the plugin. The plugin's `describe().link` gives the label of each key.

### 5. Plugins describe themselves
- `AgentRuntimeAdapter.describe()` → `{name, label, options: OptionSpec[], link: LinkField[]}`. `OptionSpec` is `{key, label, kind: "boolean" | "choice", choices?, default}`.
- `SessionHost.describe()` → `{name, label, link: LinkField[]}`.
- Device health gets `agents` (the described agent plugins that `detect()` finds) and `hosts`.
- The desktop and the phone build the Agent, Runs in and option fields only from the health of the selected device. A device with no health uses the health of the first device of the project that has health.
- `makeAdapter` resolves the adapter by name from a registry. Only `claude` is registered.

### 6. `agent_options`
- `session_options.agent_options: Record<string, string | boolean>`, empty by default. agent-claude reads `agent_teams` and `model` from it.
- The old field `session_options.agent_teams` is still read when `agent_options.agent_teams` is absent.
- `permission_mode` stays an AW field, because the AW guard and the permission gate use it for each agent.

### 7. Last choices of a project
A pure rule `lastSessionChoices(project)` reads the newest person `task.created` and the newest person `task.assigned` of the project from the index:
- **From `task.created`:** start (it had an assignee), test server and credentials.
- **From the newest of the two that has an assignee:** agent, device, host and session options.
- **Fallbacks:** a value that is not valid any more goes back to the default. Examples: a device that left the project, a test server or credential that is gone, an agent that the device does not report.
- **Where it runs:** desktop in awd (the route `GET /v1/workspaces/:ws/projects/:project/session-choices`); phone in `android/control` from Room. Both are tested with `contracts/fixtures/session-choices/cases.json`.
- **Alternative:** a `session_defaults` field in the project file. Rejected: it adds a write to each create and a field that can disagree with the tasks.

### 8. Triage session
- Sources writes the person event `inbox.session_requested {source, request: uuidv7, action: "start" | "resume" | "stop"}` in the workspace log. The collecting awd acts once on each request id.
- The health `inbox` gets `session: {state: "running" | "stopped" | "crashed", cause, agent_ref, host_ref}`.
- `triage.paused` is not written any more. An old `paused: true` reads as "stop".
- The schedule sends batches only to a running session.

### 9. UI components
- **Desktop:** `AgentSessionFields` replaces `SessionOptionsFields` in New task, CardDialog and the Start session dialog. The Start session dialog replaces the New session dialog, the Assign card and "Assign to another device…".
- **Task page:** Properties gets the group "Agent session" (state, agent, device, runs in, link, works in, options, Resume / Start new session… / Stop / Open). Activity shows "No agent session" with "Start session…", or "Session stopped on <device>: <cause>" with "Resume session" and "Start new session…".
- **Phone:** the same parts in `android/app`, with the rules in `android/control`.
- The UI follows the CLAUDE.md rule: no explanation text except for complex items (skip permissions, the project checkout, the cause of a stop), and fixed button labels.

### 10. Routes and CLI
- `POST /v1/tasks/:task/sessions/start {assignee, session_host, session_options}` and `POST /v1/tasks/:task/sessions/resume {session}`. These replace `/assign`.
- `POST /v1/workspaces/:ws/inbox/sources/:source/session {action}`.
- `aw session start <task> --agent claude@<device> [--host] [options]`, `aw session resume <task>`.
- `aw task create --start` (with `--agent`). `--assignee` alone records nothing that starts.
- MCP gets no start tool: an agent never starts a session.

## Risks / Trade-offs

- **[Work stops more often]** A reboot or a crash now waits for the person. → A push with the cause and a one-tap Resume on the phone. Principle 2 changes to say so.
- **[Old devices]** An awd before this change still resumes by itself, and does not read `session.resume_requested` or `inbox.session_requested`. → `feat!` major release, so each device updates. The Session tab shows unknown events raw.
- **[Large change of `manager.ts`]** Many continuity tests change. → One task group per removed path, each with a test that fails before the change. The e2e "crash → Resume" runs in Docker.
- **[Orca session id]** It arrives only after the first report, and changes after `/clear`. → The stable keys are the worktree and the terminal handle; `orca_session` is extra. Each new id writes a new `session.linked`.
- **[Last choices are derived]** A task created by an agent has no person choices. → The rule reads only person events.

## Migration Plan

1. After the update, running sessions keep running.
2. A session that awd would have resumed becomes `session.ended {reason: crashed}` at the first check, with the Resume card.
3. An open pause `usage_limit` keeps its `resumes_at`, and AW sends no continue.
4. The open gate "Continue after usage limit" resolves at the first check with "Session ended" and shows Resume.
5. A source with `paused: false` and a running triage session keeps it running. A source with no running session shows "Start session".
6. Rollback: install the previous release. Old devices read the new fields as extra keys (loose objects).

## Open Questions

None. The person decided:
- Start and resume only by a click.
- Claude only in this change.
- No `orca agent launch`.
- Last choices for each project.
