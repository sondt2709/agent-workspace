## 1. Docs and decision

- [x] 1.1 Write `docs/decisions/2026-11-29-agent-session-link.md` (request, decision, reasons, not in this decision)
- [x] 1.2 Change principle 2 in `docs/principles.md`: "A stop always shows its cause. You resume the work with one tap, also from the phone." Check the design test text
- [x] 1.3 Update `docs/decisions/2026-11-22-modules.md` (describe of agent and host plugins, no `orca agent launch`) and mark the changed items of older decisions
- [x] 1.4 Update `docs/prd.md` 6 (Agent, Session, Session host, Session link, "Start session" for "Assign task") and the requirements that say awd resumes or continues by itself
- [x] 1.5 Update `docs/workflow.md` (gate table: "Assign task" becomes "Start session", "Continue after usage limit" removed)
- [x] 1.6 Update `docs/design.md` 8.3, 8.3.4, 8.6, 8.9, 8.17, 8.18 (sections, fixed labels, no New session)
- [x] 1.7 Update `docs/architecture.md` (plugin roles, session link, start and resume events, continuity) and `docs/phase-1.md` 12 (stable interfaces)
- [x] 1.8 Add the CLAUDE.md UI rule line if it is not on `main` yet

## 2. Schema and contracts

- [x] 2.1 Test first: schema tests for `session.resume_requested`, `session.linked`, `inbox.session_requested`, `agent_ref`/`host_ref` on `session.started`, `session_options.agent_options`, health `agents`/`hosts`, and the state `crashed`, `cause`, `request`, `agent_ref` and `host_ref` of each item of the health `inbox.sessions[]`
- [x] 2.2 Add them to `shared/schema` (loose objects, old events still parse; `agent_teams` read as a fallback)
- [x] 2.3 Fold the new events in `shared/core` merge: the current session, its link (newest value per key), the resume request, and the newest Inbox resume request of each topic (`session_requests`)
- [x] 2.4 Run `pnpm schema:generate`; check `contracts/schemas`, `contracts/samples` and the Kotlin classes
- [x] 2.5 Write `contracts/fixtures/session-choices/cases.json` (first task, last choices, device left, agent not reported, test server gone, agent-created tasks ignored)

## 3. Plugin descriptions

- [x] 3.1 Test first: `describe()` of agent-claude, host-tmux and host-orca; the registry refuses an unknown agent
- [x] 3.2 Add `describe()` to `AgentRuntimeAdapter` and `SessionHost` in `shared/plugin-api`
- [x] 3.3 Implement it in agent-claude (label, `model`, `agent_teams`, link `session_id`, `name`), host-tmux and host-orca
- [x] 3.4 agent-claude reads `agent_options.model` and `agent_options.agent_teams` (fallback `agent_teams`)
- [x] 3.5 Replace `makeAdapter` with a registry by name in `daemon/src/sessions/plugins.ts`; unknown name fails the start with the comment
- [x] 3.6 Device health writes `agents` and `hosts`
- [x] 3.7 host-orca: `host_ref {worktree, terminal}` at the open; the Orca session id from `orca agent list` by pane key (fake Orca CLI replies recorded from Orca 1.4.268 with the source and the date); no `agent launch`

## 4. awd: only a person starts or resumes

- [x] 4.1 Test first, each test fails on `main`: a dead pane gives `session.ended {crashed}` with the cause and a push, and no window
- [x] 4.2 Remove the automatic resume in `#panes`/`#resume`; keep adoption of a live window and the exit-3 reopen of a new start
- [x] 4.3 Handle a person `session.resume_requested`: dead pane → `--resume` (or `--session-id` with no conversation); live pane with a pause → the continue notice; write `session.resumed` and `task.resumed`
- [x] 4.4 Test first, then change: claim only for a person `task.assigned` or person `task.created` with an assignee; no claim after the session ended
- [x] 4.5 Test first, then remove the 60 s start retry and the start after a first commit; keep the start at a newer person start
- [x] 4.6 Test first, then remove the usage-limit continue, the Enter at `quota_auto_resume_stale`, the gate "Continue after usage limit" and `continue_cap`; push at `resumes_at`
- [x] 4.7 Test first, then change agent errors: pause with `needs_human`, push, no retry notice
- [x] 4.8 Test first, then remove the nudge ("Turn with no update")
- [x] 4.9 Test first, then change the parent notice: no new parent session; the notice waits for the next person session
- [x] 4.10 Test first, then remove the subtask switch (`subtaskAssignee`, project setting, CLI flag, UI); an agent `task_create` ignores an assignee
- [x] 4.11 Write `agent_ref`/`host_ref` in `session.started`, and `session.linked` for later values
- [x] 4.12 Migration at the first check: a session that would be resumed ends with `crashed`; an open "Continue after usage limit" gate resolves with "Session ended"

## 5. Routes, CLI and last choices

- [x] 5.1 Test first: `POST /v1/tasks/:task/sessions/start` and `/resume`; `GET /v1/workspaces/:ws/projects/:project/session-choices`; `POST /v1/workspaces/:ws/inbox/sources/:source/topics/:topic/resume`
- [x] 5.2 Implement them in the service code (one function each, used by the routes and the CLI); remove `/assign`
- [x] 5.3 CLI: `aw session start|resume`, `aw task create --start --agent`, `aw source resume <topic> [--source <source>]`; `--assignee` alone does not start
- [x] 5.4 `lastSessionChoices` in `shared/client`, tested with `contracts/fixtures/session-choices/cases.json`
- [x] 5.5 Run `pnpm api:generate` and check `contracts/openapi.yaml`

## 6. Inbox sessions of topics

- [x] 6.1 Test first: a dead pane, or a session that does not open, gives the state `crashed` with the cause and one push; no new pane opens at the next item; the batch goes back to the waiting messages and the asks wait
- [x] 6.2 Test first: a person `inbox.session_requested {topic, action: "resume"}` opens the session once with `--resume` and the resume notice; a request from before this device collected is ignored; a person Stop clears the stopped state
- [x] 6.3 Implement it in `daemon/src/inbox/collector.ts`; remove the `main` rules "the next item starts a dead session with `--resume`" and "a new session after two timeouts with no pane"
- [x] 6.4 Health `inbox.sessions[]`: `crashed`, `cause`, `request`, `agent_ref {session_id, name}`, `host_ref {window, pane}`; remove the single `inbox.session`
- [x] 6.5 Service `resumeTopic` for the route and the CLI; remove the route `.../sources/:source/session` and the actions `start` and `stop`
- [x] 6.6 e2e in `daemon/src/inbox/inbox.e2e.test.ts`: kill the agent of a topic session, see `crashed` with its cause and no new pane after new messages and Run now, resume it with `aw source resume`, see the same session run with `--resume`

## 7. Desktop

- [x] 7.1 `AgentSessionFields` (Agent, Device, Runs in, Work in, Permissions, plugin options) from the health of the device, with a renderer test
- [x] 7.2 New task: sections "Task" and "Agent session", the radio choice, last choices, fixed "Create task"; update `create-model.ts` and its tests
- [x] 7.3 Inbox card "Create task": the same section
- [x] 7.4 Start session dialog; remove the New session dialog, the Assign card and "Assign to another device…"
- [x] 7.5 Task page: the group "Agent session" in Properties, the Activity cards "No agent session" and "Session stopped", the chip "Needs you: start a session"; update the Activity rule and `contracts/fixtures/activity/cases.json` when needed
- [x] 7.6 Sources: in the head of a topic block, a session that stopped by itself shows the chip Stopped, "Session stopped: <cause>", "Resume session" and Stop; renderer test
- [x] 7.7 Remove "New session" from the top bar, the app menu, the Tray and the command menu
- [x] 7.8 Remove the explanation texts and the changing button labels of these screens (CLAUDE.md UI rule)
- [x] 7.9 Bridge and main: `startSession`, `resumeSession`, `sessionChoices`
- [x] 7.10 Bridge and main: `resumeTopic` (replaces `triageSession`)

## 8. Android

- [x] 8.1 `android/control`: `LastSessionChoices` with `contracts/fixtures/session-choices/cases.json`; event writer for `session.resume_requested`; JVM tests
- [x] 8.2 `android/app`: `AgentSessionFields`, New task sections and fixed label, Start session screen
- [x] 8.3 Task page: the group "Agent session", the Activity cards, Resume and Stop
- [x] 8.4 `android/control`: the event writer of `inbox.session_requested {source, topic, request, action: "resume"}` and the list of stopped topic sessions from the health; JVM tests
- [x] 8.5 JVM screenshot tests for the new screens (`task android:screenshots`); `ControlHeightTest` and `ScrollBackTest` on the changed screens
- [x] 8.6 Check each changed screen on an own emulator with the fake agent, paired as Pixel 9 (`android layout --flat --no-metrics` and a screenshot)
- [x] 8.7 Inbox header: one row "Session stopped: <topic>: <cause>" with "Resume session" for each stopped topic; a JVM layout test and a screenshot test
- [ ] 8.8 Check the Inbox header row on a device (with the nuc check of 9.4). Not verified at the archive: it runs on the nuc from `main` after the merge of #13 (decision of the person, 2026-11-29)

## 9. Shared folders

- [x] 9.0.1 e2e tests that fail first: a second session in a checkout with no branch switch, and in another folder; a branch switch under a session is refused with the new fixes
- [x] 9.0.2 awd refuses only a branch switch under a session of another task (`#checkoutFree` for the checkout, its folders and the folders that hold it)
- [x] 9.0.3 The desktop notes, `docs/workflow.md` and `docs/design.md` say no "one session at a time"

## 10. Evidence and checks

- [x] 9.1 `task check` and `task leakcheck` pass on the last commit
- [x] 9.2 e2e (`task e2e`): create with "Start a session now", kill the agent, see "Session stopped", resume from the second device by the event
- [x] 9.3 Desktop screenshots before and after (local-desktop-seed), with the same seed
- [ ] 9.4 Real Orca: a session with Runs in Orca becomes an Orca agent tab (`agentIdentity: claude`) and gets `orca_session` (nuc-remote with haiku, or this Mac with approval). Not verified at the archive: it runs on the nuc from `main` after the merge of #13 (decision of the person, 2026-11-29)
- [x] 9.5 Read the full diff of each non-code file
