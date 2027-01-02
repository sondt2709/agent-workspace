# agent-plugin-description Specification

## Purpose
The description that each agent plugin and each session host plugin gives of itself: the label, the options and the link fields, and the agents and hosts in the device health (openspec agent-session-link).
## Requirements
### Requirement: Agent plugin description
`AgentRuntimeAdapter` SHALL have `describe()`, which returns the name, the label, the options and the link fields. An option SHALL have a key, a label, a kind (`boolean` or `choice`), the choices of a `choice`, and a default. A link field SHALL have a key and a label. agent-claude SHALL describe the label "Claude Code", the options `model` (a choice: Default, opus, sonnet, haiku) and `agent_teams` (a boolean, label "Agent teams"), and the link fields `session_id` ("Claude session") and `name` ("Name"). awd SHALL get the adapter of an agent by its name from a registry; an unknown name SHALL fail the start with the comment "The session did not start on <device>: no agent plugin <name>".

#### Scenario: Claude description
- **WHEN** awd asks agent-claude for its description
- **THEN** it gets the label "Claude Code", the options `model` and `agent_teams`, and the link fields `session_id` and `name`

#### Scenario: Unknown agent
- **WHEN** a person starts a session for `codex@macbook-pro` and no plugin `codex` is registered
- **THEN** the task gets one comment that names the missing plugin, and no window opens

### Requirement: Host plugin description
`SessionHost` SHALL have `describe()`, which returns the name, the label and the link fields. host-tmux SHALL describe "tmux" with `window` and `pane`. host-orca SHALL describe "Orca" with `worktree`, `terminal` and `orca_session` ("Orca session").

#### Scenario: Orca description
- **WHEN** awd asks host-orca for its description
- **THEN** it gets the label "Orca" and the link fields `worktree`, `terminal` and `orca_session`

### Requirement: Agents and hosts in device health
The health of each computer SHALL have `agents` (the description of each registered agent plugin whose `detect()` finds the agent) and `hosts` (the description of each session host that the device can use now). `hosts` SHALL have Orca when Orca is available and AW covers the Claude Code version of the device. `use_orca` SHALL NOT change `hosts`. The desktop and the phone SHALL build the field Agent and the agent options only from the health of the selected device. Runs in SHALL always show tmux and Orca, and the apps SHALL check a selected Orca ("Check of a selected Orca" of desktop-app). With no health of that device, they SHALL use the health of the first device of the project that has health.

#### Scenario: Device with Orca
- **WHEN** macbook-pro has Claude Code, tmux and Orca, and its bindings have `use_orca: false`
- **THEN** its health has `agents` [claude] and `hosts` [tmux, orca]

#### Scenario: Device with no Orca
- **WHEN** ubuntu-01 has no Orca
- **THEN** its health has `hosts` [tmux], and New task shows tmux and Orca in Runs in for ubuntu-01

