## Why
A merge to `main` makes no installable file today. People must build the Mac app, the Linux app and the Android app by hand on a computer with the full toolchain. The CI must build them and publish them on a GitHub release at each release merge (`docs/engineering-rules.md` 10).

## What Changes
- New release jobs in `.github/workflows/ci.yaml`. They run on a push to `main` after "CI OK" passes:
  1. `version`: `semantic-release --dry-run` computes the next version. No release type: the jobs stop.
  2. `build-mac`: the desktop app for macOS arm64, as DMG and zip.
  3. `build-linux`: the desktop app for Linux x64, as AppImage and deb.
  4. `build-android`: the release APK, signed with the release key from the repository secrets. CI builds `libawsync.so` with the pinned Go and NDK.
  5. `publish`: semantic-release creates the tag `vX.Y.Z` and the GitHub release with each file and `checksums.txt`.
- A pull request that changes the packaging files runs the 3 build jobs in "build only" mode: the files go to the workflow artifacts, with no tag and no release.
- Each build gets the version from the job `version`. No version field in git changes.
- `desktop/electron-builder.yaml` gets a `linux` target. The build takes the version from `AW_VERSION`.
- `android/app/build.gradle.kts` gets a release signing config from environment variables, and the Gradle properties `aw.versionName` and `aw.versionCode` set the version.
- `android/engine/scripts/build-libawsync.sh` builds with `-buildvcs=false`. Before, Go wrote the git commit of the AW repository into `libawsync.so`, so a build in the repository did not match the sha256 pins. The NDK of each host OS also gives another file, so `engine-version.properties` gets one pin per host OS (Linux, macOS).
- `.releaserc.json` configures semantic-release. The seed tag `v0.0.0` marks the start of the release history.
- Not in this change: the Homebrew cask, the npm package publish, the Syncthing binary inside the Mac app, the Developer ID signature and the notarization of the Mac app (the build has an ad-hoc signature), Linux arm64 and Mac x64.

## Capabilities

### New Capabilities
- `release-pipeline`: the CI jobs that compute the version, build the Mac app, the Linux app and the Android APK, and publish them on a GitHub release.

### Modified Capabilities
- `android-sync-engine`: the engine build does not depend on the work folder or the git commit, so the sha256 pins match each build.
- `install-packaging`: the desktop packaging config also builds the Linux app and takes the version from `AW_VERSION`; the Android app build takes the version and the release key from the build environment.

## Impact
- CI: `.github/workflows/ci.yaml` (new jobs; only `version` and `publish` have `contents: write`), `.releaserc.json`.
- Secrets: `AW_ANDROID_KEYSTORE_BASE64`, `AW_ANDROID_KEYSTORE_PASSWORD`, `AW_ANDROID_KEY_ALIAS`, `AW_ANDROID_KEY_PASSWORD`.
- Desktop: `desktop/electron-builder.yaml`, `desktop/package.json`, `desktop/scripts/packaging.test.ts`.
- Android: `android/app/build.gradle.kts`, `android/engine/scripts/build-libawsync.sh`, `android/engine/engine-version.properties`.
- Docs: `README.md` "Status", `docs/engineering-rules.md` 10.
