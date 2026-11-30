## Why

The phone on mobile data does not sync with the computers. Each engine listens only on `tcp://0.0.0.0:22300`, and the phone dials only the LAN addresses of the device records. The switch "Use community discovery and relay servers" (D18) turns on global discovery and relays, but no device listens on a relay. People must be able to sync on any network through a relay and a discovery server that they select: the Syncthing servers or their own servers.

## What Changes

- **BREAKING** Two choices replace the switch D18: **Relay** (None, Syncthing relays, Own relay) and **Discovery** (None, Syncthing discovery, Own discovery server). Each device keeps them for each workspace. They do not sync to the other devices.
- **BREAKING** With no choice, a device syncs only with devices on the same network: global discovery and relays are off. Today they are on by default.
- A computer with a relay listens on it: the Syncthing pool URL (hard-coded) or the own relay address with its token. The phone never listens on a relay. It only dials.
- Each computer writes its relay addresses, with no token, into a new file `tasks/devices/<device>/routes.yaml`, signed with its own device key. The other devices dial each peer through these addresses when their Relay choice allows it.
- Discovery: the Syncthing global discovery servers (hard-coded) or the address of an own discovery server (`https://host:port/?id=…`). The phone can type the own address too.
- The token of an own relay stays in the keystore of the computer. It never goes into a synced file, a log or a reply.
- **BREAKING** `aw sync community`, `GET/PUT /v1/sync/settings` and `config.yaml` `sync.community` go away. New: `aw sync relay` and `aw sync discovery` (show or set, for each workspace) and `GET/PUT /v1/workspaces/<id>/sync/network`. `AW_SYNC_COMMUNITY=off` stays as the override of one device: no Syncthing server on that device.
- Desktop and phone Devices pages: a "Relay" row and a "Discovery" row, each with a dialog. The dialog has the 3 choices and the steps to run the server with Docker (`syncthing/relaysrv`, `syncthing/discosrv`) on any server with a public address. The relay dialog on a computer generates a random token and puts it into the example and the Token field. With "None", the page says that only devices on the same network sync.
- Each peer gets its record addresses, `dynamic` and the allowed relay addresses of its routes file. The phone now adds `dynamic` also when the record has addresses.
- The e2e suite gets a relay container. Two awd containers on 2 Docker networks with no route between them sync only through it.

## Capabilities

### New Capabilities
- `sync-network`: the Relay and Discovery choices of a device for a workspace, the routes file, the token store, the CLI, the API and the dialogs of both apps.

### Modified Capabilities
- `sync-engine`: the engine options and listen addresses come from the choices, not from the community switch. Each peer gets the routes of its routes file.
- `android-sync-engine`: the phone options come from the choices. Each peer gets `dynamic` and the allowed relay routes.
- `workspace-setup`: the requirement "Community switch setting" goes away. The desktop Settings page loses the community switch.
- `desktop-devices`: the Devices page shows the Relay and Discovery rows.

## Impact

- `shared/schema` (routes file, choice values), `shared/identity` (sign and verify a routes file), `shared/client`, `contracts/` (generated schemas, Kotlin classes, test vectors, OpenAPI).
- `plugins/sync-syncthing/src/transport.ts`; `daemon` (settings, state, sync service, routes writer, API, CLI, doctor); `desktop` (Devices, dialogs, Settings).
- `android/identity`, `android/engine` (`EngineSetup`), `android/control` (`RecordPeers`, choice store), `android/app` (Devices, dialogs).
- `e2e` (relay container, 2 networks). `docs/phase-1.md` 6.2, `docs/architecture.md`, a new decision file that amends `2026-11-22-device-sync.md` item 6 and D18.
- Release: a major version (`feat(sync)!`). Older apps ignore the new routes file.
