## MODIFIED Requirements

### Requirement: Session host choice
awd SHALL pick the host of a new session in this order: the `session_host` of the newest event of the task that names one, from the applied `task.assigned` events and `task.created` (an assignment with no `session_host` keeps the host of an earlier event); the `session_host` of the checkout in the bindings of the device; `orca` when the bindings have `use_orca: true`; else `tmux`. `use_orca` SHALL be only this default: an explicit `orca` of the task or of the checkout SHALL NOT need it. When the choice is `orca` but Orca is not available, or the contract tests do not cover the Claude Code version of the device (AW cannot answer its trust screen in Orca), the session SHALL run in tmux and the task SHALL get one comment with the cause. For a start and for the health, awd SHALL detect Orca again at most once per 60 s. The session record SHALL keep its host, a resume SHALL use that host, and `session.started` SHALL name it. A task SHALL keep its branch and its folder when it changes host: when the branch of the task is checked out in a folder that AW made for the task (`<AW_HOME>/worktrees/<task-id>` or the Orca worktree `aw-<task-id>`), a tmux session SHALL run in that folder; when the choice is `orca` and the branch is checked out in `<AW_HOME>/worktrees/<task-id>`, the session SHALL run in tmux there and the task SHALL get one comment that names the branch and the folder. A comment about a cause SHALL be written again when the same cause comes back after a session in Orca.

#### Scenario: Orca by default
- **WHEN** the bindings of the device have `use_orca: true` and a task with no `session_host` is assigned to `claude@macbook-pro`
- **THEN** the session runs in Orca, and `session.started` has `host: orca`

#### Scenario: Orca asked, not the default
- **WHEN** a task has `session_host: orca`, the bindings have `use_orca: false`, and Orca is available
- **THEN** the session runs in Orca, and the task gets no comment about the host

#### Scenario: No host and no default
- **WHEN** a task and its checkout name no host, the bindings have `use_orca: false`, and Orca is available
- **THEN** the session runs in tmux

#### Scenario: Orca asked but not available
- **WHEN** a task has `session_host: orca` and the Orca runtime does not run
- **THEN** the session runs in tmux, and the task gets one comment "Orca is not available on macbook-pro"

#### Scenario: Claude Code version not covered
- **WHEN** the bindings have `use_orca: true` and the Claude Code version of the device is 2.2.0 (not covered)
- **THEN** the session runs in tmux, and the task gets one comment "Orca needs a Claude Code version that AW covers"

#### Scenario: Host of the create, assignment later
- **WHEN** a task is created with `session_host: orca` and no assignee, and is then assigned to `claude@macbook-pro` with no `session_host`
- **THEN** the session runs in Orca

#### Scenario: Checkout binding
- **WHEN** the bindings have `use_orca: true`, the checkout has `session_host: tmux`, and the task names no host
- **THEN** the session runs in tmux

#### Scenario: From Orca to tmux
- **WHEN** a session of AW-1 ran in the Orca worktree `aw-<task-id>` on `aw/AW-1`, it stopped, and AW-1 is assigned again with `session_host: tmux` (or Orca is down)
- **THEN** the new session runs in tmux in that Orca worktree on `aw/AW-1`, and git gives no "already checked out" error

#### Scenario: From tmux to Orca
- **WHEN** a session of AW-1 ran in tmux in `<AW_HOME>/worktrees/<task-id>` on `aw/AW-1`, it stopped, and AW-1 is assigned again with `session_host: orca`
- **THEN** the new session runs in tmux in the same folder, the task gets one comment "The branch aw/AW-1 is checked out in ...", and no branch `aw/AW-1-2` exists
