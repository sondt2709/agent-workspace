## 1. Version tool

- [x] 1.1 Add `scripts/release.ts` with `androidVersionCode` and the CLI `android-version-code`, and Vitest tests in `scripts/release.test.ts` (normal, prerelease, 0.0.0, too large, not semver)
- [x] 1.2 Break `androidVersionCode` once, see a test fail, restore it

## 2. Desktop packaging

- [x] 2.1 Add the `linux` targets (AppImage, deb) and `artifactName` to `desktop/electron-builder.yaml`
- [x] 2.2 Add `package:mac` and `package:linux` to `desktop/package.json` with the version from `AW_VERSION`
- [x] 2.3 Extend `desktop/scripts/packaging.test.ts` for the Linux targets and the file name
- [x] 2.4 Build the Linux app locally with `AW_VERSION=0.1.0`, check the deb version, start the AppImage and take a screenshot

## 3. Android release build

- [x] 3.1 Add `aw.versionName`, `aw.versionCode` and the release signing config from the environment to `android/app/build.gradle.kts`
- [x] 3.2 Build the release APK locally with a test key, check it with `apksigner` and `aapt2`, install it on my emulator and take a screenshot

## 4. CI release jobs

- [x] 4.1 Add `.releaserc.json` (commit-analyzer, release-notes-generator, github with `release/*` assets)
- [x] 4.2 Add the jobs `version`, `build-mac`, `build-linux`, `build-android` and `publish` to `.github/workflows/ci.yaml`, and add the builds to the needs of "CI OK"
- [x] 4.3 Add a test in `scripts/release.test.ts` that reads `ci.yaml`: `publish` needs "CI OK", only `version` and `publish` have `contents: write`, and "CI OK" needs the 3 builds
- [x] 4.4 Run `semantic-release --dry-run` on a local copy with the seed tag and see the version `0.1.0` for a `feat` commit

## 5. Secrets, tag and docs

- [x] 5.1 Make the Android release keystore, set the 4 repository secrets, and give the keystore file to the maintainer as an AW artifact
- [x] 5.2 Push the seed tag `v0.0.0` on `main`
- [x] 5.3 Update `README.md` "Status" and `docs/engineering-rules.md` 10 with the release jobs and the things that are not built yet

## 6. Verify

- [x] 6.1 Run `task check` (or the checks of `scripts`, `desktop` and `android`)
- [x] 6.2 Push the branch and check the "build only" run of the pull request: download the files, install the CI APK on the emulator, start the CI AppImage
- [x] 6.3 Build libawsync.so once on a macOS runner in a temporary job of the pull request, compare the sha256 with the pins (result: macOS gives other values than Linux)
- [x] 6.4 Pin the sha256 per host OS, see the macOS job and the Linux job match their pins, then remove the temporary job
