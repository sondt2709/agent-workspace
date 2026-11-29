## ADDED Requirements

### Requirement: Agent session on the phone
The phone SHALL have the same section "Agent session" as the desktop in New task, in Start session and in the task page:
- the radio choice in New task, Agent, Device, Runs in, Work in and the agent options from the health of the selected device;
- the last choices of the project from `lastSessionChoices` of `android/control`;
- on the task page, the group "Agent session" and the Activity cards "No agent session" and "Session stopped on <device>: <cause>" with "Start session…", "Resume session", "Start new session…" and "Stop".

The phone runs no agent, so Device SHALL list computers only. The phone has no Sources screen: the Inbox header SHALL show the state of the triage session with "Start session", "Resume session" and "Stop session", which write `inbox.session_requested`, and "Run now" SHALL be off while no triage session runs.

#### Scenario: Start a session from the phone
- **WHEN** AW-3 has no session and the person taps "Start session…", then "Start session" with macbook-pro
- **THEN** the phone log has a person `task.assigned` with `claude@macbook-pro`, and macbook-pro starts the session

#### Scenario: Last choices on the phone
- **WHEN** the newest person task of billing-api used Orca and Accept edits
- **THEN** the phone New task selects Runs in Orca and Accept edits

## MODIFIED Requirements

### Requirement: Each desktop field in the phone New task
The phone New task SHALL have each field of the desktop New task in the same 2 sections:
- "Task": first message, title (blank: the first line of the first message), project, test server, parent task (open tasks of the project), credentials (chips of the names that the tasks of the workspace use, and a field for another name);
- "Agent session": the radio choice and the agent fields.

It SHALL use the compact components and keep the pinned "Create task" bar. The button label SHALL always be "Create task".

#### Scenario: All fields
- **WHEN** the person writes "Add a CSV export", the title "CSV export", picks a parent task and the credentials staging-db and github-token, keeps "Start a session now", and taps "Create task"
- **THEN** `task.created` has the title "CSV export", the parent, both credential names, an assignee and `session_options.permission_mode: skip`

### Requirement: Phone actions
Each human action of the phone SHALL write one event to the phone's own log through the event writer of `shared`, then start a targeted scan of the engine and a refresh of the index: a gate answer (`gate.answered` with the gate id and version), a message to a running session (`message.sent` with the session id), a new task (`task.created` with the next free key of the workspace), a session start (a person `task.assigned`), a resume (`session.resume_requested`), a stop (`session.stop_requested`) and a triage session request (`inbox.session_requested`). A gate answer that needs a comment ("Request changes", "Reject") SHALL not be sent without one. The card SHALL show "Answer sent, waiting for <owner device>" until the gate is resolved, and SHALL say when the owner device is offline. A message SHALL be refused when the task has no running session. A new task SHALL be refused with the text "The phone does not have workspace.yaml of this workspace yet. Wait for the sync, then try again." while the phone does not know the `key_prefix` of `workspace.yaml`, and the phone SHALL write no `task.rekeyed` in that state; the phone SHALL NOT use a default prefix. "Create task" SHALL be off while a create runs. A change of the project on New task SHALL load the last choices of the new project. The end of a create or a credential add SHALL close its form only when the form is the top screen.

#### Scenario: Answer from the phone
- **WHEN** the human selects "1000/min" on the card of gate G version 1 of AW-7
- **THEN** the phone log of AW-7 has `gate.answered {gate: G, version: 1, answer: "1000/min"}`, the engine scans that file, and the card shows "Answer sent, waiting for ubuntu-01"

#### Scenario: New task from the phone with no session
- **WHEN** the human creates a task in project `api` with "Do not start a session", and the highest key is AW-12
- **THEN** the phone writes `task.created` with key AW-13 and no assignee, and the task shows "No agent session"

#### Scenario: New task before workspace.yaml
- **WHEN** the phone has the task logs but not `tasks/workspace.yaml`, and the human creates a task or the phone has a duplicate key to rekey
- **THEN** the create is refused with the text about workspace.yaml, and the phone writes no event

#### Scenario: Project change on New task
- **WHEN** the human selects project `api`, then selects project `web`, whose last person task used ubuntu-01
- **THEN** the device is ubuntu-01

#### Scenario: Request changes needs a comment
- **WHEN** the human selects "Request changes" with an empty comment
- **THEN** the app writes nothing and asks for the comment
