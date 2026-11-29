## ADDED Requirements

### Requirement: Orca session id in the link
host-orca SHALL fill `host_ref {worktree, terminal}` at the open. After each hook event of a session with no `orca_session` value, host-orca SHALL read `orca agent list --worktree id:<worktree> --json`, at most once per 30 s, and SHALL find the agent whose `paneKey` is `<tabId>:<leafId>` of the terminal (`terminal show`). It SHALL return `{orca_session: <orcaSessionId>}`, and awd SHALL write `session.linked`. A new id after `/clear` SHALL write a new `session.linked`. A failure SHALL write no event and no comment.

#### Scenario: First report to Orca
- **WHEN** the Claude session of AW-7 in Orca sends its first hook, and Orca lists an agent with the pane key of its terminal
- **THEN** the thread has one `session.linked` with `host_ref.orca_session`

#### Scenario: Orca does not list it yet
- **WHEN** `orca agent list` has no agent with that pane key
- **THEN** awd writes nothing and reads again after 30 s at the next hook

### Requirement: An Orca terminal tab for each agent
host-orca SHALL open a session with `orca terminal create` and the command of the agent plugin. It SHALL NOT use `orca agent launch` or `orca worktree create --agent`, so that the command of each session has the AW connection of the agent plugin.

#### Scenario: Claude in Orca
- **WHEN** a person starts a session of AW-7 with Runs in Orca
- **THEN** the fake Orca CLI gets `terminal create` with the `aw-launch` command, and no `agent launch`
