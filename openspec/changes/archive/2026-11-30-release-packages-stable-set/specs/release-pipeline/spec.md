## MODIFIED Requirements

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
