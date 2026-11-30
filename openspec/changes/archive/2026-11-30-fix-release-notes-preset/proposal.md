## Why

The push of #19 to `main` failed in the job `version` (run 46444153377). The builds and the publish were skipped. `SEMANTIC_RELEASE_PKGS` pins `conventional-changelog-conventionalcommits@10.4.1`. Preset 10 needs `conventional-changelog-writer@9`, but `@semantic-release/release-notes-generator@14.1.1` loads writer 8. The step `generateNotes` fails with `Missing helper`. Pull requests did not find the error, because the semantic-release dry-run runs only on a push to `main`.

## What Changes

- Pin `conventional-changelog-conventionalcommits@9.3.1` in `SEMANTIC_RELEASE_PKGS`.
- Add `scripts/release-dry-run.sh`. It runs the full semantic-release dry-run, with release notes, on a local copy of the repository.
- The job `version` runs the script on a pull request that changes a packaging path. Such paths include `.github/workflows/ci.yaml` and `.releaserc.json`.
- Update the release versions in `docs/tech-stack.md` to the versions in `ci.yaml`.

## Capabilities

### New Capabilities

### Modified Capabilities
- `release-pipeline`: the requirement "Release version" adds the release dry-run check on a pull request.

## Impact

- `.github/workflows/ci.yaml` (jobs `version`), `scripts/release-dry-run.sh`, `docs/tech-stack.md`.
- After the merge, the push to `main` makes the first release `v0.1.0`, from the `feat` commit of #18.
