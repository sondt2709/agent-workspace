## ADDED Requirements

### Requirement: Relay reconnect interval
awd SHALL set the engine option `relayReconnectIntervalM` to 1 after each engine start. While a peer is not connected, the engine then dials it through each relay route again after 1 minute.

#### Scenario: Relay restart
- **WHEN** 2 computers are connected only through a relay, the relay stops for 20 s, and the relay starts again
- **THEN** the computers connect again in less than 4 minutes, and a new task of one computer appears on the other one

#### Scenario: Existing config
- **WHEN** awd starts an engine whose config has `relayReconnectIntervalM` 10
- **THEN** the engine option is 1, with no engine restart
