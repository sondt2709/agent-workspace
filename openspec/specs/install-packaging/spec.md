# install-packaging Specification

## Purpose
The install and release packaging: `aw engine install`, the npm package folder of awd and `aw`, the desktop packaging config and the third-party notices.
## Requirements
### Requirement: Engine install command
`aw engine install` SHALL fetch the pinned engine archive of this platform, check its sha256 against the pins, and write the binary to `<AW_HOME>/engine/syncthing` (mode 0755). `--archive <file>` SHALL use a local archive with the same check. A binary of the same pin SHALL stay. The command SHALL refuse when `AW_SYNC_ENGINE` is set or when AW ships no engine for the platform.

#### Scenario: Wrong archive
- **WHEN** `aw engine install --archive <file>` gets an archive with another sha256
- **THEN** the command exits with 1, the error names both sha256 values, and no binary is written

### Requirement: Third-party notices
The repository SHALL have `THIRD_PARTY_NOTICES` with the Syncthing section: the tag of the engine pins, the MPL-2.0 text, and the links to the source tag and its AUTHORS file. The npm package folder SHALL ship it. The desktop app SHALL ship it with the list of the JavaScript packages of its bundle and their license texts, made at package time. The Android app SHALL ship an equal copy as the raw resource `third_party_notices` and SHALL open it from the Devices screen. A check SHALL fail when the copy differs or when the tag differs from the engine pins of the computers or of Android.

#### Scenario: Old tag
- **WHEN** the engine pins name `v2.1.8` and `THIRD_PARTY_NOTICES` names `v2.1.7`
- **THEN** the notices check fails and names both tags

### Requirement: npm package build
`pnpm --filter @aw/daemon build` SHALL write a package folder `daemon/dist/npm/` with JS only: awd, `aw`, `aw-hook`, `aw-statusline`, `aw-launch` and each workspace package that they import, in the folder layout of the repository, with each `@aw/*` import rewritten to a relative path, a `package.json` with the `aw` and `awd` bins and the exact third-party runtime dependencies, `contracts/schemas`, the engine pins, the plugin files of `agent-claude`, `LICENSE` and `THIRD_PARTY_NOTICES`. No test file and no `.ts` file SHALL be in the folder. `task check` SHALL build it and run `aw --version` from it.

#### Scenario: Version from the build
- **WHEN** the build ran and `node daemon/dist/npm/daemon/src/bin/aw.js --version` runs with the linked dependencies
- **THEN** it prints the version of `daemon/package.json`

### Requirement: Desktop packaging config
`desktop/electron-builder.yaml` SHALL set `NSUserNotificationAlertStyle` to `alert` in `Info.plist`, ship `THIRD_PARTY_NOTICES` as an extra resource, use the hardened runtime, and run an `afterSign` notarize hook. The hook SHALL do nothing when the platform is not macOS or when `APPLE_API_KEY`, `APPLE_API_KEY_ID` or `APPLE_API_ISSUER` is missing. The config SHALL have the Linux targets AppImage and deb, and the file name `agent-workspace-${version}-${arch}.${ext}`. `pnpm --filter @aw/desktop package` SHALL build the Mac app with electron-builder. `package:mac` and `package:linux` SHALL build the app of one platform, with the version from `AW_VERSION` when it is set.

#### Scenario: No certificate
- **WHEN** the notarize hook runs on macOS with no `APPLE_API_KEY`
- **THEN** it returns without a call to the notarize service

#### Scenario: Linux package with a version
- **WHEN** `AW_VERSION=0.1.0 pnpm --filter @aw/desktop package:linux` runs on Linux x64
- **THEN** `desktop/dist/` has the AppImage and the deb of version `0.1.0`, and `desktop/package.json` still has the version `0.0.0`

### Requirement: Android release version and key
`android/app/build.gradle.kts` SHALL set `versionName` from the Gradle property `aw.versionName` and `versionCode` from `aw.versionCode` when they are set, else `0.0.0` and 1. The release build type SHALL sign with the key of `AW_ANDROID_KEYSTORE_PATH`, `AW_ANDROID_KEYSTORE_PASSWORD`, `AW_ANDROID_KEY_ALIAS` and `AW_ANDROID_KEY_PASSWORD` when `AW_ANDROID_KEYSTORE_PATH` is set, else it SHALL stay unsigned.

#### Scenario: Release build with a key
- **WHEN** `./gradlew :app:assembleRelease -Paw.versionName=0.1.0 -Paw.versionCode=1000` runs with the 4 variables of a test key
- **THEN** `apksigner verify --print-certs` shows the certificate of the test key, and `aapt2 dump badging` shows `versionName='0.1.0'` and `versionCode='1000'`

