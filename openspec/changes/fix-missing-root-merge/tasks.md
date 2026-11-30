## 1. Tests that fail on the base

- [x] 1.1 `workspace-move.e2e.test.ts`: run a refresh right after the rename; the session keeps running. Keep the failure output of d2697c9.
- [x] 1.2 Core merge test: a merge of a missing root throws and keeps the last view; a root with no `tasks` gives an empty view.
- [x] 1.3 Daemon test: Change folder by name after an open retry of the state "folder missing".
- [x] 1.5 `workspace-move.e2e.test.ts`: a merge with no tasks while the folder is not valid stops no session (fails 3 of 3 without 2.5: state `moved`).
- [x] 1.4 `messages.test.ts`: the 413 test sends only the headers on a raw socket.

## 2. Fixes

- [x] 2.1 `shared/core/src/merge/source.ts`: `findSources` throws `WorkspaceRootMissingError` when the root does not exist.
- [x] 2.2 `daemon/src/service/workspace.ts`: `#mergeNow` calls `onRootMissing` on that error.
- [x] 2.3 `daemon/src/service/daemon.ts`: `#slot()` matches `service.name ?? slot.name`.
- [x] 2.4 `daemon/src/service/daemon.ts`: `#folderMissing` closes its own service and path, an open waits for that close, and a stale `#checkFolder` changes nothing (found by task 3.1: 4 of 60 runs failed).
- [x] 2.5 `daemon/src/sessions/manager.ts`: before a stop for a task that is not in the view, run the folder check; stop no session when the folder is not valid (found by task 3.1: 6 of 60 runs failed).

## 3. Verify

- [ ] 3.1 Run the workspace-move test 60 times serially with no failure.
- [ ] 3.2 Run the 413 test 50 times; break the route limit once and see it fail.
- [ ] 3.3 `cd daemon && task check` and the `shared/core` tests pass.
- [ ] 3.4 CI of PR 18 passes on Ubuntu and macOS.
