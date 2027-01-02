## ADDED Requirements

### Requirement: Relay reconnect interval on the phone
The app SHALL set the engine option `relayReconnectIntervalM` to 1 in its config step, while the app is open and while it is closed.

#### Scenario: Existing config on the phone
- **WHEN** the engine starts with `relayReconnectIntervalM` 10
- **THEN** the app sends the value 1
