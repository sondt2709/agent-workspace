# mobile/ — Capacitor phone app (spike)

A spike of the OpenSpec change `spike-capacitor-mobile`. Do not ship it. The findings are in `docs/feasibility-details.md` section 15.

The app shows the renderer of `@aw/app-ui` in a WebView. awd runs in the `mobile` role on Node 24 in the same app, with a synthetic seed workspace. The application id is `com.agentworkspace.android.spike`, so the app installs next to the AW app.

## Layout

- `web/`: the WebView entry. `bridge.ts` gives `window.aw` over the Capacitor-NodeJS channel. `main.tsx` gives the phone `Platform`.
- `node/src/`: the Node host. `host.ts` starts awd and runs the shared call routing (`@aw/app-ui/calls`). `seed.ts` makes the seed workspace.
- `android/`: the Capacitor Android project and the Kotlin plugins (`AwEngine`, `AwKeystore`, `AwService`, `AwQr`, `AwFiles`).
- `scripts/`: the bundles, the pinned Node runtime (`node-runtime.ts`, `node-runtime.json`), the smoke test and `seed-host.ts`.
- `e2e/`: the Playwright scripts for the WebView and the Electron window.

## Checks on a computer

```sh
cd mobile && task check           # format, lint, typecheck, tests, the bundles, the smoke test
node scripts/seed-host.ts /tmp/awui   # awd with the seed workspace, for desktop screenshots
```

## Build the APK

The build needs JDK 21, the Android SDK (platforms 36 and 37), the NDK 30.0.16248370 and CMake 3.22.1.

1. Build the `:shared` and `:engine` AARs in `android/`: `./gradlew :shared:assemble :engine:assemble`.
2. Copy `shared.aar` and `engine.aar` into one folder.
3. Run `pnpm --filter @aw/mobile build`.
4. Run `npx cap sync android` in `mobile/`.
5. Run `node scripts/node-runtime.ts` in `mobile/`. It checks the sha256 of the Node 24 zip.
6. Run `./gradlew assembleDebug -Paw.engineLibsDir=<libawsync.so folder> -Paw.androidAarDir=<AAR folder>` in `mobile/android/`.

AGP 8.13 of Capacitor 8 does not know compile SDK 37. Make `platforms/android-37` as a copy of `android-37.0` with `AndroidVersion.ApiLevel=37` in `source.properties` and no `package.xml`.

## Install the APK on a phone

1. On the phone, open Settings > About phone and tap "Build number" 7 times.
2. Open Settings > System > Developer options and turn on "USB debugging".
3. Connect the phone with USB and accept the computer on the phone.
4. Run `adb install -r aw-capacitor-spike-<sha>-debug.apk`.
5. Open "AW Spike". The app makes the seed workspace at the first start.

Remove it with `adb uninstall com.agentworkspace.android.spike`.
