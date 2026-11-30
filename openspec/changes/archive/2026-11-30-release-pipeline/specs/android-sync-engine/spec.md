## MODIFIED Requirements

### Requirement: Android engine pins and build
The repository SHALL keep one version file `android/engine/engine-version.properties` with the Syncthing tag (the same tag as `plugins/sync-syncthing/engine/engine.json`), the sha256 of the source tarball `syncthing-source-<tag>.tar.gz`, the Go version and the sha256 of each supported Go host archive, the NDK version, and the sha256 of `libawsync.so` for arm64-v8a and x86_64, one per build host OS (Linux and macOS). The script `android/engine/scripts/build-libawsync.sh` SHALL build `libawsync.so` for both ABIs with `go run build.go -goos android -no-upgrade`, `CGO_ENABLED=1`, the NDK clang of the pinned NDK and `EXTRA_LDFLAGS=-checklinkname=0`, and with `-buildvcs=false`, so that the built file does not depend on the work folder or the git commit of the repository. It SHALL refuse a Go archive or a source tarball whose sha256 differs from the pin, and an NDK whose version differs from the pin. When the `libawsync.so` sha256 pin of the host OS is set and the built file differs, the script SHALL fail. The built files SHALL NOT be in git.

#### Scenario: Wrong source tarball
- **WHEN** the downloaded source tarball has a sha256 that differs from the pin
- **THEN** the script fails with the expected and the actual sha256 and builds nothing

#### Scenario: Wrong NDK
- **WHEN** the NDK folder has a `Pkg.Revision` that differs from the pinned NDK version
- **THEN** the script fails and names both versions

#### Scenario: Same tag as the computers
- **WHEN** the JVM tests run
- **THEN** a test fails if the Android tag differs from the tag in `plugins/sync-syncthing/engine/engine.json`

#### Scenario: Build in another folder at another commit
- **WHEN** the script builds both ABIs in a new work folder outside the repository, at a commit after the pins were recorded
- **THEN** each built `libawsync.so` matches the sha256 pin of the host OS
