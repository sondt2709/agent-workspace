## Context

The job `version` runs `semantic-release --dry-run` only on a push to `main`. A wrong package version in `SEMANTIC_RELEASE_PKGS` thus fails only after the merge. The `@semantic-release/github` plugin needs a GitHub remote, so a dry-run on a local copy must leave it out.

## Goals / Non-Goals

**Goals:**
- A release on `main` computes the version and writes the notes again.
- A pull request that changes the release config runs the same semantic-release packages through `generateNotes`.

**Non-Goals:**
- No check of the `@semantic-release/github` plugin on a pull request. The push to `main` still checks it.
- No change to the publish job.

## Decisions

- Pin preset `9.3.1`, the last major that `conventional-changelog-writer@8` renders. `docs/tech-stack.md` already names 9.3.1. Alternative: release-notes-generator 15, which is only a beta now.
- `scripts/release-dry-run.sh`:
  1. Clone the checkout into a temporary bare repository, with `HEAD` as `main` and all tags.
  2. Add an empty `feat:` commit to the copy. Thus each run has a release type and runs `generateNotes`.
  3. Write a config from `.releaserc.json` without `@semantic-release/github`.
  4. Run `npx $SEMANTIC_RELEASE_PKGS semantic-release --dry-run --no-ci` against the copy, without the CI variables (`CI`, `GITHUB_*`, `RUNNER_*`). env-ci reads them also with `--no-ci`: in a pull request semantic-release sees `refs/pull/<n>/merge` and skips the notes.
  5. Fail when the output has no `Release note for version`.
- The script reads `SEMANTIC_RELEASE_PKGS` from the environment. The variable of `ci.yaml` stays the one source of the versions.
- The job `version` runs the script on a pull request when `changes.outputs.release` is `true`. This filter already contains `ci.yaml` and `.releaserc.json`.

## Risks / Trade-offs

- [The check downloads the packages with npx on each such pull request] → About 20 s, and only for packaging path changes.
- [The local copy does not test the GitHub plugin] → The push to `main` still runs the full dry-run before each build.
