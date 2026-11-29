# session-options Specification

## Purpose
The session options of a task: the permission mode (including Skip permissions, set only by a person), Claude Code agent teams and the working folder (a separate worktree, the project checkout or another folder). Who sets them, the effective value, the AW guard of each session, the launch, what each screen shows, and the phone session actions.
## Requirements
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

### Requirement: The warning of skip permissions
The desktop (New task, New session, Assign, project Settings) and the phone SHALL show a warning with "Skip permissions": the agent runs each command as the person with no gate, and a hidden command can still act as the person in AW.

#### Scenario: A person selects skip permissions
- **WHEN** a person selects "Skip permissions" in New task
- **THEN** the dialog shows "A hidden command can still act as you in AW"

### Requirement: Only a person sets the options
awd SHALL refuse `session_options` on a create or assign request of a session caller, and a project edit of `permission_mode` by a session caller, with 403 `refused`. The effective permission mode SHALL be the task value, else the project default; a project default `skip` SHALL count only when a person created the task.

#### Scenario: Agent subtask in a skip project
- **WHEN** the project default is `skip` and an agent creates a subtask with `aw task create` in its session
- **THEN** the effective mode of the subtask is `default`

#### Scenario: Agent sends options
- **WHEN** a session caller sends `session_options` to the create route
- **THEN** awd answers 403 `refused` and writes no event

### Requirement: Guard of a session
Each session SHALL have the AW guard, in every mode: the deny rules of the person `aw` commands in the session settings, and the PreToolUse check of `aw-hook`. The check SHALL deny a Bash command whose text names a person `aw` command at a word start (also inside `sh -c "…"`), the awd socket, a workspace folder, or a path in AW_HOME outside `worktrees/` and the credentials folder of the session (as a path, `~/…`, `$HOME/…` or `$AW_HOME`, with no `..` out of these folders, and as a relative path with `..` from the working folder, or a relative path after a `cd` to `~`, `$HOME`, `${HOME}` or an absolute folder (soc-15)); a file edit tool on a path in AW_HOME outside `worktrees/` or in a workspace folder; a Read, Grep, Glob (also the folder of its pattern) or LS in AW_HOME outside `worktrees/` and the credentials folder of the session. A file tool path SHALL count with its symbolic links resolved. The hook SHALL print its deny also when it cannot write its event. awd SHALL write one thread comment for each deny.

The check SHALL compare the command names and the folder paths in any case, and SHALL resolve each path with the native real path (the case on disk): the default macOS file system finds `AW gate answer` and `~/.AW/sessions/<id>/mcp-token` as `aw` and `~/.aw` (final check fc1-8).

#### Scenario: Wrapped person command in skip mode
- **WHEN** an agent in a skip session runs `sh -c "aw gate answer <gate> Allow"`
- **THEN** the PreToolUse hook denies it with "AW denied" and the gate stays open

#### Scenario: Work in the worktree
- **WHEN** an agent runs `cat <AW_HOME>/worktrees/aw-AW-1/README.md`
- **THEN** the guard allows it

### Requirement: Launch with the options
The session settings file SHALL have `skipDangerousModePermissionPrompt: true` for `skip`, and `env.CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS: "1"` with `teammateMode: "in-process"` for agent teams. `claude` SHALL get `--permission-mode` with `default`, `acceptEdits` or `bypassPermissions`. The session record and `launch.json` SHALL keep the mode and the teams value; a resume SHALL keep them.

#### Scenario: Skip session starts
- **WHEN** a session of a task with the effective mode `skip` starts
- **THEN** the arguments have `--permission-mode bypassPermissions` and no warning dialog shows

### Requirement: Agent teams follow the lead
AW SHALL follow the lead session only. A gate tool (AskUserQuestion, ExitPlanMode) of a teammate or a subagent (a hook event with `agent_id`) SHALL open no gate: the PreToolUse hook SHALL deny it with "a teammate asks the team lead", and awd SHALL write one comment "AW denied <tool>".

#### Scenario: A teammate asks a question
- **WHEN** a teammate calls AskUserQuestion
- **THEN** the hook denies the call, no gate opens, and the thread has one comment "AW denied AskUserQuestion"

### Requirement: Show where and how a session works
The task SHALL show the permission mode, agent teams and "Works in <path> · branch <branch>" of the running session, else the effective values for the next session. The desktop SHALL show a red chip "Skips permissions" and a chip "Agent teams" in the task header, Copy for the path, and Open when the session runs on this device. Open SHALL open only a real folder that is not a macOS bundle (an extension such as `.app`, or a `Contents/Info.plist`), because Finder starts a bundle; for a file or a bundle it SHALL show an error and open nothing. The phone SHALL show the same values on the task.

#### Scenario: Running skip session
- **WHEN** a session runs in skip mode in `<AW_HOME>/worktrees/aw-AW-1`
- **THEN** the task header has the red chip "Skips permissions" and Properties show "Works in <AW_HOME>/worktrees/aw-AW-1 · branch aw/AW-1"

#### Scenario: Open a session folder that is an app
- **WHEN** a session of `AW-1` works in the folder `/Applications/Example.app` on this device and the person selects Open
- **THEN** the app shows "/Applications/Example.app is an app or a bundle. AW does not open it." and Finder starts nothing

### Requirement: Phone session actions
The phone SHALL have "Stop" for a running session, which writes the person event `session.stop_requested {session}`; "Resume session" for a stopped session, which writes `session.resume_requested {session}`; and "Start session…" and "Start new session…", which write a person `task.assigned` with the chosen agent, device, host and options. The session device SHALL stop the named session with the reason `stopped`.

#### Scenario: Stop from the phone
- **WHEN** the person taps "Stop" on the phone
- **THEN** the session device stops the session, and the task shows "Session stopped on <device>: stopped by a person"

#### Scenario: Resume from the phone
- **WHEN** the person taps "Resume session" for a crashed session
- **THEN** the phone log has `session.resume_requested`, and the owner device resumes the session

### Requirement: Workspace dialogs survive a narrow window
The desktop dialogs Add a workspace, Rename and Remove from this device SHALL live in the dialog provider, so a window resize below 600 px that hides the navigation SHALL NOT close them (npc-11).

#### Scenario: Rename during a resize
- **WHEN** the person types a new name in Rename and the window gets narrower than 600 px
- **THEN** the dialog stays open with the typed name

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

