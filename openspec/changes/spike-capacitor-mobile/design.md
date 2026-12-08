## Context

The desktop renderer (`desktop/src/renderer`) imports no Electron code. It talks only to `window.aw` (`AwBridge` of `desktop/src/shared/channels.ts`). Electron main maps each call to `AwClient`, which calls awd on a Unix socket (`desktop/src/main/calls.ts`). The phone has no awd today: the Compose app has its own Kotlin copy of the core.

The `Daemon` of awd already has options for a device with no agents: `sessions: false` (no agent sessions, no tmux), `watch: false` (no `@parcel/watcher`), and `AW_MCP_PORT=off` (no MCP server). A missing engine binary is a logged error, not a stop. So the awd service can run on the phone in the `mobile` role if Node runs there.

The human approved these decisions: Node 24 of the fogtape nodejs-mobile fork through Capacitor-NodeJS, with a Kotlin fallback only if Node 24 fails; the branch `spike/capacitor-mobile` with a draft PR; the scope (Tasks, task page, Inbox, answer a gate, then Home, New task, Devices, Knowledge); one working session.

## Goals / Non-Goals

**Goals:**
- One renderer package for the desktop and the phone, not a copy and not a Vite alias into `desktop/`.
- The awd service code runs unchanged on the phone in the `mobile` role. The phone calls it through the same call routing and `AwClient` as the desktop.
- Each platform difference is one explicit field of a `Platform` interface.
- Measured evidence: Node version, `node:sqlite`, gate answer latency, Kotlin plugin call, background life, APK size, cold start, memory, reused share.
- A debug APK that installs next to the current app.

**Non-Goals:**
- Sync with a real awd or a real workspace (it needs the approval of the human).
- Replace or change `android/`.
- A release, a store build, iOS.
- Real push delivery (needs a push service key). The spike checks the plugin wiring only.

## Decisions

### 1. The package `shared/app-ui` (`@aw/app-ui`)
- `src/` holds the renderer (`git mv` of `desktop/src/renderer/src`), with its tests.
- `src/bridge/` holds the bridge contract (`channels.ts`, `contract.ts`, `setup-*.ts`, `attachments.ts`, `pause-text.ts`, `terminal-types.ts`).
- `src/host/` holds the Node side that each host runs: the call routing (`calls.ts`, `setup-calls.ts`), its file helpers (`files.ts`, `artifacts.ts`, `task-image.ts`), and the awd connection (`connection.ts`). It has no Electron import.
- Exports: `@aw/app-ui` (the `App` root and `Platform`), `@aw/app-ui/contract`, `@aw/app-ui/channels`, `@aw/app-ui/calls`, `@aw/app-ui/connection`.
- `desktop/` keeps Electron main (window, tray, menu, notifications, protocol, prefs, folder picker, terminal launcher, phrase backup), the preload, `index.html`, a 10-line renderer entry and packaging.
- Alternative: keep the renderer in `desktop/` and import it from `mobile/` with an alias. Rejected: AGENTS.md forbids an import across deliverable folders.

### 2. The `Platform` capability interface
`Platform` is a React context with one field per difference: `titleRow` (macOS traffic lights), `shortcutMod` (`meta` or `ctrl`), `terminal` (open a terminal), `folderPicker`, `openFile` (open a file or a folder in another app), `loginItem`, `phraseFile` (save the phrase to a file), `backGesture` (the system Back), `safeArea` (insets as CSS env values). The desktop entry builds it from the preload (`process.platform` of main, not the user agent). The phone entry builds it from Capacitor. A screen reads the field and hides an action that the platform does not have. `platform.ts` loses `isMac()` and the user agent check.

### 3. The phone app `mobile/`
- `mobile/web/`: the Vite entry. It creates the mobile `AwBridge` and the `Platform`, then renders `App` of `@aw/app-ui`.
- `mobile/node/`: the Node project. `main.ts` starts awd (`startServer` of `@aw/daemon` with `sessions: false`, `watch: false`, `AW_MCP_PORT=off`, `AW_KEYSTORE=file`) with `AW_HOME` in the app files folder. Then it creates the `AwClient` set and runs `dispatchCall` of `@aw/app-ui/calls` for each message of the Capacitor-NodeJS channel. It forwards the awd event stream with `AwConnection` of `@aw/app-ui/connection`. esbuild bundles it into one file, because the app has no `node_modules` install step.
- `mobile/android/`: the Capacitor Android project (`npx cap add android`), applicationId `com.agentworkspace.android.spike`, minSdk 29, compile and target SDK 36.
- The bridge message: WebView sends `{ id, method, args }` on `aw:call`; Node replies `{ id, result }` on `aw:result`. Node sends `aw:event`, `aw:connection`, `aw:resync`. `Uint8Array` arguments (an image upload) go as base64.
- The seed: at the first start, Node runs `aw workspace init` and the task create calls of the service with synthetic data (project `demo-api`, 4 tasks, an open gate with a Markdown proposal, an Inbox card).

### 4. Kotlin Capacitor plugins
- `AwEngine`: `status()` with `SyncEngineController` of `android/engine` (Gradle `implementation(project(":engine"))` through an included build of `android/`). If the included build does not work with the Capacitor Gradle version, record it and call the engine module from the plugin with a project dependency path.
- `AwKeystore`: seal and open a value with an Android Keystore key.
- `AwService`: start and stop a foreground service, so the process and Node stay alive when the screen closes.
- `AwPush`, `AwQr`, `AwFiles`: the push token, the QR scanner and file open. In the spike they can be thin, with the fact recorded.

### 5. Mobile adapters of awd
List of each awd change:
1. `shared/identity/src/keystore.ts`: import `@napi-rs/keyring` only in `OsKeystore` (a dynamic import). The `file` keystore needs no native module. A later step: a keystore backed by `AwKeystore`.
2. `daemon`: export `startServer` and `loadSettings` for an embedded host (`@aw/daemon/embed`).
3. `daemon`: the option `sync: false` skips the engine start on a device with no engine binary. On the phone, the engine runs as `libawsync.so` under the Kotlin `SyncEngineService` (later step).
4. Peer check: `systemPeerTools` gives null on Android (no `lsof`, no `ss`): the caller is the person. No change.

### 6. Fallback
If Node 24 does not start, or `node:sqlite` is missing, record the evidence and build a Kotlin `window.aw` with `android/shared` and `android/control`. This path is only for that failure.

## Risks / Trade-offs

- [The Node 24 fork is a prerelease tested only on emulators] → Pin the sha256. Test on 2 AVDs. Record it as the main risk.
- [Node adds about 30 to 60 MB to the APK and memory] → Measure APK size and `dumpsys meminfo` against the Compose app.
- [Android stops a background process] → A foreground service keeps the process. Measure Node 5 min after the screen closes.
- [Unix socket in the app files folder: SELinux] → The app can create a socket in its own files folder. If not, awd listens on `127.0.0.1` with a random port and a token.
- [The disk of the Linux test server is nearly full (13 GB)] → Build in one task folder, clean the caches at the end.
- [A move of 28,000 lines breaks the desktop] → `git mv`, then `cd desktop && task check` and `cd shared/app-ui && task check` before the mobile work.

## Migration Plan

None. The PR is a draft and is not merged. If the human adopts the result, a new change makes the real phone app.

## Open Questions

- Does Capacitor-NodeJS accept the fogtape prebuilt with no patch? The research answers it.
- Does the WebView share the same Gradle project as `android/engine` with no version conflict?
