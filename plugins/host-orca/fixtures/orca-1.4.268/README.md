# Orca CLI replies (Orca 1.4.268)

Source: Orca 1.4.268, recorded 2026-11-29 by a maintainer on a test device. The maintainer gave the keys of each reply; these files have the same keys with synthetic values.

Changes after the recording:

- Home paths are `/home/user`, the test repo is `/home/user/src/aw-test-repo`, the host name is `ubuntu-01`.
- The ids are synthetic UUIDs. The `preview` and `lastAssistantMessage` values are short fixed texts.

| File                       | Command                                                                                          |
| -------------------------- | ------------------------------------------------------------------------------------------------ |
| `terminal-show-agent.json` | `terminal show --terminal <handle> --json` after Claude Code in the terminal sent its first hook |
| `agent-list.json`          | `agent list --worktree id:<worktree> --json` for the same worktree                               |
