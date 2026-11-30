## MODIFIED Requirements

### Requirement: Desktop packaging config
`desktop/electron-builder.yaml` SHALL set `NSUserNotificationAlertStyle` to `alert` in `Info.plist`, ship `THIRD_PARTY_NOTICES` as an extra resource, use the hardened runtime, and run an `afterSign` notarize hook. The hook SHALL do nothing when the platform is not macOS or when `APPLE_API_KEY`, `APPLE_API_KEY_ID` or `APPLE_API_ISSUER` is missing. The config SHALL have the Linux targets AppImage and deb, and the file name `agent-workspace-${version}-${arch}.${ext}`. `pnpm --filter @aw/desktop package` SHALL build the Mac app with electron-builder. `package:mac` and `package:linux` SHALL build the app of one platform, with the version from `AW_VERSION` when it is set.

#### Scenario: No certificate
- **WHEN** the notarize hook runs on macOS with no `APPLE_API_KEY`
- **THEN** it returns without a call to the notarize service

#### Scenario: Linux package with a version
- **WHEN** `AW_VERSION=0.1.0 pnpm --filter @aw/desktop package:linux` runs on Linux x64
- **THEN** `desktop/dist/` has the AppImage and the deb of version `0.1.0`, and `desktop/package.json` still has the version `0.0.0`

## ADDED Requirements

### Requirement: Android release version and key
`android/app/build.gradle.kts` SHALL set `versionName` from the Gradle property `aw.versionName` and `versionCode` from `aw.versionCode` when they are set, else `0.0.0` and 1. The release build type SHALL sign with the key of `AW_ANDROID_KEYSTORE_PATH`, `AW_ANDROID_KEYSTORE_PASSWORD`, `AW_ANDROID_KEY_ALIAS` and `AW_ANDROID_KEY_PASSWORD` when `AW_ANDROID_KEYSTORE_PATH` is set, else it SHALL stay unsigned.

#### Scenario: Release build with a key
- **WHEN** `./gradlew :app:assembleRelease -Paw.versionName=0.1.0 -Paw.versionCode=1000` runs with the 4 variables of a test key
- **THEN** `apksigner verify --print-certs` shows the certificate of the test key, and `aapt2 dump badging` shows `versionName='0.1.0'` and `versionCode='1000'`
