## MODIFIED Requirements

### Requirement: Agents and hosts in device health
The health of each computer SHALL have `agents` (the description of each registered agent plugin whose `detect()` finds the agent) and `hosts` (the description of each session host that the device can use now). `hosts` SHALL have Orca when Orca is available and AW covers the Claude Code version of the device. `use_orca` SHALL NOT change `hosts`. The desktop and the phone SHALL build the field Agent and the agent options only from the health of the selected device. Runs in SHALL always show tmux and Orca, and the apps SHALL check a selected Orca ("Check of a selected Orca" of desktop-app). With no health of that device, they SHALL use the health of the first device of the project that has health.

#### Scenario: Device with Orca
- **WHEN** macbook-pro has Claude Code, tmux and Orca, and its bindings have `use_orca: false`
- **THEN** its health has `agents` [claude] and `hosts` [tmux, orca]

#### Scenario: Device with no Orca
- **WHEN** ubuntu-01 has no Orca
- **THEN** its health has `hosts` [tmux], and New task shows tmux and Orca in Runs in for ubuntu-01
