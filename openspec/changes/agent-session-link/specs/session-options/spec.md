## MODIFIED Requirements

### Requirement: Session options of a task
A person SHALL set the session options for a task:
- the permission mode (`default`, `accept_edits`, `skip`);
- the working folder (`worktree`, `checkout`, or `folder` with an absolute path) and, for `checkout`, "Switch to the task branch" (`switch_branch`, on by default);
- the agent options of the selected agent plugin, as `agent_options` (for Claude Code: `model` and `agent_teams`).

New task, Start session and the Inbox card "Create task" of the desktop, New task and Start session of the phone, and `aw task create|session start` SHALL send them as `session_options` of `task.created` or `task.assigned`. A project SHALL have a default permission mode (`permission_mode` of `project.yaml`, default `default`), set in the project Settings and with `aw project edit --permission-mode`. An old `session_options.agent_teams` SHALL be read as `agent_options.agent_teams` when `agent_options` has no `agent_teams`.

#### Scenario: New task with skip permissions
- **WHEN** a person creates a task with "Skip permissions", "Agent teams" on and "Project checkout"
- **THEN** `task.created` has `session_options {permission_mode: "skip", work_in: "checkout", folder: null, switch_branch: true, agent_options: {agent_teams: true}}` and the task page shows these values

#### Scenario: Old event with agent teams
- **WHEN** a `task.assigned` of an older version has `session_options.agent_teams: true`
- **THEN** the session starts with agent teams on

#### Scenario: Project checkout with no branch switch
- **WHEN** a person selects "Project checkout" and turns off "Switch to the task branch"
- **THEN** the event has `switch_branch: false`

### Requirement: Phone session actions
The phone SHALL have "Stop" for a running session, which writes the person event `session.stop_requested {session}`; "Resume session" for a stopped session, which writes `session.resume_requested {session}`; and "Start session…" and "Start new session…", which write a person `task.assigned` with the chosen agent, device, host and options. The session device SHALL stop the named session with the reason `stopped`.

#### Scenario: Stop from the phone
- **WHEN** the person taps "Stop" on the phone
- **THEN** the session device stops the session, and the task shows "Session stopped on <device>: stopped by a person"

#### Scenario: Resume from the phone
- **WHEN** the person taps "Resume session" for a crashed session
- **THEN** the phone log has `session.resume_requested`, and the owner device resumes the session

### Requirement: Skip permissions preselected in New task
When the project has no last choice of a person, New task on the desktop and on the phone SHALL preselect "Skip permissions" (owner decision 38). The person SHALL be able to select "Project default · <mode>", "Default" or "Accept edits" instead. "Project default" SHALL send no permission mode. A task that an agent creates SHALL never get `skip` from this preselect or from a project default.

#### Scenario: First task of a project
- **WHEN** a person opens New task for billing-api, which has no task of a person
- **THEN** Permissions shows "Skip permissions" and the skip warning

#### Scenario: Project default
- **WHEN** the person selects "Project default" and creates the task
- **THEN** `task.created` has `session_options.permission_mode: null`

### Requirement: Separate worktree needs a commit
New task, Start session and the Inbox card "Create task" on the desktop, and New task and Start session on the phone, SHALL disable "Separate worktree" when the health of the selected device has `has_commit: false` for the checkout of the project. The form SHALL show "This checkout has no commit yet." and SHALL select "Project checkout" when "Separate worktree" was selected. With no health value, the option SHALL stay enabled.

#### Scenario: Checkout with no commit
- **WHEN** the person opens New task for my-notes, whose checkout on macbook-pro has no commit
- **THEN** "Separate worktree" is disabled with the line, and "Project checkout" is selected

#### Scenario: After the first commit
- **WHEN** the health of macbook-pro changes to `has_commit: true`
- **THEN** "Separate worktree" is enabled again

## REMOVED Requirements

### Requirement: Permissions at the top of New task
**Reason**: The agent fields move to the section "Agent session", and Permissions is an option of the agent there.
**Migration**: None. The section shows Agent, Device, Runs in, Work in, then Permissions and the agent options.

### Requirement: Agent teams and start preselected
**Reason**: The last choices of the project replace the fixed preselects (agent-session-control "Last session choices of a project").
**Migration**: With no person event in the project, the defaults are "Start a session now" and agent teams off.
