## 1. Failing tests on main

- [x] 1.1 Vitest `plugins/sync-syncthing/src/network.test.ts`: the options and listen addresses of each choice. Run it on main and keep the failure output.
- [x] 1.2 Vitest: `addPairingDevice` with addresses gives the addresses and `dynamic`. Keep the failure output.
- [x] 1.3 Android JVM: `EngineSetup.wantedOptions` for each choice, and `RecordPeers.of` with record addresses gives the addresses and `dynamic`. Keep the failure output.

## 2. Formats and identity

- [x] 2.1 `shared/schema`: the choice values, the address forms and the routes file `device-routes` (schema 1). Run `pnpm schema:generate`.
- [x] 2.2 `shared/identity`: `signRoutes` and `verifyRoutes` (domain `aw-device-routes-v1\n`), with a test vector in `contracts/test-vectors/identity.json`.
- [x] 2.3 `android/identity`: `verifyRoutes`, with the shared vector.

## 3. Transport and awd

- [x] 3.1 `transport.ts`: `networkOptions()`, `setNetwork()`, the config step, `addPairingDevice` with `dynamic`, and the read of the relay listen addresses (`/rest/system/status`, `ListenAddressesChanged`). Remove `communityOptions` and `setCommunity`.
- [x] 3.2 `daemon`: the choices in `config.yaml` (`sync.workspaces`), the token in the keystore, `settings.ts` (`AW_SYNC_COMMUNITY=off` as the override), and the removal of `sync.community`.
- [x] 3.3 `daemon`: the routes writer for each workspace, and the routes reader with the signature check.
- [x] 3.4 `daemon`: the peer addresses (record, `dynamic`, allowed routes) in `devices.ts`.
- [x] 3.5 `daemon` and `shared/client`: `GET/PUT /v1/workspaces/<id>/sync/network`, `aw sync relay`, `aw sync discovery`. Remove `/v1/sync/settings` and `aw sync community`. Run `pnpm api:generate`.
- [x] 3.6 Tests: the token is never in a reply, a log line or a file of `tasks/`; a forged routes file is ignored; the CLI refuses a set in an agent session.

## 4. Phone engine and control

- [x] 4.1 `android/control`: the choice store `<files>/sync-network/<workspace id>.json`, the routes reader, and `RecordPeers` with `dynamic` and the allowed routes.
- [x] 4.2 `android/engine`: `EngineSetup.wantedOptions` from the choices of all workspaces, `addPairingDevice` with `dynamic`, and the apply of a change to the running engine.

## 5. Desktop UI

- [x] 5.1 The Relay and Discovery rows on Devices, and the line for `none`.
- [x] 5.2 The relay dialog (choices, Address, Token, generated token, Docker steps) and the discovery dialog.
- [x] 5.3 Remove `CommunityCard` from Settings. Component tests for the dialogs.

## 6. Phone UI

- [x] 6.1 The Relay and Discovery rows on Devices, and the dialogs (no token on the phone).
- [x] 6.2 Screenshot tests (`task android:screenshots`), and the checks of CLAUDE.md on an own emulator (button height, scroll).

## 7. e2e and docs

- [x] 7.1 `e2e`: the relay container and 2 networks. A task syncs only through the relay.
- [x] 7.2 `docs/phase-1.md` 6.2, `docs/architecture.md` 4, `docs/prd.md` SYN-06, a decision file that amends `2026-11-22-device-sync.md` item 6 and D18, and the README "Status".

## 7b. CI fixes

- [x] 7b.1 awd writes `logs/sync-engine.log` from the engine output and redacts each `token=` value (`engine-log.ts`); the real-engine test failed before.
- [x] 7b.2 Test tokens with low entropy, so the secret scan does not flag them.

## 8. Verify

- [x] 8.1 `task check` on the last commit.
- [ ] 8.2 The remote test computer runs awd of this branch. Evidence: the listeners and `routes.yaml` for (a) an own relay and an own discovery server on a VPS, and (b) the Syncthing servers.
- [ ] 8.3 A signed APK of this branch for the phone of the human. With the human: the phone on mobile data and the laptop off syncs with the remote computer for (a) and (b). Devices shows the remote computer Online, and "Runs in" offers Orca.
- [ ] 8.4 `opsx:verify`, then `opsx:archive` in the PR.
