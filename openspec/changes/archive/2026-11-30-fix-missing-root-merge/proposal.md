## Why

CI of PR 18 failed on 2 tests. The Ubuntu failure shows 2 real bugs of the state "folder missing". When a person moves a workspace folder, a merge can read the missing folder as empty, and the session manager then stops the running agent sessions. Also, "Change folder" by name fails 10 s after the move. The macOS failure is a test that races with the socket close.

## What Changes

- A merge of a workspace root that does not exist fails and keeps the last view. awd then starts the state "folder missing" at once. The running sessions continue in tmux, as the spec says.
- A folder check that ends after "Change folder" does not close the workspace again.
- awd finds a workspace by name also in the state "folder missing", after an open retry.
- The 413 test of `POST /v1/workspaces/{ws}/attachments` sends only the headers. It does not race with the socket close on macOS.

## Capabilities

### New Capabilities

### Modified Capabilities

- `workspace-folder`: the state "folder missing" adds 3 rules: a merge of a missing root keeps the last view and stops no session, the workspace name selects the workspace in this state, and a stale folder check changes nothing.

## Impact

- `shared/core/src/merge/source.ts`: `findSources` throws when the root does not exist.
- `daemon/src/service/workspace.ts`: `#mergeNow` calls `onRootMissing` on that error.
- `daemon/src/service/daemon.ts`: `#slot()` matches the name of the slot too, and `#checkFolder` ignores a stale check.
- Tests: `daemon/src/api/messages.test.ts`, `daemon/src/sessions/workspace-move.e2e.test.ts`, a core merge test, a daemon test of the name lookup.
- No API, schema or configuration change.
