## Context
`ci.yaml` has checks only, and its comment reserves the release job for this change. `docs/engineering-rules.md` 10 gives the release rules: semantic-release reads the commit subjects on `main`, the release runs only after "CI OK" passes, the concurrency group never cancels on `main`, and each artifact is built once with the computed version (`AW_VERSION`, no change to `package.json`).
The repository has no tag, no release and no secret. There is no Apple Developer ID yet. The Android release build has no signing config.

## Goals / Non-Goals
**Goals:**
- A release merge on `main` publishes a GitHub release with the Mac app (arm64 DMG and zip), the Linux app (x64 AppImage and deb), the signed Android APK and `checksums.txt`.
- A pull request that changes the packaging files builds the same files in "build only" mode, so a reviewer can install them before the merge.
- Each build gets the version from one job. No version field in git changes.

**Non-Goals:**
- The Homebrew cask, the npm publish, the Ed25519 signature of `checksums.txt`, the Android App Bundle and the Play upload.
- The Syncthing binary inside the Mac app.
- Linux arm64, Mac x64 or universal builds.
- Work of the desktop app on Linux beyond the package. "Open the terminal" uses `osascript` and stays macOS only.

## Decisions

### 1. The release jobs live in `ci.yaml`
```
changes ─▶ version ─┬─▶ build-mac ─────┐
                    ├─▶ build-linux ───┼─▶ CI OK ─▶ publish (push to main only)
                    └─▶ build-android ─┘     ▲
rules, node, audit, secrets, android ────────┘
```
- The build jobs run in parallel with the checks. "CI OK" needs them, so a failed build on a pull request blocks the merge. `publish` needs "CI OK", so it runs only after all checks pass (rule 10.3).
- A separate workflow with `workflow_run` was the other option. It runs on the default branch only, so a pull request cannot test it. One file keeps one graph.
- `concurrency` already never cancels a push to `main`.

### 2. The job `version` decides the mode
| Event | Condition | `version` | `build` | `publish` |
|---|---|---|---|---|
| push to `main` | semantic-release finds a release type | `X.Y.Z` | true | true |
| push to `main` | no release type | empty | false | false |
| pull request | packaging paths changed | `0.0.0-pr.<number>.<run>` | true | false |
| pull request | other paths | empty | false | false |
| `workflow_dispatch` | | `0.0.0-dev.<run>` | true | false |

- The packaging paths: `.github/workflows/ci.yaml`, `.releaserc.json`, `desktop/electron-builder.yaml`, `desktop/scripts/`, `desktop/package.json`, `android/app/build.gradle.kts`, `android/engine/`, `scripts/release.ts`.
- semantic-release `--dry-run` checks the push permission of the token. So `version` and `publish` have `contents: write`. The build jobs have `contents: read`.
- The semantic-release package versions are in one variable `SEMANTIC_RELEASE_PKGS` of `ci.yaml` (rule 10.2), run with `npx -p`. No `package.json` entry: the release tools are not part of the workspace.

### 3. One version, many formats (`scripts/release.ts`)
- `androidVersionCode("1.2.3")` returns `major * 1_000_000 + minor * 1_000 + patch`, at least 1. It refuses a minor or patch of 1,000 or more and a version that is not semver. A prerelease gets the code of its base version (at least 1).
- The CLI `node scripts/release.ts android-version-code <version>` prints the code. The job passes it to Gradle with `-Paw.versionName` and `-Paw.versionCode`.
- The logic is in TypeScript with Vitest tests, not in Gradle script or shell, so a test can fail.

### 4. Desktop builds
- `electron-builder --mac --arm64` on `macos-latest`; `electron-builder --linux AppImage deb --x64` on `ubuntu-latest`. Both get `-c.extraMetadata.version=$AW_VERSION`.
- `artifactName: agent-workspace-${version}-${arch}.${ext}`: no space in the file names of the release.
- With no identity, electron-builder does not sign, and an arm64 app with a changed bundle does not start. So CI passes `-c.mac.identity=-` (ad-hoc signature) and `-c.mac.hardenedRuntime=false` (the hardened runtime refuses the Electron frameworks with an ad-hoc signature). The job checks the app with `codesign --verify --deep --strict` and its version. The Developer ID signature and notarization are a later task.
- New scripts `package:mac` and `package:linux` in `desktop/package.json`. `package` stays as the Mac build of a developer.

### 5. Android build
- `signingConfigs.release` reads `AW_ANDROID_KEYSTORE_PATH`, `AW_ANDROID_KEYSTORE_PASSWORD`, `AW_ANDROID_KEY_ALIAS` and `AW_ANDROID_KEY_PASSWORD` through Gradle `providers.environmentVariable`. With no path, the release build is unsigned (a developer build).
- On a push to `main`, the job fails with the names of the missing secrets. On a pull request with no secrets (a fork), it builds the unsigned APK.
- `libawsync.so`: an `actions/cache` keyed on the hash of `engine-version.properties`. On a miss, `task android:engine-libs` builds it with NDK `30.0.16248370` from `sdkmanager`. On a hit, a step checks the sha256 of each cached file against the pins. The Gradle build gets the folder with `-Paw.engineLibsDir`.
- The job checks the result with `apksigner verify --print-certs` and `aapt2 dump badging` (versionName and versionCode).
- Found during apply (1): a build inside a git work tree did not match the pins. Go wrote `vcs.revision` and `vcs.modified` of the AW repository into the file. The script now sets `-buildvcs=false`.
- Found during apply (2): the NDK clang of each host OS gives another file. A CI build on a macOS runner gave the old pins; Linux builds (local and CI) gave other values. So the pins file has one sha256 per host OS and ABI (`LIBAWSYNC_SHA256_<LINUX|DARWIN>_<ABI>`). The release APK is always built on Linux.

### 6. Publish
- `publish` downloads the build artifacts into `release/`, writes `release/checksums.txt` with `sha256sum`, and runs semantic-release. `.releaserc.json` lists `release/*` as GitHub assets.
- After the release, the job checks that the tag is `v<version>` of the job `version` (rule 10.4). A new commit between the 2 runs makes another version, and the job fails.
- The seed tag `v0.0.0` on `main` makes the first `feat` give `0.1.0`.

## Risks / Trade-offs
- [A lost Android release key stops all updates of the installed apps] → The key is in the repository secrets and in one backup file for the maintainer.
- [An ad-hoc signed Mac app shows a Gatekeeper warning] → People select System Settings > Privacy & Security > Open Anyway. A later task adds the Developer ID signature and the notarization.
- [semantic-release treats a `!` commit on `0.x` as a major] → The first breaking change gives `1.0.0`. This is the documented rule (10.1).
- [The libawsync build takes minutes on a cache miss] → The cache key changes only with the pins.
- [A fork pull request has no secrets] → It builds the unsigned APK; the release always uses the key.

## Migration Plan
1. Set the 4 Android secrets.
2. Push the tag `v0.0.0` on `main`.
3. Merge the pull request. Its title type `ci` makes no release; the next `feat` or `fix` merge publishes the first release.
Rollback: revert the commit of the release jobs. A wrong release: delete the release and its tag on GitHub.
