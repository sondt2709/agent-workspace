## Context

The state "folder missing" (openspec workspace-move) closes the workspace and stops its session manager. The sessions continue in tmux. Two code paths find the missing folder: the heartbeat folder check and a refused write of the files layer.

A third path runs first in a race. The file watcher sees the deleted files of the moved folder and starts a refresh. `findSources` treats ENOENT as an empty folder. The merge gives a view with 0 tasks. The session manager finds no task for a running session and stops it with the reason `moved`.

`#slot()` finds a workspace by `slot.service.name`. The open retry of the state "folder missing" puts a new service in the slot each 10 s. That service has no view and no name. `slot.name` keeps the name, and `workspaces()` uses it, but `#slot()` does not.

## Goals / Non-Goals

**Goals:**

- A move of the workspace folder never stops a running session.
- `aw workspace set-folder` works by name in the state "folder missing".
- The 2 CI tests are stable on Linux and macOS.

**Non-Goals:**

- No change of the decision that sessions continue in tmux during "folder missing".
- No change of the upload route or its limit.

## Decisions

1. **Fail the merge when the root does not exist.** `findSources` checks the root with `lstat` first. ENOENT of the root throws `WorkspaceRootMissingError`. A missing `tasks` folder in an existing root stays an empty source list: a folder can wait for its first sync. The engine reads all sources before it changes its state, so the last view stays.
   - Alternative: a folder check in `#mergeNow` before the merge. It does not cover a move during the read, and it puts the rule in only one caller of the engine.
2. **Start "folder missing" at once.** `#mergeNow` calls `onRootMissing` for that error. The daemon runs its folder check, which detaches the session manager.
3. **Name lookup with the slot name.** `#slot()` matches `slot.service.name ?? slot.name`. The error "more than one workspace" uses the same name.
4. **Close only what the problem found, and open after the close.** `#folderMissing` keeps the service and the path at its start and closes and pauses only those. The slot keeps the running close in `closing`, and each open attempt waits for it. Before, the close read `slot.service` after an await: when "Change folder" opened a new service during the detach of the sessions, the close closed the new service. A check that started before "Change folder" and ends after it changes nothing. Decision 2 runs more checks without a wait, so this race came more often (4 of 60 test runs).
5. **No stop for a missing task while the folder is not valid.** Before the session manager stops a session whose task is not in the view, it runs the folder check. When the folder is not valid, it stops no session. The root check of decision 1 cannot see a move during the read of the subfolders (6 of 60 test runs).
6. **Deterministic 413 test.** The test opens the Unix socket, sends the request headers with `Content-Length` = limit + 1 and no body, and reads the reply. Fastify checks `Content-Length` before it reads a body, so it answers 413 on each OS.

## Risks / Trade-offs

- [A move during a merge read can still give a view with no tasks] → Decision 5: the session manager checks the folder before it stops a session for a missing task.
- [A refresh error is logged once per watcher batch while the folder is missing] → `onRootMissing` closes the workspace and its watcher at once.
