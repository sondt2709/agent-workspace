## 1. Failing check first

- [x] 1.1 Add `scripts/release-dry-run.sh` (local copy, empty `feat:` commit, config without the GitHub plugin, check for `Release note for version`)
- [x] 1.2 Run the script with the base `SEMANTIC_RELEASE_PKGS` (preset 10.4.1) and keep the failure output

## 2. Fix

- [x] 2.1 Pin `conventional-changelog-conventionalcommits@9.3.1` in `SEMANTIC_RELEASE_PKGS` of `.github/workflows/ci.yaml`
- [x] 2.2 Run the script in the job `version` on a pull request when `changes.outputs.release` is `true`
- [x] 2.3 Update the release versions in `docs/tech-stack.md` and name the script in `docs/engineering-rules.md` 10.2
- [x] 2.4 Run the script with the new packages and keep the passing output

## 3. Checks

- [x] 3.1 Run `actionlint` and `shellcheck` on the changed files, and `task scripts:check`
- [x] 3.2 Run `task leakcheck`
- [ ] 3.3 Open the PR and check that the job `version` runs the script and passes
