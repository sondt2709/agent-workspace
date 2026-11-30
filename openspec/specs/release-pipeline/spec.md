# release-pipeline Specification

## Purpose
The release jobs of `.github/workflows/ci.yaml`: one version per run, the builds of the Mac app, the Linux app and the Android APK, and the GitHub release on `main`.
## Requirements
### Requirement: Release version
The job `version` of `.github/workflows/ci.yaml` SHALL compute one version for all builds of a run. On a push to `main` it SHALL use `semantic-release --dry-run`; with no release type it SHALL skip the builds and the publish. On a pull request that changes a packaging path it SHALL use `0.0.0-pr.<number>.<run>` and SHALL not publish. On a pull request with no packaging path change it SHALL skip the builds. The semantic-release package versions SHALL be in the one variable `SEMANTIC_RELEASE_PKGS`. Each package in it SHALL be a stable release, and each plugin and the preset SHALL be in the version lines that the pinned semantic-release declares. On a pull request that changes a packaging path, the job SHALL run `scripts/release-dry-run.sh`. The script SHALL run the semantic-release dry-run with these packages on a local copy of the repository, and SHALL fail when semantic-release writes no release notes.

#### Scenario: Merge with no release type
- **WHEN** a `docs:` commit is pushed to `main`
- **THEN** `version` gives an empty version, and `build-mac`, `build-linux`, `build-android` and `publish` are skipped

#### Scenario: Pull request that changes the packaging
- **WHEN** a pull request changes `desktop/electron-builder.yaml`
- **THEN** the 3 build jobs run with the version `0.0.0-pr.<number>.<run>`, upload their files as workflow artifacts, and `publish` is skipped

#### Scenario: Pull request with a release package that cannot write notes
- **WHEN** a pull request sets `conventional-changelog-conventionalcommits@10.4.1` in `SEMANTIC_RELEASE_PKGS`
- **THEN** `scripts/release-dry-run.sh` fails in the step `generateNotes`, and the job `version` fails

#### Scenario: Pull request with working release packages
- **WHEN** a pull request changes `.releaserc.json` and the packages can write notes
- **THEN** `scripts/release-dry-run.sh` prints `Release note for version` and exits with 0

#### Scenario: One stable package set
- **WHEN** `SEMANTIC_RELEASE_PKGS` has `semantic-release@25.0.9`
- **THEN** it has `commit-analyzer@13.x`, `release-notes-generator@14.x` and `conventional-changelog-conventionalcommits@9.x`, and no package has a pre-release version

### Requirement: Desktop app builds
`build-mac` SHALL build the desktop app for macOS arm64 as DMG and zip on a macOS runner. `build-linux` SHALL build the desktop app for Linux x64 as AppImage and deb on a Linux runner. Both SHALL pass the version of the job `version` to electron-builder, and the file names SHALL be `agent-workspace-<version>-<arch>.<ext>`.

#### Scenario: Version in the Linux package
- **WHEN** `build-linux` runs with the version `0.1.0`
- **THEN** the files `agent-workspace-0.1.0-x86_64.AppImage` and `agent-workspace-0.1.0-amd64.deb` exist, and `dpkg-deb -f` of the deb prints the version `0.1.0`

### Requirement: Android release build
`build-android` SHALL build `libawsync.so` with the pinned Go and NDK, or take it from the cache after a check of the sha256 of each file against `android/engine/engine-version.properties`. It SHALL build the release APK with `versionName` set to the version and `versionCode` from `scripts/release.ts android-version-code`. On a push to `main` it SHALL sign the APK with the release key of the repository secrets, and SHALL fail with the names of the missing secrets when a secret is missing. The job SHALL check the APK with `apksigner verify` and `aapt2 dump badging`.

#### Scenario: Missing key on main
- **WHEN** `build-android` runs for a push to `main` and `AW_ANDROID_KEY_ALIAS` is empty
- **THEN** the job fails, and the error names `AW_ANDROID_KEY_ALIAS`

#### Scenario: Version code
- **WHEN** `node scripts/release.ts android-version-code 1.2.3` runs
- **THEN** it prints `1002003`

### Requirement: Release publish
The job `publish` SHALL run only on a push to `main`, only after "CI OK" passes and only when `version` gives a version. It SHALL download the build files, write `checksums.txt` with the sha256 of each file, and run semantic-release, which creates the tag `v<version>` and the GitHub release with each file. It SHALL fail when the created tag differs from `v<version>` of the job `version`. Only `version` and `publish` SHALL have the permission `contents: write`.

#### Scenario: Release of a feat merge
- **WHEN** a `feat:` commit is pushed to `main` after the tag `v0.0.0`
- **THEN** the GitHub release `v0.1.0` has the DMG, the zip, the AppImage, the deb, the APK and `checksums.txt`

#### Scenario: Version moved during the run
- **WHEN** semantic-release creates `v0.2.0` but the job `version` computed `0.1.0`
- **THEN** `publish` fails and names both versions
