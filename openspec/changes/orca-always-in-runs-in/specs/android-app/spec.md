## MODIFIED Requirements

### Requirement: Agent session on the phone
The phone SHALL have the same section "Agent session" as the desktop in New task, in Start session and in the task page:
- the radio choice in New task, Agent, Device, Work in and the agent options from the health of the selected device;
- Runs in with tmux and Orca for each device. When the person selects Orca, or another device while Orca is selected, and the health of the device has no Orca, the phone SHALL select tmux and show "Orca is not available on <device>.";
- the last choices of the project from `lastSessionChoices` of `android/control`;
- on the task page, the group "Agent session" and the Activity cards "No agent session" and "Session stopped on <device>: <cause>" with "Start session…", "Resume session", "Start new session…" and "Stop".

The phone runs no agent, so Device SHALL list computers only. The Inbox header SHALL show each Inbox session that stopped by itself ("Phone Inbox" of inbox-cards).

#### Scenario: Start a session from the phone
- **WHEN** AW-3 has no session and the person taps "Start session…", then "Start session" with macbook-pro
- **THEN** the phone log has a person `task.assigned` with `claude@macbook-pro`, and macbook-pro starts the session

#### Scenario: Orca not available on the phone
- **WHEN** the health of ubuntu-01 has only tmux and the person taps Orca in Runs in
- **THEN** tmux is selected, and the form shows "Orca is not available on ubuntu-01."

#### Scenario: Last choices on the phone
- **WHEN** the newest person task of billing-api used Orca and Accept edits
- **THEN** the phone New task selects Runs in Orca and Accept edits
