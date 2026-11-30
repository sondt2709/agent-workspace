## Why

#19 set semantic-release 26.0.1 and preset `conventionalcommits@10.4.1`, with the plugins `commit-analyzer@13.0.1` and `release-notes-generator@14.1.1`. These packages come from 2 release sets. semantic-release 26.0.1 declares the beta plugins 14 and 15, and preset 10 needs the changelog writer of release-notes-generator 15 beta. No rule said which versions belong together, and the stable release-notes-generator could not render preset 10.

## What Changes

- Use one stable set: `semantic-release@25.0.9`, `@semantic-release/commit-analyzer@13.0.1`, `@semantic-release/release-notes-generator@14.1.1`, `@semantic-release/github@12.0.11`, `conventional-changelog-conventionalcommits@9.3.1`. semantic-release 25.0.9 declares exactly these plugin lines.
- Add the rule to `docs/engineering-rules.md` 10.2: stable releases only, and the plugin and preset versions that the pinned semantic-release declares.

## Capabilities

### New Capabilities

### Modified Capabilities
- `release-pipeline`: the requirement "Release version" adds the rule for the package set.

## Impact

- `.github/workflows/ci.yaml` (`SEMANTIC_RELEASE_PKGS`), `docs/engineering-rules.md`, `docs/tech-stack.md`.
