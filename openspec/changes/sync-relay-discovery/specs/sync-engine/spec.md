## MODIFIED Requirements

### Requirement: Config before the first start
When `<AW_HOME>/sync/config.xml` does not exist, awd SHALL run `syncthing generate` and then write `config.xml` from its template before the first `syncthing serve`. An existing `config.xml` SHALL count as the AW config only when its REST address is `<AW_HOME>/run/sync.sock`, it has an API key, and NAT traversal, usage reports, crash reports and automatic upgrades are off; else awd SHALL write the template again before the engine starts, with the device id of the existing certificate. The template SHALL set the AW device slug as the device name, the REST API on the Unix socket `<AW_HOME>/run/sync.sock` with mode 0600 and a new random API key, a TCP listen address (`AW_SYNC_LISTEN`, default `tcp://0.0.0.0:22300`), global discovery, local discovery, relays and NAT traversal off, usage reports refused (`urAccepted -1`), crash reports off, automatic upgrades off and a reconnect interval of 60 s. After the first start, awd SHALL change the engine only through the REST API. awd SHALL take the device id of this device from the engine certificate (`syncthing device-id`) and from `/rest/system/status`, never from the `config.xml` text, because the engine lists the folder devices and the peers there too.

#### Scenario: Stop between generate and the AW config
- **WHEN** awd stopped after `syncthing generate` and before it wrote the AW `config.xml`, and awd starts again
- **THEN** awd writes the AW template before the first `serve`, the device id stays the same, and the engine log has no line about global discovery, relays, NAT, UPnP or STUN

#### Scenario: Restart with shared folders
- **WHEN** awd starts again on an engine home whose folders are shared with a peer whose device id sorts first
- **THEN** awd reports the device id of this device, and the engine device names stay the same

#### Scenario: No third-party traffic at the first start
- **WHEN** awd starts the engine for the first time with Relay and Discovery `none` in each workspace
- **THEN** the engine log has no line about global discovery, relays, NAT, UPnP or STUN, and the engine listens only on the configured TCP port and the Unix socket

#### Scenario: Choices at the start
- **WHEN** awd starts the engine with Relay `syncthing` and Discovery `syncthing` in one workspace
- **THEN** awd sets through REST: local and global discovery on, the global servers `default`, relays on, the listen addresses `tcp://0.0.0.0:22300` and `dynamic+https://relays.syncthing.net/endpoint`, and NAT traversal off

### Requirement: Peers
The transport SHALL add a peer from its slug, sync device id, role and addresses, and remove it by its slug. A device id with a wrong form or wrong check characters SHALL be bad input. A peer added during a pause SHALL be paused. The transport SHALL share each folder with each peer (full mesh, introducer and auto-accept off), `secure` only with computers, and set the reconnect interval to 5 s until each new peer is connected or 10 min passed, then to 60 s. awd SHALL give the peers with `setPeers()` from the signed device records, with the addresses of the record, `dynamic` and the allowed relay routes (the sync-network spec), and SHALL not keep a peers file (`persistPeers: false`). With `persistPeers` on (the plugin default for its own tests), the transport SHALL write a new peer to `<AW_HOME>/sync-peers.json` (mode 0600) only after the engine has the device and the folders. For pairing, the transport SHALL list the pending devices and folders of the engine, add a device with no workspace folder (its pairing addresses and `dynamic`), add and remove the folder `aw-pair-<nonce>`, and remove a pairing device.

#### Scenario: Pair by REST only
- **WHEN** each of 2 devices adds the other with `aw sync peer add <device-id> <address>` and `AW_SYNC_TEST_PEERS=on`
- **THEN** the devices connect, and a task created on one device appears on the other

#### Scenario: Set peers
- **WHEN** awd calls `setPeers` with 1 peer and later with an empty list
- **THEN** the engine has the device with the 3 folders, then no device, and no peers file exists

#### Scenario: Pending device and pairing folder
- **WHEN** an engine that does not know a device gets a connection from it, and the device shares `aw-pair-<nonce>`
- **THEN** the pending list has the device, then after the add the pending folders have `aw-pair-<nonce>`, and after the folder add a file of the device arrives

#### Scenario: Pairing device with addresses
- **WHEN** awd adds a pairing device with the address `tcp://192.0.2.10:22300`
- **THEN** the engine device has the addresses `tcp://192.0.2.10:22300` and `dynamic`

## ADDED Requirements

### Requirement: Network options at run time
The transport SHALL apply the network options of the sync-network choices to a running engine: `setNetwork(options)` SHALL send `PATCH /rest/config/options` with `localAnnounceEnabled` true, `globalAnnounceEnabled`, `globalAnnounceServers`, `relaysEnabled`, `announceLANAddresses`, `natEnabled` false and `listenAddresses`, only for the values that differ. The listen addresses SHALL be `AW_SYNC_LISTEN`, plus `dynamic+https://relays.syncthing.net/endpoint` when a workspace has Relay `syncthing`, plus the own relay address with `&token=<token>` for each workspace with Relay `own`. The global servers SHALL be `default` for Discovery `syncthing`, plus each own address. With `AW_SYNC_COMMUNITY=off`, the options SHALL have no Syncthing pool and no `default` server. The transport SHALL then read `GET /rest/config/restart-required`. With no running engine, a failed PATCH or an engine that asks for a restart, the options SHALL apply at the next engine start (`applied: next_start`), and the call SHALL NOT fail. No log line SHALL have the token.

#### Scenario: Own relay on a running engine
- **WHEN** awd sets Relay `own` with `relay://203.0.113.10:22067/?id=<relay id>` and a token on a running engine
- **THEN** the engine listen addresses are `tcp://0.0.0.0:22300` and `relay://203.0.113.10:22067/?id=<relay id>&token=<token>`, relays are on, global discovery stays off, and no log line has the token

#### Scenario: Override of one device
- **WHEN** awd runs with `AW_SYNC_COMMUNITY=off` and a workspace has Relay `syncthing` and Discovery `syncthing`
- **THEN** the engine has no pool listen address, global discovery off and relays off

## REMOVED Requirements

### Requirement: Community switch at run time
**Reason**: The Relay and Discovery choices (sync-network) replace the switch D18.
**Migration**: Use `setNetwork()` and the requirement "Network options at run time".
