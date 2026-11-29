## MODIFIED Requirements

### Requirement: Claim before a session
awd SHALL start or resume a session of a task only after it wrote `task.claimed {epoch, device, session, based_on}` with an epoch 1 above the highest epoch that it knows, and only when the merge applied that claim. awd SHALL claim only a task whose assignee is `<agent>@<this device>` for a registered agent plugin, whose assignee comes from a person event (a person `task.assigned`, or a person `task.created` with an assignee), that is not archived or done, and that has no accepted claim, or whose newest accepted person `task.assigned` sorts after the accepted claim. awd SHALL never claim because another device is offline, SHALL never claim for another device, and SHALL never claim again by itself after its session ended.

#### Scenario: Person start starts a session
- **WHEN** a person starts a session of a task for `claude@macbook-pro` and awd runs on macbook-pro
- **THEN** awd writes `task.claimed` with epoch 1, the merge applies it, and a tmux window `aw-<task-id>` runs the agent

#### Scenario: Task of another device
- **WHEN** a task is assigned to `claude@ubuntu-01` and awd runs on macbook-pro
- **THEN** awd writes no claim and starts no session

#### Scenario: Session ended
- **WHEN** the session of AW-7 ended with `crashed` and no person event follows
- **THEN** awd writes no new claim for AW-7

### Requirement: Stop when the task moves
When the assignee device or the accepted claim of a task is not this device and session any more, awd SHALL stop the running session of this device by its process group and SHALL write `session.ended {reason: moved}` and `task.released`. When a person starts a new session of the task on this device, awd SHALL stop the session with `session.ended {reason: replaced}` and `task.released` before the new session claims the task. A task whose session cannot start SHALL get one comment with the cause, SHALL NOT be tried again until a person starts it again, and SHALL NOT stop the other sessions of the workspace. A checkout that is not a git repository SHALL get no session. When the window of a new session does not open, awd SHALL forget that session and write the comment, so the next person start writes a new claim.

#### Scenario: Human moves the task
- **WHEN** a session of AW-7 runs on macbook-pro and a person starts a session of AW-7 for `claude@ubuntu-01`
- **THEN** macbook-pro stops the session, no process of its process group is left, and its log has `session.ended` with reason `moved` and `task.released`

#### Scenario: A task that cannot start
- **WHEN** `git worktree add` fails for AW-1 and AW-2 asks a question
- **THEN** AW-1 gets one comment "The session did not start", awd does not try AW-1 again, and the answer to AW-2 reaches its session

#### Scenario: Checkout that is not a git repository
- **WHEN** the bound checkout of the project is a plain folder
- **THEN** the task gets the comment "The session did not start" with "is not a git repository", no window opens, and no trust entry is written

#### Scenario: Window did not open
- **WHEN** tmux fails to open the window of a new session once
- **THEN** the task gets the comment "The session did not start", and only the next person start writes a claim with epoch 2

### Requirement: Reconcile and resume
At start and every 5 s, awd SHALL match its session records to the panes by the stored pane pid, never by a process search. A session that holds the accepted claim and has no live process SHALL NOT be resumed by awd: the owner device SHALL write `session.ended {reason: crashed}` with a comment that names the cause ("the agent exited", or "the device restarted" after a reboot), and SHALL send the push "Session stopped on <device>: <cause>". Only a person `session.resume_requested` SHALL resume it ("Resume of a stopped session" of agent-session-control). A resume SHALL open a new window with `--resume <uuid>`, the stored launch flags, and a continue message after `--` that names the interrupted step, and SHALL write `session.resumed`. A forced stop SHALL send SIGTERM to the process group, SIGKILL after 5 s, then SIGKILL to each remaining descendant. A resume SHALL signal no process when the session host does not list the stored pane with the stored pid. A resume of a session whose agent has no conversation yet SHALL start again with `--session-id` and the first input. A dead pane with the exit status 3 (aw-launch: awd was not ready) during the start that a person requested SHALL open again after 30 s, at most 20 times in a row; this is part of that start. When a resume finds no conversation while a prompt reached the agent before (a lost transcript), awd SHALL start the session with `--session-id`, the first input and the note "the earlier conversation of this session was lost; read `aw thread <key>`". Before a resume opens a window, awd SHALL adopt a live window `aw-<task>` whose process has the session id in its arguments, and SHALL stop any other live window with that name.

#### Scenario: Agent process killed
- **WHEN** the claude process of a session gets SIGKILL
- **THEN** awd opens no window, the thread has `session.ended` with the reason `crashed`, and the task shows "Session stopped on macbook-pro: the agent exited" with "Resume session"

#### Scenario: Resume by the person
- **WHEN** the person selects "Resume session" for that session
- **THEN** awd starts a new window with `--resume` and the same session id, and the first input after SessionStart `resume` is the continue message

#### Scenario: Window gone after a reboot
- **WHEN** the window of a session is gone after a reboot
- **THEN** awd writes `session.ended` with the cause "the device restarted", sends one push, and opens no window

#### Scenario: awd restart with a live session
- **WHEN** awd gets SIGKILL and starts again while the agent runs
- **THEN** the tmux window still runs the same pid, and awd does not resume it

#### Scenario: awd not ready
- **WHEN** the pane of a new session ends with the exit status 3
- **THEN** awd opens it again after 30 s

#### Scenario: Lost transcript
- **WHEN** a prompt reached the agent, its transcript is gone, and the person resumes the session
- **THEN** awd starts the session with `--session-id`, and the first input with the note about the lost conversation

### Requirement: Session link data
`session.started` SHALL have `name` (the `-n` value of the launch, or null), `terminal {window, pane}`, `agent_ref` and `host_ref`. `agent_ref` and `host_ref` SHALL be maps of strings that the agent plugin and the host plugin fill with the keys of their `describe().link`. When a plugin learns a value after the start, awd SHALL write `session.linked {session, agent_ref?, host_ref?}`; the newest value of each key SHALL win. The `session.resumed` of an `[AW resume]` input SHALL have the `terminal` and the `pids` of the new pane, and SHALL update `host_ref`. The desktop and the phone SHALL show each link field with the label of `describe().link`.

#### Scenario: tmux session
- **WHEN** a session of AW-7 starts in the tmux window `aw-<task-id>`
- **THEN** `session.started` has the name `AW-7`, `agent_ref {session_id, name: "AW-7"}` and `host_ref {window, pane}`

#### Scenario: Orca session id later
- **WHEN** host-orca finds the Orca session id of the terminal of AW-7 after the first hook
- **THEN** awd writes one `session.linked` with `host_ref.orca_session`, and the task page shows "Orca session"

### Requirement: A worktree needs a commit
Before AW makes a worktree (tmux or Orca), awd SHALL check that the `HEAD` of the checkout names a commit. When it names none, the start SHALL fail before any `git worktree` or Orca call, with one comment: "The session did not start on <device>: <checkout> has no commit yet. Make a first commit there, or start a session with "Project checkout"." After a first commit, the session SHALL start only at the next person start.

#### Scenario: Repository with no commit
- **WHEN** the checkout of billing-api is a git repository with no commit and AW-1 asks for a worktree
- **THEN** the task gets one comment that says "has no commit yet", the host gets no call, and no session runs

#### Scenario: First commit later
- **WHEN** the person makes a first commit in that checkout and no person starts AW-1 again
- **THEN** no session of AW-1 starts

### Requirement: Start again after a person assignment
awd SHALL write the comment of a failed start with `kind: "start_failed"` and `start`, the id of the person start that failed. A person start SHALL count as failed only by a comment whose `start` is its id; a comment with no `start` (an older awd) SHALL count for each person start before it. So a newer person start that merges while AW tries an older one SHALL NOT be blocked. When the newest applied person `task.assigned` of a task is newer than the last failed start of that task on this device, awd SHALL try the start at its next check, and a new failure SHALL write its comment again, also for the same cause. With no newer person start, awd SHALL NOT try the start again.

#### Scenario: Restart after a failed start
- **WHEN** the start of AW-1 failed, and a person starts AW-1 again with the same agent 1 s later
- **THEN** awd tries the start within 5 s, and the thread gets a second "The session did not start" comment

#### Scenario: No person start
- **WHEN** the start of AW-1 failed, and no person starts it again
- **THEN** awd does not try again and writes no second comment

#### Scenario: A newer start merges during a failed start
- **WHEN** awd tries the start of AW-1 for `codex@macbook-pro`, a person start for `claude@macbook-pro` merges, and then the codex start fails with a comment that is newer than the claude start
- **THEN** the comment names the codex start, and awd starts the claude session at its next check

### Requirement: Working folder of a session
A new session SHALL work in the folder of the effective `work_in`. `worktree`: the folder that the task used before, else a new git worktree `<AW_HOME>/worktrees/aw-<key>` (tmux, with `-<n>` when the name is taken) or the Orca worktree `aw-<key>`. `checkout`: the project checkout with `aw/<key>` checked out by `git switch`; awd SHALL refuse the start when a running session of another task works in the checkout, in a folder in it, or in a folder that holds it, because the switch changes the files under that session. `checkout` with `switch_branch: false`: the project checkout as it is, with no branch, no `git switch`, no checkpoint push and no commit of unpushed work on a move; running sessions of other tasks MAY work in the same checkout. `folder`: the absolute folder as it is, with no branch, no checkpoint push and no commit of unpushed work on a move; running sessions of other tasks MAY work in the same folder, in a folder in it, or in a folder that holds it; awd SHALL refuse a missing folder, a folder in AW_HOME or in a workspace folder, and a folder that holds AW_HOME or a workspace folder. Each refusal SHALL be one thread comment, and the task SHALL get no session.

#### Scenario: Worktree named by key
- **WHEN** the first session of AW-1 starts in tmux
- **THEN** its folder is `<AW_HOME>/worktrees/aw-AW-1` on the branch `aw/AW-1`

#### Scenario: Branch switch in a checkout with a session
- **WHEN** AW-1 runs in the project checkout and AW-2 asks for the checkout with "Switch to the task branch" on
- **THEN** AW-2 gets the comment that the checkout has the session of AW-1, with the fixes "stop that session", "turn off Switch to the task branch" and "use Separate worktree", and no session

#### Scenario: Second session in a checkout with no branch switch
- **WHEN** AW-1 runs in the project checkout and AW-2 starts with `work_in: checkout` and `switch_branch: false`
- **THEN** AW-2 gets a session in the checkout, and the branch of the checkout does not change

#### Scenario: Checkout with no branch switch
- **WHEN** the checkout has `main` checked out and AW-1 starts with `work_in: checkout` and `switch_branch: false`
- **THEN** the session works in the checkout, the checkout still has `main`, no branch `aw/AW-1` exists, and `session.started` has no branch

#### Scenario: Second session in another folder
- **WHEN** AW-1 runs in the folder `/srv/service` and AW-2 starts with `work_in: folder` and the folder `/srv/service` or `/srv`
- **THEN** AW-2 gets a session in that folder

## REMOVED Requirements

### Requirement: Turn with no update
**Reason**: AW sends no text to an agent on its own (decision 2026-11-29-agent-session-link).
**Migration**: The person writes a message to ask for an update. Old `message.sent {kind: nudge}` events still show in the Session tab.
