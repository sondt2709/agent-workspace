## MODIFIED Requirements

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

#### Scenario: Both hosts for each device
- **WHEN** the health of macbook-pro has the hosts tmux and orca, and the health of ubuntu-01 has only tmux
- **THEN** Runs in shows tmux and Orca for each of the 2 devices

## ADDED Requirements

### Requirement: Check of a selected Orca
"Runs in" of `AgentSessionFields` and of the topic dialog SHALL always show tmux and Orca. When the person selects Orca, or selects another device while Orca is selected, the app SHALL read the session-hosts route again. For this device, Orca is available when `orca.available` is true. For another device, Orca is available when the `hosts` of its health have Orca. When Orca is available, it SHALL stay selected. When it is not, or when the read fails, the app SHALL select tmux and show "Orca is not available on <device>" with the reason when awd gives one. The main button SHALL wait for the check. A later change of the health SHALL NOT change the selection. A newer selection SHALL cancel the result of an older check.

#### Scenario: Orca available with the default off
- **WHEN** the bindings of this device have `use_orca: false`, Orca is available, and the person selects Orca and "Create task"
- **THEN** Orca stays selected, and `createTask` gets `session_host: orca`

#### Scenario: Orca does not run
- **WHEN** the Orca runtime of this device does not run and the person selects Orca
- **THEN** tmux is selected again, and the form shows "Orca is not available on macbook-pro" with the reason

#### Scenario: Another device with no Orca
- **WHEN** Orca is selected and the person selects the device ubuntu-01, whose health has only tmux
- **THEN** tmux is selected, and the form shows "Orca is not available on ubuntu-01."

#### Scenario: Another selection during the check
- **WHEN** the person selects Orca and then tmux before the check ends
- **THEN** tmux stays selected and the form shows no cause
