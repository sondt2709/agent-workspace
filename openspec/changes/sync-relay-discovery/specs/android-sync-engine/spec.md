## MODIFIED Requirements

### Requirement: Phone folders and peers
For each workspace, the app SHALL share the engine folders `aw-<workspace id>-tasks` and `aw-<workspace id>-knowledge` in `<filesDir>/aw/<workspace id>/` with each peer, send and receive, `fsWatcherDelayS 1`, `maxConflicts 10` and no file versioning. The app SHALL NOT create the `secure` folder. The app SHALL set the ignore patterns `*.aw-tmp` in both folders and also `/*/artifacts` in `tasks`. Before `/*/artifacts`, the tasks folder SHALL have one line `!/<task>/<path>` for each artifact that the person requested on the phone, and only for a path that matches `^[0-9a-f-]{36}/artifacts/[a-z0-9-]+/[A-Za-z0-9._-]+$`. A new request SHALL send the new ignore list at once when the engine runs. The app SHALL turn on local discovery, set global discovery, the global servers and relays from the Relay and Discovery choices of its workspaces (the sync-network spec), listen only on `tcp://0.0.0.0:22300` (never on a relay), keep NAT traversal off, and set the reconnect interval to 5 s while the app is open and 20 s else. The app SHALL send a config value only when it differs from the engine config. The peers SHALL come from the signed device records of the workspaces (each record that is not revoked and is not this phone, with its sync device id, its addresses, `dynamic` and the relay routes that the Relay choice allows). A device whose device key or sync device id has a revoked record in any workspace SHALL be no peer, as on awd. A workspace with no valid record SHALL NOT change the peer list. The config step SHALL keep the engine devices of an open pairing.

#### Scenario: Restart with the same config
- **WHEN** the engine starts again and its folders, devices and options equal the wanted values
- **THEN** the app sends no config change

#### Scenario: App opened
- **WHEN** the app comes to the foreground
- **THEN** the app restarts the engine and the reconnect interval is 5 s

#### Scenario: Revoked record
- **WHEN** a computer record of the workspace becomes revoked
- **THEN** the app removes that computer from the peers and from the engine devices

#### Scenario: Revoked in another workspace
- **WHEN** workspace `beta` revokes `mac-mini-lab` and the first workspace has a valid record of `mac-mini-lab` with the same device key and sync device id
- **THEN** the phone has no peer `mac-mini-lab` in any folder

#### Scenario: Pairing device kept
- **WHEN** the config step runs while a pairing device is in the engine and not in the peers
- **THEN** the config step keeps that device

#### Scenario: Requested artifact
- **WHEN** the person requests `artifacts/ubuntu-01/shot.png` of task T
- **THEN** the ignore list of the tasks folder is `*.aw-tmp`, `!/T/artifacts/ubuntu-01/shot.png`, `/*/artifacts`, and the engine gets it at once

#### Scenario: Path with a pattern character
- **WHEN** a request names `artifacts/ubuntu-01/*.png`
- **THEN** the app adds no ignore line for it

#### Scenario: Peer with record addresses
- **WHEN** the record of `ubuntu-01` has the address `tcp://192.0.2.10:22300` and the phone has Relay `none`
- **THEN** the engine device `ubuntu-01` has the addresses `tcp://192.0.2.10:22300` and `dynamic`

#### Scenario: Syncthing choices on the phone
- **WHEN** the phone has Relay `syncthing` and Discovery `syncthing`
- **THEN** the engine options have global discovery on with the servers `default`, relays on, and the listen addresses `tcp://0.0.0.0:22300` only

### Requirement: Engine for a pairing
The controller SHALL start the engine for a pairing when the phone has no workspace, SHALL add a pairing device with no workspace folder (its addresses and `dynamic`), SHALL share a pairing folder `aw-pair-<nonce>` with that device only (send and receive, rescan 10 s, the ignore `*.aw-tmp`), SHALL scan it on request, and SHALL remove the folder and the device at the end (the device stays when it is a peer). It SHALL remove a workspace: its 2 engine folders, its index registration and its folder.

#### Scenario: Pairing with no workspace
- **WHEN** a pairing starts on a phone with no workspace
- **THEN** the engine starts, and the pairing device and folder are in the engine config

#### Scenario: Pairing ends
- **WHEN** the pairing ends and the showing device is not a peer
- **THEN** the pairing folder and the pairing device are not in the engine config
