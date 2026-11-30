#!/usr/bin/env bash
# Run the semantic-release dry-run, with the release notes, on a local copy of the repository.
#
# Usage:
#   SEMANTIC_RELEASE_PKGS="-p semantic-release@<v> ..." scripts/release-dry-run.sh
# CI sets SEMANTIC_RELEASE_PKGS in .github/workflows/ci.yaml. That variable is the one source of
# the package versions (docs/engineering-rules.md 10.2).
#
# Steps:
#   1. Clone HEAD and the tags into a temporary bare repository, as the branch main.
#   2. Add an empty "feat:" commit to the copy, so that each run has a release type and writes notes.
#   3. Write a config from .releaserc.json without @semantic-release/github: it needs a GitHub remote.
#      The push to main still runs the full dry-run with that plugin.
#   4. Run semantic-release --dry-run against the copy.
#
# Exit code 1 when semantic-release fails or writes no release notes.
set -euo pipefail

: "${SEMANTIC_RELEASE_PKGS:?set SEMANTIC_RELEASE_PKGS to the -p arguments of .github/workflows/ci.yaml}"

ROOT="$(git rev-parse --show-toplevel)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

git init -q --bare --initial-branch=main "$TMP/remote.git"
git -C "$ROOT" push -q "$TMP/remote.git" 'HEAD:refs/heads/main' 'refs/tags/*:refs/tags/*'
git clone -q -b main "$TMP/remote.git" "$TMP/work"
git -C "$TMP/work" -c user.name=release-dry-run -c user.email=release-dry-run@example.com \
  commit -q --allow-empty -m "feat: release dry-run check"
git -C "$TMP/work" push -q origin main

node -e '
const fs = require("node:fs");
const config = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
config.plugins = config.plugins.filter((p) => (Array.isArray(p) ? p[0] : p) !== "@semantic-release/github");
fs.writeFileSync(process.argv[2], JSON.stringify(config, null, 2));
' "$ROOT/.releaserc.json" "$TMP/work/.releaserc.json"

cd "$TMP/work"
# semantic-release reads the branch from the CI variables (env-ci), also with --no-ci. In a pull
# request it then sees refs/pull/<n>/merge and skips the notes. Remove these variables, so that it
# reads the branch main of the copy.
ci_vars=()
while IFS='=' read -r name _; do
  case "$name" in
    CI | CI_* | GITHUB_* | RUNNER_* | BUILD_* | TRAVIS* | GITLAB_* | CIRCLE* | BUILDKITE* | JENKINS_*) ci_vars+=(-u "$name") ;;
  esac
done < <(env)
# shellcheck disable=SC2086 # SEMANTIC_RELEASE_PKGS is a list of -p arguments.
out="$(env "${ci_vars[@]}" npx --yes $SEMANTIC_RELEASE_PKGS semantic-release --dry-run --no-ci \
  --repository-url "file://$TMP/remote.git" 2>&1)" || {
  printf '%s\n' "$out"
  echo "release-dry-run: semantic-release failed" >&2
  exit 1
}
printf '%s\n' "$out"
if ! printf '%s\n' "$out" | grep -q 'Release note for version'; then
  echo "release-dry-run: semantic-release wrote no release notes" >&2
  exit 1
fi
echo "release-dry-run: OK"
