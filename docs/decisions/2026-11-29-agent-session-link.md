# Decision: only a person starts or resumes an agent session, and each task has one session link

| Item | Value |
|---|---|
| Date | 2026-11-29 |
| Status | Accepted by the product owner (prototype AW Agent Session Prototype v6 and the gate of 2026-11-29) |
| Changes | Principle 2 and design test question 3 of `../principles.md`; item 1 of `2026-11-22-modules.md`; `2026-11-22-task-model.md` §5.1; `2026-11-25-agent-pushes-updates.md` item 4; `2026-11-23-manual-move.md` item 3; `../prd.md` 6, TSK-17, TSK-26, CNT-04 to CNT-19, AGT-04, AGT-06, AGT-19; `../workflow.md` 3 and 4; `../design.md` 8.3, 8.6, 8.9, 8.17, 8.18; `../architecture.md`; `../phase-1.md` 12; openspec change `agent-session-link` |

## Request
The UI mixed the task and the agent: one form held the assignee, the permissions, the Claude options and "Start the agent now". awd also started, resumed and sent text to agents by itself: after an assignment, a crash, a reboot, a usage limit, a turn with no update, a done subtask, and at the next item of a dead Inbox session. The person asked for 3 changes:
- An agent session that is separate from the task.
- A start or a resume only by a click of the person.
- Agent types that are plugins, not Claude code in the core.

## Decision
1. **Only a person starts, resumes or stops an agent session.** awd never starts, resumes, continues, retries or nudges an agent by itself. An event of an agent actor or of `aw@<device>` never starts or resumes a session. The MCP server has no tool that starts or resumes a session.
2. **A stop shows its cause.** A crash, a reboot, a usage limit and an agent error stop the session with its cause, and the owner device sends a push. The person taps "Resume session". At the reset time of a usage limit, AW sends one push and no text to the agent.
3. **Start** is a person `task.assigned`, or a person `task.created` with an assignee. **Resume** is the person event `session.resume_requested {session}`. **Inbox session of a topic**: Start and Stop stay the topic setting `session.paused` of a person `source.configured` (openspec `inbox-topics`). A session that stops by itself (its pane exits, or it does not open) stays stopped with its cause and one push; its batch and its asks wait. "Resume session" is the person event `inbox.session_requested {source, topic, request, action: "resume"}`. The collecting awd acts once on each request id, and opens the same session with `--resume`.
4. **One current session for each task.** Each Inbox topic has one Inbox session. "Start new session…" writes a person `task.assigned`. The old session ends with `session.ended {reason: replaced}`. The Session tab keeps each older session.
5. **Session link.** `session.started` has `agent_ref` (Claude: `{session_id, name}`) and `host_ref` (tmux: `{window, pane}`; Orca: `{worktree, terminal}`). A value that comes later goes in `session.linked`, for example the Orca session id `{orca_session}`. The newest value of each key wins.
6. **Agent types are plugins.** `AgentRuntimeAdapter.describe()` gives the label, the options and the link fields. `SessionHost.describe()` gives the label and the link fields. Device health reports the agents and the hosts of each device. The UI shows only what the plugins describe. Only the agent plugin `claude` exists in this change.
7. **Agent teams is a Claude Code feature and an option of agent-claude.** Agent teams and the model are `session_options.agent_options` (`{agent_teams, model}`). AW reads the old field `session_options.agent_teams` when `agent_options` has no `agent_teams`. `permission_mode` stays an AW field.
8. **AW never uses `orca agent launch`.** host-orca opens a terminal tab with `orca terminal create` and `aw-launch`. Orca still shows it as an agent tab through its hooks in the user Claude settings (tested on Orca 1.4.268). host-orca reads the Orca session id from `orca agent list` by the pane key.
9. **One section "Agent session".** New task, the Inbox card "Create task" and the task page have it. In Sources, the head of a topic block shows "Session stopped: <cause>" with "Resume session". The phone Inbox header shows the same for each stopped topic. New task and the Inbox card have the choice "Start a session now" or "Do not start a session". Then come Agent, Device, Runs in (tmux or Orca), Work in, and the options of the agent plugin (Permissions for each agent; Claude Code: Model and Agent teams). The main button is always "Create task".
10. **Removed actions.** The top-bar button "New session", the command "New session", the Assign card, "Assign to another device…" (replaced by "Start new session…"), the gate "Continue after usage limit", the nudge, the start retry after 60 s, the new parent session for a done subtask, the subtask switch "Assign new subtasks to the default device", and the automatic open of a dead Inbox session at its next item.
11. **Last choices of a project.** New task, the Inbox card and Start session preselect the last choices that a person made in the project: start or not, agent, device, Runs in, Work in, permissions, agent options, test server and credentials. The rule `lastSessionChoices` reads only person events. awd and `android/control` pass the same cases of `contracts/fixtures/session-choices/cases.json`.
12. **UI rule in `CLAUDE.md`.** The components show what they do. Explanation text is only for a complex item: the skip permissions warning, the project checkout warning, the cause of a stop and the reset time of a usage limit. Each button has a fixed label.

## Reasons
- The person controls when an agent works and what it costs. An agent turn that the person did not ask for can use a plan limit or do work that the person did not want.
- A stop with its cause and a one-tap "Resume session", also from the phone, keeps principle 2 with no automatic action.
- The start and the resume are events, so the phone, which has no awd, can do them (principle 1).
- A plugin description lets a second agent type come with no change of the core or the UI (principle 9).
- Orca's own hooks make a plain terminal tab an Orca agent tab, so AW keeps the AW connection of the agent plugin in the command of each session.
- Last choices from the events need no extra project field that can disagree with the tasks.

## Not in this decision
- A second agent plugin (for example Codex). `describe()` makes it possible later.
- A basic link for an agent with no AW plugin.
- "Link an existing session", for a session started outside AW.
- An "Ask for an update" button. With no nudge, the person writes a message.
- Moving the other Claude code out of `daemon/src/sessions/manager.ts` (settings, auth, doctor).
