## Why

The UI mixes the task and the agent: one form holds the assignee, the permissions, Claude options and "Start the agent now". awd also starts, resumes and sends text to agents by itself: after an assignment, a crash, a reboot, a usage limit, a turn with no update, a done subtask, and on the triage schedule. The person asked for 3 changes:
- An agent session that is separate from the task.
- A start or resume only by a click of the person.
- Agent types that are plugins, not Claude code in the core.

## What Changes

- **Agent session section.** New task, the Inbox card "Create task", the task page and Sources get one section "Agent session". New task and the Inbox card have the choice "Start a session now" or "Do not start a session", with "Start a session now" selected. The fields are Agent, Device, Runs in (tmux or Orca) and Work in, then the options of the agent plugin. The main button stays "Create task".
- **Start session.** The task page has "Start session…", "Resume session", "Start new session…" and "Stop". The Assign card, the top-bar button "New session" and the command "New session" are removed. "Assign task" becomes "Start session".
- **No agent action without a person.** **BREAKING**:
  - awd starts a session only for the start event of a person, and resumes one only for the resume event of a person.
  - awd sends no nudge, no usage-limit continue and no error retry.
  - awd starts no new parent session for a done subtask, starts no subtask session, and does not retry a failed start.
  - A crash, a reboot, a usage limit and an error stop the session with its cause, and send a push.
  - The triage session starts only with "Start session" in Sources.
- **One session link.** A task, and each Inbox source, has at most one current session. `session.started` gets `agent_ref` (Claude: the session id and the name) and `host_ref` (tmux: the window and the pane; Orca: the worktree, the terminal and the Orca session id).
- **Agent plugins describe themselves.** `AgentRuntimeAdapter.describe()` gives the label, the options and the link fields. `SessionHost.describe()` gives the label. Device health reports the agents and the hosts of each device. The UI shows only what the plugins describe. Agent teams and the model become options of agent-claude (`agent_options`).
- **Last choices of a project.** New task, the Inbox card and Start session preselect the last choices that a person made in the project: start or not, agent, device, Runs in, Work in, permissions, agent options, test server and credentials.
- **Shared folders.** AW refuses a start only when it would switch the branch of a folder in which a session of another task works. "Project checkout" with "Switch to the task branch" off, and "Other folder", can have sessions of more than one task. AW changes nothing there.
- **Principle 2** changes. Its new words: "A stop always shows its cause. You resume the work with one tap, also from the phone."
- **Local API and CLI.** **BREAKING**: `POST /tasks/:task/sessions/start` and `/resume`, `POST /inbox/sources/:source/session/start` and `/stop`; `aw session start|resume`. `aw task create --assignee` no longer starts a session; `--start` does. The subtask switch "Assign new subtasks to the default device" is removed.
- **Docs:** principles, a new decision, modules, prd terms, workflow gates, design 8.3, 8.3.4, 8.6, 8.17, 8.18, architecture and phase-1 interfaces.

## Capabilities

### New Capabilities
- `agent-session-control`: who starts, resumes and stops a session; the session link; the start and resume events; the last choices of a project.
- `agent-plugin-description`: the description of agent and host plugins, and the agents and hosts in device health.

### Modified Capabilities
- `agent-sessions`: claim only for a person start; no automatic resume, retry or nudge; session link data; shared folders with no branch switch.
- `session-continuity`: usage limits and agent errors stop and wait for Resume.
- `task-loop`: subtasks are never assigned by the switch; no new parent session.
- `inbox-triage`: the triage session starts and resumes only by a person.
- `session-options`: agent teams and the model move to `agent_options`; last choices replace fixed defaults.
- `session-host-orca`: the link has the Orca session id.
- `desktop-app`: New task, Start session, the task page, the top bar and the Assign card.
- `desktop-navigation`: no "New session" action.
- `android-app`: the phone New task, Start session, Resume and Stop, and Sources.

## Impact

- **Schema:** `shared/schema`. It adds the events `session.resume_requested` and `inbox.session_requested`, the fields `agent_ref`, `host_ref` and `agent_options`, and device health `agents` and `hosts`. Old events still read. Generated: `contracts/schemas`, `contracts/samples` and the Kotlin classes.
- **awd:**
  - `daemon/src/sessions/manager.ts`: claims, resume, continuity, nudge, start retry.
  - `daemon/src/loop`: subtasks and parent notice.
  - `daemon/src/inbox`: the triage start.
  - The API routes, the CLI, `service/workspace.ts` and the device health.
- **Plugins:** `shared/plugin-api`, `plugins/agent-claude`, `plugins/host-tmux`, `plugins/host-orca`.
- **Desktop:** the New task and CardDialog forms, a new `AgentSessionFields`, the Start session dialog, TaskDetail, Sources, AppShell and the command menu.
- **Android:** `android/control` (the last-choices rule, the start and resume events) and `android/app` (the forms and the task page).
- **Release:** `feat!`, so a major release. Each device must update; an old device that reads a new event shows it in the raw Session tab only.
