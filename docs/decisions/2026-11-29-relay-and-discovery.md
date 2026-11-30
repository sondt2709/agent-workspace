# Decision: the person selects the relay and the discovery server

| Item | Value |
|---|---|
| Date | 2026-11-29 |
| Status | Accepted by the product owner (Gate 2 of openspec sync-relay-discovery) |
| Changes | `2026-11-22-device-sync.md` item 6, PRD D18 and SYN-06 |
| Principles | 1, 5, 9 in `../principles.md` |

## Request
The phone on mobile data did not sync with the computers. Each engine listened only on TCP, so no device had a relay address. The product owner asked for sync on any network, with a relay and a discovery server that the person selects.

## Decision
1. Each device has 2 choices for each workspace. They do not sync. The person sets them on each device; a device with no screen uses `aw sync relay` and `aw sync discovery`.
   - Relay: None (default), Syncthing relays (the pool URL is in the code), Own relay (`relay://host:port/?id=…`, and the token on a computer).
   - Discovery: None (default), Syncthing discovery (the servers are in the code), Own discovery server (`https://host:port/?id=…`).
2. Before a choice, only devices on the same network sync. Global discovery and relays are off.
3. A computer listens on its relay. It writes its relay routes, with no token, into `tasks/devices/<device>/routes.yaml`, signed with its device key. The device record certifies that key. The other devices dial each peer through these routes.
4. The phone only dials. It never listens on a relay and never has a token. Its relay choice has no field. Its own discovery choice takes the address.
5. The token of an own relay stays in the keystore of each computer. It never goes into a synced file, a log line or a reply. awd writes the engine log itself and replaces each `token=` value with `[redacted]`. Only the engine config `sync/config.xml` (mode 0600) has it, because the engine needs it.
6. The switch D18 "Use community discovery and relay servers" goes away. `AW_SYNC_COMMUNITY=off` stays as the override of one device: no Syncthing server.
7. The dialogs on both apps show the Docker steps for `syncthing/relaysrv` and `syncthing/discosrv` on any server with a public address. They say that a relay or a discovery server never sees file contents: the devices encrypt all traffic with TLS and check each other's device id.

## Reasons
- A Syncthing relay checks the token only when a device joins it to listen. A device that dials sends only the device id of the peer (`cmd/strelaysrv/listener.go`, v2.1.7). So the phone needs no token, and a token never has to sync.
- Only the local device has the master key, so a remote device cannot sign a new device record. A file that the device signs with its own key keeps the routes current while the laptop is closed (principle 2).
- Each server is a choice of the person (principle 5). Nothing goes to a third-party server before a choice.

## Consequences
1. After the update, a device that used the community servers syncs only on the same network until the person makes a choice.
2. The engine announces the relay address with no token, so a discovery server never gets the token (checked on an own discovery server on 2026-11-29).
3. When a computer is revoked, the person changes the token on the relay and on each computer.
4. The iroh relay of `2026-11-22-relay-transport.md` stays the phase 2 plan.
