## ADDED Requirements

### Requirement: New task with an agent session section
The New task dialog SHALL have 2 titled sections and no other explanation text:
- "Task": the first message (required), the title (made from the first line of the first message when empty), the project, the parent task, the test server and the credentials (chips from the credential list).
- "Agent session": the radio choice "Start a session now" or "Do not start a session". With "Start a session now", it SHALL show the fields of `AgentSessionFields`: Agent, Device, Runs in, Work in, then the options of the agent plugin (Permissions for each agent; for Claude Code: Model and Agent teams).

The fields SHALL start with the last choices of the project. The main button SHALL always be "Create task". "Create task" SHALL call `createTask` with the assignee `<agent>@<device>`, the `session_host` and the `session_options` only for "Start a session now". An empty select SHALL show "None". With no open project, the dialog SHALL show "Add a project first" with the button "Add a project" and no form. A workspace dialog SHALL keep the workspace of the moment it opened. While it is open, the app SHALL ignore the commands of the app menu and the Tray that open a dialog.

#### Scenario: Start a session now
- **WHEN** the project billing-api has no task of a person, and the person writes a first message and selects "Create task"
- **THEN** `createTask` gets the assignee `claude@macbook-pro`, `session_host: tmux` and `permission_mode: skip`

#### Scenario: Do not start a session
- **WHEN** the person selects "Do not start a session" and "Create task"
- **THEN** `createTask` gets no assignee, and the button label stayed "Create task"

#### Scenario: Agent decides the hosts
- **WHEN** the health of macbook-pro has the hosts tmux and orca, and the person selects the device ubuntu-01, whose health has only tmux
- **THEN** Runs in shows only tmux

### Requirement: Start session dialog
The task page, the phone task page and the Activity card SHALL open "Start session" with `AgentSessionFields` and the last choices of the project, and the buttons Cancel and "Start session". "Start session" SHALL write a person `task.assigned` with the assignee, the `session_host` and the `session_options`. "Start new session…" SHALL open the same dialog. The dialog SHALL keep the workspace of the moment it opened.

#### Scenario: Start a session of a task with none
- **WHEN** AW-1 has no session and the person selects "Start session…", then "Start session"
- **THEN** the app sends `startSession` with the chosen `claude@<device>`, and the device of the agent claims AW-1

### Requirement: Agent session on the task page
The properties SHALL start with the group "Agent session":
- with no session: "No session" and "Start session…";
- with a session: the state (Running, or Stopped with the cause), Agent, Device, Runs in, each link field of the agent and the host plugins with its label, Works in, the options, and the actions. A running session has Open terminal (or Open in Orca) and Stop. A stopped session has "Resume session" and "Start new session…".

Activity SHALL start with the card "No agent session" with "Start session…" when the task has no session, and with the card "Session stopped on <device>: <cause>" with "Resume session" and "Start new session…" when the current session ended with `crashed`, or the task has a pause that needs the person. A usage limit SHALL add the line "The limit resets at <time>." The header SHALL show the chip "Needs you: start a session" for a task with no session and no done stage.

#### Scenario: Crashed session
- **WHEN** the session of AW-2 ended with `crashed` on macbook-pro
- **THEN** Activity shows "Session stopped on macbook-pro: the agent exited" with "Resume session", and "Resume session" sends `resumeSession` with the session id

#### Scenario: Link of an Orca session
- **WHEN** the session of AW-2 runs in Orca with `host_ref {worktree, terminal, orca_session}` and `agent_ref {session_id, name}`
- **THEN** the group shows the rows "Orca worktree", "Orca terminal", "Orca session", "Claude session" and "Name"

### Requirement: Agent session in Sources
Sources SHALL have the section "Agent session" between the source and "Triage": the state, Agent, Device (the collecting device), Runs in, the agent options, the link when it runs, and "Start session", "Resume session" or "Stop session". Each action SHALL write `inbox.session_requested`. The section "Triage" SHALL keep the schedule, the instruction, Save and "Run now". "Run now" SHALL be off while no session runs. The switch "Paused" SHALL be removed.

#### Scenario: Start the triage session
- **WHEN** the triage session is stopped and the person selects "Start session"
- **THEN** the app writes `inbox.session_requested {action: start}`, and Sources shows Running when the health of the collecting device says so

## MODIFIED Requirements

### Requirement: Top bar with no workspace
The top bar SHALL show Sync and New task only when a workspace exists. The top bar SHALL have no "New session" button.

#### Scenario: First run
- **WHEN** the app starts and awd has no workspace
- **THEN** the top bar shows no Sync or New task button

#### Scenario: Workspace
- **WHEN** a workspace exists
- **THEN** the top bar shows Sync now and New task, and no New session

### Requirement: Task detail
The task page SHALL show a header with Back, the key, the project, the state chips, the need-you navigation, "Show list", the actions menu, the title, and a stage progress bar of 6 segments with the stage name. The need-you navigation SHALL show "<i> of <n> need you" with the buttons Previous and Next when the task is one of the <n> tasks of the Inbox, in the Inbox order; "<n> need you" with Next to the first of them when the task is not; and nothing when no task needs the person. "Show list" SHALL show a task list of 300 px on the left of the task page, with the tasks that need the person first, in the Inbox order, then the working tasks; a click on a row SHALL open that task on the page. "Show list" SHALL show only when the task page is 700 px or wider.

It SHALL have the tabs Activity (default), Session, Terminal and Files. When the task page without the task list is narrower than 1,000 px, it SHALL also have the tab Properties; from 1,000 px the properties SHALL show in a right panel of 280 px next to the tabs. The width SHALL be the width of the task page, not of the window. The content of the Activity and Session tabs and the message box SHALL have a maximum width of 840 px and SHALL be centred. Each task SHALL open on the Activity tab, also when the person opens another task from a task. Esc on the task page SHALL go back, except in a text field.

The properties SHALL be read-only except the actions of the group "Agent session": the group "Agent session" first, then the group "Task" with the stage, the project, the proposal versions (latest and approved), the test server, the credential names, the queue, the parent, the subtasks and the dependencies, and the progress. The properties SHALL NOT show the first message or the task id.

The Session tab SHALL show the session summary (the state, the device, the host, the claim epoch, the session id, the branch, the task id, and the link fields), then the raw thread: each event of the thread window with its text, each message with its raw text, "Show older", and the original conversation of the ancestors. The Session tab SHALL show a row for each event type, also for an unknown type (principle 8). The Files tab SHALL show the read-only folder of the task and the text of a selected file. The tabs Session, Files and Properties SHALL show the line "<n> items need you" with the button "Show in Activity" when an open gate, a start, a stopped session or a pause needs the person, so that a gate never hides behind a tab.

#### Scenario: Properties of a running session
- **WHEN** the task page of AW-2 is 1,200 px wide and its session runs in tmux
- **THEN** the right panel starts with "Agent session" and the rows State, Agent, Device, Runs in, the link rows, Works in and Options, then the group "Task"

## REMOVED Requirements

### Requirement: New task and New session
**Reason**: New task gets the section "Agent session" ("New task with an agent session section"), and the Start session dialog replaces New session ("Start session dialog").
**Migration**: The top-bar "New session" is removed. Use "Start session…" or "Start new session…" on the task page.

### Requirement: Assign in one click
**Reason**: The Activity card "No agent session" with "Start session…" replaces the Assign card.
**Migration**: "Start session…" opens the dialog with the last choices of the project; one more click starts the session.
