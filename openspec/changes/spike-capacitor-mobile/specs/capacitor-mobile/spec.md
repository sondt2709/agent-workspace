## ADDED Requirements

### Requirement: Capacitor spike app
The folder `mobile/` SHALL hold a Capacitor 8 Android app with the applicationId `com.agentworkspace.android.spike`. It SHALL show the `@aw/app-ui` renderer and SHALL install next to the current AW app.

#### Scenario: Install next to the current app
- **WHEN** a person installs the spike APK on a phone that has the AW app
- **THEN** both apps are installed and each opens

### Requirement: awd in the mobile role on Node 24
The app SHALL run the awd service in the `mobile` role on the pinned nodejs-mobile Node 24 build, with no agent sessions, no MCP server, no OS keyring and no recursive watcher. The bridge calls SHALL go through `@aw/app-ui/calls` and `AwClient`.

#### Scenario: Node and the index
- **WHEN** the app starts
- **THEN** Node reports a `process.version` that starts with `v24.`, a `node:sqlite` query returns rows, and the index task count equals the number of task files

#### Scenario: Answer a gate on the phone
- **WHEN** a person answers an open gate on the phone task page
- **THEN** the task log file gets a new `gate.answered` line and the page shows the gate as resolved

### Requirement: Kotlin plugins for Android jobs
The app SHALL use Capacitor plugins in Kotlin for the sync engine status, the Android Keystore and the foreground service. The plugins SHALL use `android/engine` and `android/identity` as Gradle dependencies where possible, not copies.

#### Scenario: Engine status
- **WHEN** the WebView calls `AwEngine.status()`
- **THEN** the plugin returns the state of `SyncEngineController`

#### Scenario: Background life
- **WHEN** the screen closes and the foreground service runs for 5 min
- **THEN** Node still answers a call

### Requirement: Synthetic seed only
The app SHALL make a synthetic seed workspace at the first start. It SHALL NOT pair or sync with a real awd or a real workspace.

#### Scenario: First start
- **WHEN** the app starts with an empty files folder
- **THEN** the Tasks list shows the seed tasks of the project `demo-api`
