## ADDED Requirements

### Requirement: Relay and Discovery choices
Each device SHALL keep two choices for each of its workspaces: Relay (`none`, `syncthing`, `own`) and Discovery (`none`, `syncthing`, `own`). A missing choice SHALL be `none`. The choices SHALL NOT sync to other devices. On awd, `config.yaml` SHALL keep them in `sync.workspaces.<workspace id>`; on the phone, `<files>/sync-network/<workspace id>.json` SHALL keep them. Relay `own` on a computer SHALL have an address of the form `relay://<host>:<port>/?id=<device id>` and a token. Discovery `own` SHALL have an address of the form `https://<host>:<port>/` with an optional `?id=<device id>`. Relay `own` on the phone SHALL have no address and no token. awd SHALL refuse an address of another form with 400 `bad_input`.

#### Scenario: No choice
- **WHEN** a device has no choice for a workspace
- **THEN** both choices are `none`, and the engine has global discovery and relays off

#### Scenario: Not synced
- **WHEN** a person sets Relay `own` on `ubuntu-01`
- **THEN** no file of `tasks/` or `knowledge/` has the choice, and the phone still shows its own choice

#### Scenario: Bad relay address
- **WHEN** a person sends Relay `own` with the address `https://203.0.113.10:22067`
- **THEN** awd answers 400 `bad_input` and keeps the old choice

### Requirement: Relay token store
awd SHALL keep the token of an own relay in its keystore under the name `relay-token-<workspace id>`. The token SHALL NOT be in `config.yaml`, in a synced file, in a log line (also `logs/sync-engine.log`, which awd writes from the engine output with each `token=` value replaced by `[redacted]`), in an event or in an API reply. Only the engine config `sync/config.xml` (mode 0600, like its API key) SHALL have it, because the engine needs it to join the relay. `GET` of the choices SHALL return only `token_set`. A set of Relay `own` with no token SHALL keep the stored token, and SHALL fail with 400 `bad_input` when no token is stored. A set of another Relay choice SHALL delete the stored token.

#### Scenario: Token never in a reply
- **WHEN** a person sets Relay `own` with a token and reads the choices
- **THEN** the reply has `token_set: true` and no token, and no file in `tasks/` has the token

#### Scenario: Token not in the engine log
- **WHEN** the engine starts its listener of an own relay and logs "Relay listener starting" with the listen address
- **THEN** `logs/sync-engine.log` has the line with `token=[redacted]`

#### Scenario: Token removed
- **WHEN** a person changes Relay from `own` to `none`
- **THEN** the keystore has no `relay-token-<workspace id>`

### Requirement: Routes file
Each computer SHALL write `tasks/devices/<slug>/routes.yaml` in each workspace: `kind: device-routes`, `schema: 1`, `slug`, `seq`, `relays` (a list of `{kind: syncthing|own, address}`), `updated_at` and `signature`. `relays` SHALL list each `relay://` listen address of its engine that comes from the Relay choice of that workspace, with only the query parameter `id`. The signature SHALL be the Ed25519 signature of the device key over the canonical JSON of the other fields, with the domain `aw-device-routes-v1\n`. The computer SHALL write the file after the engine start, after the engine event `ListenAddressesChanged` and after a check every 60 s, only when the list changes, with `seq` one higher than its last file. A reader SHALL accept a routes file only with a valid signature of the ed25519 key of the valid, not revoked device record of the same slug, and only the highest `seq`. The phone SHALL NOT write a routes file.

#### Scenario: Own relay route
- **WHEN** `ubuntu-01` has Relay `own` with `relay://203.0.113.10:22067/?id=<relay id>` and a token, and its engine joined the relay
- **THEN** its `routes.yaml` lists `{kind: own, address: relay://203.0.113.10:22067/?id=<relay id>}` with no token, and the phone verifies the signature

#### Scenario: Forged file
- **WHEN** a routes file of `ubuntu-01` has a signature of another key
- **THEN** the readers ignore it and keep the last valid file

### Requirement: Relay routes of the peers
Each device SHALL give each peer the addresses of its device record, then `dynamic`, then the routes of its routes file that the Relay choice of a workspace that they share allows: `syncthing` allows routes of kind `syncthing`, `own` allows routes of kind `own`, `none` allows none. The list SHALL have no duplicates.

#### Scenario: Phone dials the own relay
- **WHEN** the phone has Relay `own` and `ubuntu-01` publishes an own route
- **THEN** the phone engine has the device `ubuntu-01` with its record addresses, `dynamic` and the own route

#### Scenario: Relay none
- **WHEN** the phone has Relay `none` and `ubuntu-01` publishes an own route
- **THEN** the engine device `ubuntu-01` has its record addresses and `dynamic` only

### Requirement: Choices API and CLI
`GET /v1/workspaces/<id>/sync/network` SHALL return `relay {choice, address, token_set}`, `discovery {choice, address}`, `env_override` (true when `AW_SYNC_COMMUNITY=off`) and the relay routes that the engine has now. `PUT /v1/workspaces/<id>/sync/network` SHALL set one or both choices, save them, apply them to the running engine and return `applied: now|next_start`. The PUT SHALL be a person route. `aw sync relay [none|syncthing|own <address>] [-w <workspace>]` SHALL read the token of `own` from stdin, never from an argument. `aw sync discovery [none|syncthing|own <address>] [-w <workspace>]` SHALL set Discovery. With no value, each command SHALL show the choice, also in an agent session; a set SHALL be refused in an agent session (exit code 1).

#### Scenario: Set own relay on the nuc
- **WHEN** a person runs `aw sync relay own relay://203.0.113.10:22067/?id=<relay id>` with the token on stdin
- **THEN** awd saves the choice and the token, the engine listens on the relay, and `aw sync relay` shows `own` and the address with no token

#### Scenario: Agent session
- **WHEN** an agent session runs `aw sync discovery syncthing`
- **THEN** the CLI exits with code 1 and changes nothing

### Requirement: Relay and Discovery dialogs
The Devices page of the desktop app and of the phone app SHALL show a "Relay" row and a "Discovery" row with the current choice and a "Change" button. With both choices `none`, the page SHALL show "Only devices on the same network sync." Each button SHALL open a dialog with the 3 choices. On a computer, the relay dialog SHALL show the Address and Token fields for "Own relay", SHALL make a random token (32 bytes, base64url) when it opens, and SHALL put the token into the Token field and into the `docker run` example. On the phone, "Own relay" SHALL show no field. The discovery dialog SHALL show an Address field for "Own discovery server" on both apps. Each dialog SHALL have the numbered steps to run the server with Docker on any server with a public address (`syncthing/relaysrv` with `-pools=""` and `-token`, `syncthing/discosrv`), with the example addresses `203.0.113.10` and `relay.example.com`, and SHALL say that the relay and the discovery server never see file contents.

#### Scenario: Generated token
- **WHEN** a person opens the relay dialog on the desktop and selects "Own relay"
- **THEN** the Token field and the `docker run` example have the same new token

#### Scenario: Phone own relay
- **WHEN** a person selects "Own relay" on the phone and taps Save
- **THEN** the phone saves Relay `own` and asks for no address and no token
