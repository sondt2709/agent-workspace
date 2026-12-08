## Why

The Android app is Compose and Kotlin. It looks different from the desktop, it has other tests, and each feature is built two times. About 18,000 lines of Kotlin copy the TypeScript core (`android/shared` 5,928, `android/control` 7,716, `android/engine` 3,104, `android/identity` 1,322). This spike measures if a Capacitor app can use the desktop React UI and the TypeScript logic, so that AW has one implementation. The human approved the spike and its decisions.

## What Changes

- Move the desktop renderer, the bridge contract and the call routing into a new package `shared/app-ui` (`@aw/app-ui`). The desktop app uses the package. The desktop behavior does not change.
- Add a capability interface `Platform` to the renderer. Each platform difference is one field of it: the title row, the terminal, the folder picker, file open, the login item, the phrase file, the back gesture, the safe areas. A screen hides an action that the platform does not have. No code reads the user agent.
- Add a new top-level folder `mobile/`: a Capacitor 8 Android app with the applicationId `com.agentworkspace.android.spike`. It installs next to the current app.
  - The WebView shows the `@aw/app-ui` renderer with a mobile `window.aw` bridge.
  - Node 24 (nodejs-mobile, the fogtape fork, sha256 pinned) runs awd in the `mobile` role through Capacitor-NodeJS. The call routing of `@aw/app-ui` calls it through the existing `AwClient` on a Unix socket in the app files folder.
  - Mobile adapters replace the parts of awd that need a computer: no agent sessions, no tmux, no MCP server, no OS keyring, no recursive watcher, no engine process.
  - Kotlin Capacitor plugins for the jobs that need Android: the sync engine status, the Android Keystore, the foreground service, push, the QR scanner and file open. They use `android/engine` and `android/identity` as Gradle dependencies where they can.
  - A synthetic seed workspace at the first start. The spike never syncs with a real awd or a real workspace.
- Small awd changes, each behind an existing interface: a keystore adapter that the caller can give, and an option to not start the sync engine and the MCP server.
- Record the findings in `docs/feasibility-details.md`: what works, what does not work, the metrics, the reused share, the risks and a recommendation.
- The branch is `spike/capacitor-mobile`. The PR is a draft with "Do not merge". Leave `android/` as it is.

## Capabilities

### New Capabilities
- `shared-app-ui`: the shared renderer package, its bridge contract, its call routing and the `Platform` capability interface that the desktop and the phone use.
- `capacitor-mobile`: the Capacitor spike app: the mobile bridge, awd in the `mobile` role on Node 24, the Kotlin plugins, the seed workspace and the debug APK.

### Modified Capabilities
None. The desktop keeps its requirements. The spike adds no requirement to the current Android app.

## Impact

- `desktop/`: the renderer and `src/shared/` move to `shared/app-ui`; `src/main/calls.ts` and its helpers move to `@aw/app-ui/calls`. Electron main, preload and packaging stay.
- `shared/identity`: the keystore gets an injectable backend, so a caller can replace `@napi-rs/keyring`.
- `daemon/`: options to not start the sync engine and the MCP server in the `mobile` role; an export of the server start for an embedded host.
- New: `shared/app-ui/`, `mobile/` (web, Node project, Android project with Kotlin plugins).
- Dependencies: Capacitor 8, Capacitor-NodeJS 1.0.0-beta.10 or later, the nodejs-mobile Node 24 prebuilt (pinned by sha256).
- Release: none. The PR stays a draft and is not merged.
