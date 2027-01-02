## Why

2 devices that reach each other only through a relay can stay without sync for up to 10 minutes. After one failed dial through a relay, the sync engine dials that relay again after `relayReconnectIntervalM`. The engine default is 10 minutes, and AW does not set it. A relay that stopped for 20 s gave a gap of 562 s. The same gap makes `e2e/src/relay.docker.test.ts` fail at random.

## What Changes

- awd and the phone set `relayReconnectIntervalM` to 1. The engine dials through a relay each minute until the device is connected.
- The relay e2e test gets a new step: the relay stops and starts, and a task syncs again.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `sync-engine`: the relay reconnect interval on computers.
- `android-sync-engine`: the relay reconnect interval on the phone.

## Impact

- Code: `plugins/sync-syncthing/src/transport.ts`, `android/engine` (`EngineConfig.kt`, `EngineSetup.kt`).
- Tests: `e2e/src/relay.docker.test.ts`, and the option tests of both engines.
- Docs: `docs/phase-1.md` 6.2, `docs/architecture.md` 4.4.
- Network: a device sends one small request each minute to the relay of each device that is not connected. Before, it was one request each 10 minutes. The Syncthing relays get these requests too, when a person selects them.
- No new dependency, no data migration, no change for a person.
