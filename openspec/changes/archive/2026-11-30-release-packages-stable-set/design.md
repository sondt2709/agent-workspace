## Context

`SEMANTIC_RELEASE_PKGS` lists each release package with `npx -p`. An explicit plugin pin replaces the plugin version that semantic-release declares. When the pins come from different release sets, the plugins and the preset do not fit.

## Goals / Non-Goals

**Goals:**
- All release packages are stable releases.
- Each package gets the versions that its parent declares.

**Non-Goals:**
- No move to the release-notes-generator 15 line while it is a beta.

## Decisions

- semantic-release 25.0.9, not 26.0.1. 26.0.1 declares `commit-analyzer ^14.0.0-beta.4` and `release-notes-generator ^15.0.0-beta.3`. 25.0.9 declares `^13.0.1` and `^14.1.0`, both stable. Rule 4.10: another project of the maintainers uses this set.
- Preset 9.3.1: release-notes-generator 14 uses `conventional-changelog-writer` 8, and preset 9 is the last major that writer 8 renders.
- Keep the explicit plugin pins: they make the versions exact (rule 10.2), and they equal the lines that 25.0.9 declares.
- When release-notes-generator 15 and commit-analyzer 14 are stable, move semantic-release, the 2 plugins and preset 10 together. `scripts/release-dry-run.sh` checks the new set.

## Risks / Trade-offs

- [semantic-release 25 is one major older] → It is the newest stable core whose declared plugins are stable. Its Node range (`>= 24.10.0`) contains Node 26.
