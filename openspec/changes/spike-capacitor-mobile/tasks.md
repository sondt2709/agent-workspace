## 1. Shared renderer package

- [x] 1.1 Create `shared/app-ui` (package, tsconfig, ESLint, Prettier, Vitest, Taskfile) and `git mv` the renderer and its tests into it
- [x] 1.2 Move the bridge contract (`desktop/src/shared/*`) to `shared/app-ui/src/bridge/`
- [x] 1.3 Move the call routing and its Node helpers (`calls`, `setup-calls`, `files`, `artifacts`, `task-image`, `connection`) to `shared/app-ui/src/host/`
- [x] 1.4 Make the desktop import `@aw/app-ui`; keep a short renderer entry in `desktop/src/renderer`
- [x] 1.5 Pass `cd desktop && task check` and `cd shared/app-ui && task check`

## 2. Platform capability interface

- [x] 2.1 Add `Platform` (context, fields, desktop and phone values) and remove the user agent check
- [x] 2.2 Hide each action that the platform does not have (terminal, folder picker, file open, login item, phrase file)
- [x] 2.3 Add safe areas and the system Back to the phone shell; check 393 dp, 412 dp and 1280 px (360 dp is not checked)
- [x] 2.4 Add tests for the hidden actions; break the code once to see them fail

## 3. awd in the mobile role

- [x] 3.1 Make `@napi-rs/keyring` a lazy import of `OsKeystore`
- [x] 3.2 Use the existing daemon options (`sessions: false`, `watch: false`) and the `startServer` export; no daemon change is necessary, because a missing engine binary only logs an error
- [x] 3.3 Write `mobile/node/main.ts`: start awd, run `dispatchCall`, forward events, seed at first start
- [x] 3.4 Bundle it with rolldown (the Vite bundler); run it on the Mac as a smoke test (`node scripts/smoke.ts`)

## 4. Capacitor app

- [x] 4.1 Create `mobile/` (Vite web entry, mobile bridge, Capacitor config, Android project, applicationId `com.agentworkspace.android.spike`)
- [x] 4.2 Pin the Node 24 prebuilt (sha256) and wire Capacitor-NodeJS
- [x] 4.3 Kotlin plugins: `AwEngine` (with `android/engine`), `AwKeystore`, `AwService` (foreground service), `AwFiles`, `AwQr`; `AwPush` is out of the time box (a finding)
- [x] 4.4 Build the debug APK on the Linux test server, signed with the trial key; check the cert `ce31bd11`

## 5. Evidence

- [x] 5.1 Screenshots of each screen on a 393 dp and a 412 dp AVD, and the desktop at the same width
- [x] 5.2 Node version, `node:sqlite` query, index task count against the task files
- [x] 5.3 Answer a gate on the phone; the new log line; call latency p50 and p95
- [x] 5.4 Kotlin plugin call result (engine status)
- [x] 5.5 Node alive 5 min after the screen closes
- [x] 5.6 One Playwright test in the WebView with the desktop selectors (Playwright `_android` through adb: `connectOverCDP` fails with the WebView)
- [x] 5.7 APK size, cold start, `dumpsys meminfo` against the Compose app
- [x] 5.8 Reused share: lines moved to `shared/` and new lines in `mobile/`

## 6. Findings and delivery

- [x] 6.1 Write the findings section in `docs/feasibility-details.md`
- [ ] 6.2 `task leakcheck`; push the branch; open the draft PR with "Do not merge"
- [x] 6.3 Copy the APK to the Mac with a clear name; write the install steps
- [ ] 6.4 Clean the build caches of the test server and the AVDs; send the status mail
