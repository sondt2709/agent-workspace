# agent-session-control Specification

## Purpose
Who starts, resumes and stops an agent session: only a person, never AW on its own. The start and resume events, the session link of the plugins, and the last choices of a project (openspec agent-session-link).
## Requirements
### Requirement: Only a person starts or resumes a session
awd SHALL start a session of a task only for a person `task.assigned`, or a person `task.created` with an assignee, that is newer than the current session of the task. awd SHALL resume a session only for a person `session.resume_requested {session}` of the current session. An event by an agent actor or by `aw@<device>` SHALL never start or resume a session. The MCP server SHALL have no tool that starts or resumes a session.

#### Scenario: Create with "Start a session now"
- **WHEN** a person creates AW-3 with "Start a session now", the agent Claude Code and the device macbook-pro
- **THEN** `task.created` has the assignee `claude@macbook-pro`, and macbook-pro claims AW-3 and starts one session

#### Scenario: Create with "Do not start a session"
- **WHEN** a person creates AW-3 with "Do not start a session"
- **THEN** `task.created` has no assignee, no device claims AW-3, and the task page shows "No agent session" with "Start session…"

#### Scenario: Agent creates a task
- **WHEN** the agent of AW-12 calls `task_create` with an assignee in its input
- **THEN** the new task has no assignee, and no session starts

### Requirement: Resume of a stopped session
At a person `session.resume_requested` of the current session, the owner device SHALL:
- with a dead pane: open a new window with `--resume <session id>`, or start again with `--session-id` and the first input when the agent has no conversation;
- with a live pane and a pause: deliver the notice "The person resumed the session. Continue the interrupted step.";
- write `session.resumed` and `task.resumed`, and set the resume count to 0.

A request for a session that is not the current session, or that runs with no pause, SHALL change nothing.

#### Scenario: Resume after a crash
- **WHEN** the session of AW-7 ended with `crashed` and the person taps "Resume session" on the phone
- **THEN** the phone writes `session.resume_requested`, and macbook-pro opens a window with `--resume` and the same session id

#### Scenario: Resume after a usage limit
- **WHEN** the session of AW-7 is alive with the pause `usage_limit` and the person selects "Resume session"
- **THEN** the session gets one notice, and the pause ends

### Requirement: One current session for each task
A task SHALL have at most one current session: the session of the newest applied `session.started`. "Start new session…" SHALL write a person `task.assigned`. The device of the old session SHALL stop it with `session.ended {reason: replaced}` before the new session claims the task. The Session tab SHALL keep each older session.

#### Scenario: Start a new session
- **WHEN** the session of AW-7 is stopped and the person selects "Start new session…" with `claude@ubuntu-01`
- **THEN** ubuntu-01 claims AW-7 with a higher epoch and starts a new session, and the Session tab shows both sessions

### Requirement: Last session choices of a project
New task, the Inbox card "Create task" and Start session SHALL preselect the last choices that a person made in the project. The rule `lastSessionChoices` SHALL read only person events of the project:
- start or not, the test server and the credentials: from the newest person `task.created`;
- the agent, the device, the host and the session options: from the newest person `task.created` with an assignee or person `task.assigned`.

A value that is not valid any more SHALL use the default:
- a device that is not in the project: the first device of the project;
- an agent that the device does not report: its first agent;
- a test server or credential that does not exist any more: none.

With no person event, the defaults SHALL be "Start a session now", the first agent of the first device of the project, `permission_mode: skip`, and a worktree. awd and `android/control` SHALL pass the same cases of `contracts/fixtures/session-choices/cases.json`.

#### Scenario: Second task of a project
- **WHEN** the person created AW-3 in billing-api with "Do not start a session", Orca and the test server staging-1, then opens New task for billing-api
- **THEN** New task selects "Do not start a session", Runs in Orca and the test server staging-1

#### Scenario: Device left the project
- **WHEN** the last start in billing-api used ubuntu-01, and ubuntu-01 is not in the project any more
- **THEN** New task selects the first device of the project

#### Scenario: Same choices on the phone
- **WHEN** the desktop created the last task of billing-api with Accept edits
- **THEN** the phone New task for billing-api selects Accept edits

