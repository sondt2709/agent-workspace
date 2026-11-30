## Context

- Each engine listens only on `tcp://0.0.0.0:22300` (`transport.ts` `#onEngineStart`, `EngineSetup.wantedOptions`). With "Use community discovery and relay servers" on, global discovery and relays are on, but no device listens on a relay.
- The phone adds `dynamic` to a peer only when the record has no address (`PhoneIdentity.kt` `RecordPeers.of`). awd adds it always (`devices.ts` `#refreshPeersNow`).
- `tasks/devices/<device>/device.yaml` is signed with the master key. Only the local device has the master key, so a remote device or the phone cannot sign a new record.
- Syncthing v2.1.7 (`cmd/strelaysrv/listener.go`, `lib/relay/client/methods.go`): a relay checks the token only in `JoinRelayRequest`, which a listening device sends. A dialing device sends `ConnectRequest` with the device id of the peer and no token. The dialer needs only `relay://host:port/?id=<relay id>`.
- The decisions of the human of 2026-11-29 (Gate 2) set the scope: two choices for each device and each workspace, with no sync of the choices; the phone only dials; each computer publishes its relay addresses without the token; dialogs with Docker steps on both apps.

## Goals / Non-Goals

**Goals:**
- The phone on mobile data syncs with a computer at home through an own relay or the Syncthing relays, with the Mac off.
- Each server is a choice of the person. With no choice, there is no traffic to a third-party server.
- The relay token never leaves the computer where the person typed it, except to the relay.

**Non-Goals:**
- No sync of the choices between devices.
- No NAT traversal (RMT-07) and no QUIC listener.
- No relay listener on the phone.
- No change to the pairing flow. A pairing still needs a direct path.
- No iroh relay (decision `2026-11-22-relay-transport`, phase 2).

## Decisions

### 1. Choice values and storage

| Choice | Values | Address |
|---|---|---|
| Relay | `none` (default), `syncthing`, `own` | `own` on a computer: `relay://host:port/?id=<relay id>` (the person types it). On the phone, `own` has no address. |
| Discovery | `none` (default), `syncthing`, `own` | `own`: `https://host:port/?id=<server id>` (both apps) |

- On awd, `config.yaml` has `sync.workspaces.<workspace id>.relay {choice, address}` and `.discovery {choice, address}`. The token of an own relay is in the keystore of awd under the name `relay-token-<workspace id>` (Keychain or `~/.aw/keys/`, mode 0600).
- On the phone, the file `<files>/sync-network/<workspace id>.json` has the 2 choices and the discovery address. The phone has no relay token.
- A missing entry means `none`.
- Rejected: a choice in `workspace.yaml` or in an event. The human chose one choice per device (Gate 2).

### 2. Engine options from the choices

The engine serves all workspaces of the device, so awd and the phone build one set of options from the choices of all workspaces.

| Option | Value |
|---|---|
| `localAnnounceEnabled` | true |
| `globalAnnounceEnabled` | true when one workspace has Discovery ≠ `none` |
| `globalAnnounceServers` | `default` for `syncthing`, plus each own address, without duplicates |
| `relaysEnabled` | true when one workspace has Relay ≠ `none` |
| `announceLANAddresses` | the same as `globalAnnounceEnabled` |
| `natEnabled` | false |
| `listenAddresses` (computer) | `AW_SYNC_LISTEN`, plus `dynamic+https://relays.syncthing.net/endpoint` for `syncthing`, plus `<own address>&token=<token>` for each `own` |
| `listenAddresses` (phone) | `tcp://0.0.0.0:22300` only |

- `AW_SYNC_COMMUNITY=off` on one device removes the Syncthing pool and the `default` discovery servers from these options. An own server stays.
- The first-start template stays as it is: TCP only and everything off. The config step after the start sends the options through REST. A change of a choice sends them to a running engine at once. Syncthing applies these options with no restart; when the engine asks for a restart anyway, the value applies at the next start, as today.

### 3. Routes file

`tasks/devices/<device>/routes.yaml`, one file in each workspace:

```yaml
kind: device-routes
schema: 1
slug: ubuntu-01
seq: 7
relays:
  - kind: own          # or syncthing
    address: relay://203.0.113.10:22067/?id=ABCDEFG-...
updated_at: 2026-11-29T20:00:00Z
signature: <Ed25519 of the device key, base64>
```

- Only a computer writes it. It lists the relay addresses where its engine listens now for the Relay choice of this workspace. awd reads them from `GET /rest/system/status` (`connectionServiceStatus`, the `relay://` keys) at the engine start, at the event `ListenAddressesChanged` and every 60 s. It writes the file only when the list changes.
- awd removes each query parameter except `id`, so the token and the pool parameters never go into the file. A test checks that no file of `tasks/` has the token.
- The signature covers the canonical JSON of the fields with the domain `aw-device-routes-v1\n`, as in `signRecord`. A reader accepts the file only with a valid signature of the ed25519 key of the valid, not revoked record of the same slug, and only the highest `seq`. The writer takes `seq` from its own last file plus 1.
- Rejected: a new field in `device.yaml`. The decision of the human asked for "its own signed device record", but the master key signs that record and the nuc does not have it. A file that the device signs with its own key, and that the master-signed record certifies, keeps the intent: each device writes its own addresses, and a reader checks the signature. See Open Questions.

### 4. Peer addresses

Each peer gets its record addresses, then `dynamic`, then the relay addresses of its routes file that the Relay choice of a shared workspace allows: `syncthing` allows routes of kind `syncthing`, `own` allows routes of kind `own`, and `none` allows none. Duplicates go away, and the order stays.

- `dynamic` uses local discovery and, when it is on, global discovery.
- The pairing device gets its pairing addresses plus `dynamic` on both apps.

### 5. API and CLI

- `GET /v1/workspaces/<id>/sync/network` returns `{relay: {choice, address, token_set}, discovery: {choice, address}, env_override, applied}`. It never returns the token.
- `PUT /v1/workspaces/<id>/sync/network` takes `{relay?: {choice, address?, token?}, discovery?: {choice, address?}}`. It is a person route. awd checks the address forms: `relay://host:port/?id=<device id>`, and `https://host:port/?id=<device id>` (the id is optional for discovery). An own relay needs a token: a new one, or the token that the keystore has already.
- `aw sync relay [none|syncthing|own <address>] [-w <workspace>]` reads the token from stdin for `own`, never from an argument. `aw sync discovery [none|syncthing|own <address>] [-w <workspace>]`. With no value, each command shows the choice. A set is a person command.
- Removed: `aw sync community`, `GET/PUT /v1/sync/settings`, `config.yaml` `sync.community` (awd ignores an old value).

### 6. Dialogs

- Devices on both apps: a "Relay" row and a "Discovery" row, each with its choice and a "Change" button. With both choices at `none`, one line: "Only devices on the same network sync."
- The relay dialog: 3 radio choices. "Own relay" on a computer shows Address and Token fields. When it opens, the dialog makes a random token (32 bytes, base64url) and puts it into the Token field and into the `docker run` example. On the phone, "Own relay" shows no field: "The phone uses the own relay of your computers."
- The discovery dialog: 3 radio choices. "Own discovery server" shows an Address field, on both apps.
- Each dialog has a "Run your own server" part with numbered steps: any server with a public address, the `docker run` command (`syncthing/relaysrv:2.1.7` with `-pools=""` and `-token`, port 22067; `syncthing/discosrv:2.1.7`, port 8443), the log line with the id, and the address to type. The examples use `203.0.113.10` and `relay.example.com`. The text says that the relay and the discovery server never see file contents, because the devices encrypt the traffic end to end with TLS and check each other's device id.

### 7. e2e

`e2e/compose.yaml` gets the service `relay` (`syncthing/relaysrv:2.1.7`, pinned by digest, `-pools=""`, a test token) and 2 more networks. A new test puts awd A on network 1 and awd B on network 2, and the relay on both. Each awd has Relay `own`. The test checks that a task syncs and that the engine connection type is `relay-client` or `relay-server`.

## Risks / Trade-offs

- [Default off] After the update, a device that used the community servers syncs only on the same network until the person makes a choice → the release notes and the Devices line say it. Tailscale addresses in the records still work.
- [Pool relay changes] A Syncthing pool relay can go away, and the computer then joins another one → the routes file changes within 60 s, and `dynamic` with Syncthing discovery finds it too.
- [Token on a computer] A revoked computer keeps the token → the person changes the token on the relay and on each computer. The decision file says so.
- [Different choices] Two workspaces with different choices share one engine → the options are the union. A peer gets only the routes that its shared workspaces allow.
- [Token in the engine files] The engine logs each listen address, with the token of an own relay ("Relay listener starting"). So awd writes `logs/sync-engine.log` itself from the engine output: it replaces each `token=` value with `[redacted]` and rotates the file at 10 MB with 3 old files (`engine-log.ts`). The engine config `sync/config.xml` keeps the token, as it keeps the API key: mode 0600 in the state folder, never synced.
- [Token in the announcements] The relay listen address has the token, but the engine announces the relay address with no token: the own discovery server of the test showed `relay://<host>:22067/?id=<relay id>` only (nuc, 2026-11-29). A discovery server never gets the token.
- [Own relay address] The phone dials only routes that a computer publishes. When a computer cannot reach the relay, it publishes no route → `aw doctor` and Devices show the relay state of this device.

## Migration Plan

1. The new awd ignores `sync.community` and starts with `none`.
2. The person makes the choices on each device. The nuc uses `aw sync relay` and `aw sync discovery`.
3. Rollback: an older awd reads `sync.community` again. It ignores `routes.yaml`.

## Open Questions

1. The decision of the human, item 3, says "its own signed device record". This design uses `routes.yaml`, signed with the device key, because only the master key signs `device.yaml`. The question for Gate 3 has a recommendation: accept `routes.yaml`.
