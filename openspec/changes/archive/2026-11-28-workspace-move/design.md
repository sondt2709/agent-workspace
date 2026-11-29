## Context

- `~/.aw/config.yaml` keeps `{id, path}` for each registered workspace. `Daemon.#open` opens a `WorkspaceSlot`. A failed open sets `slot.error`, and awd tries again every `OPEN_RETRY_MS`.
- `WorkspaceService.open()` does not check the root. `#ensureOwnFiles` and `writeFileAtomic` (`mkdir -p`) create the missing folders. So a missing root becomes an empty workspace.
- `SyncthingTransport.addWorkspace(id, root)` calls `#ensureFolder`, which writes the folder config with `putFolder` when a value differs. A new `path` for the same folder id is a change in place: the engine keeps its index of the folder.
- `aw workspace remove` refuses when sessions run (`sessions.detach`). `sessions.detach` stops the manager only, and the tmux sessions continue. `sessions.attach` adopts them again, as after an awd restart.
- A computer join registers a workspace only after `tasks/workspace.yaml` arrived (`pairing.ts`). So each registered folder of a computer must have that file.

Evidence of the current behavior is on `main` at `01a8c0b1`: a plain `mv`, then an awd start with the folder missing.

## Goals / Non-Goals

**Goals:**
- awd never writes into a registered workspace folder that is not valid.
- After a plain `mv`, the person points AW to the new folder, or removes the workspace from this device.
- The person moves a workspace folder with one command or one dialog, also to another disk.
- An interrupted move ends at the next start, with no lost file.

**Non-Goals:**
- No move on the phone. Its folders are in app storage.
- No move while sessions of the workspace run: the person stops them first, in the same dialog.
- No change of the folder of another device. The path is local to each device.

## Decisions

1. **The folder check.** `checkWorkspaceFolder(root, id)` in `workspace-folder.ts` returns null or a problem `{code, message}`. The codes are `missing` (no root), `not_a_folder`, `no_workspace_file` (no `tasks/workspace.yaml`), `other_workspace` (another id), `unreadable` (EACCES, EPERM, or a file that is not valid YAML). awd calls it before `service.open()` in `#tryOpen`, in the heartbeat loop (every 30 s), and when the files layer refuses a write (decision 2).
2. **A root guard in the files layer.** `openWorkspace` gets the option `requireRoot: true`. With it, each write first checks that `<root>/tasks/workspace.yaml` exists (one `stat`), else it throws `RootMissingError`. `WorkspaceService` sets the option. Init does not set it, because init writes the first `tasks/workspace.yaml`. The cost is one `stat` for each write. An alternative was a file watcher on the root. A watcher reports late, and a write in that gap creates the stub again.
3. **The state "folder missing".** `WorkspaceSlot` gets `folderProblem`. When a check finds a problem, awd does these steps:
   1. It stops the session manager with `sessions.detach`. The sessions continue in tmux.
   2. It closes the service.
   3. It pauses the 3 engine folders, so the engine does not scan an empty path.
   4. It keeps the entry in `config.yaml`.

   The summary gets `folder_problem: {code, message} | null`, and `ready: false`. awd also sets `slot.error` to the message, so each route that needs an open workspace answers 503 `not_ready` as for an open error. The retry loop checks the folder again every `OPEN_RETRY_MS`, and opens the workspace when the folder is valid again (for example, a disk that the person mounts again). The summary keeps the name of the last open, or the name from the local index.
4. **Change folder (`PUT /v1/workspaces/{ws}/folder {path}`, `aw workspace set-folder <path>`).**
   1. awd refuses when the current folder is valid (409, "use Move folder").
   2. The new path must pass `checkWorkspaceFolder(path, id)` and `checkFolderSafety` (own id allowed).
   3. awd writes the new path to `config.yaml`, then opens the slot with the new root.
   4. `#sync.addWorkspace` writes the new folder path in place and resumes the folders.
   5. `sessions.attach` adopts the running sessions.

   awd moves no file.
5. **Move folder (`POST /v1/workspaces/{ws}/move {path} | {parent}`, `aw workspace move <path> | --in <location>`).** It runs in the init queue, with these steps:
   1. awd chooses the target with the folder rule. `parent` uses `chooseWorkspaceFolder` with `match: {id}`. `path` must be missing or empty. Then `checkFolderSafety(target, own: id)`.
   2. With running sessions and no `stop_sessions`, it refuses: 409 with the task keys in the message and `details.sessions` (`id`, `task`, `key`, `title`). The desktop lists them and offers "Stop sessions and move" (the human chose this over a move with running sessions, after "Stop them with 'aw session stop <id>'" was not friendly). With `stop_sessions: true`, awd stops them first. `sessions.detach` stays as a backstop for a session that starts during the move.
   3. It writes `~/.aw/moves/<id>.json {id, from, to, step}`. The folder `~/.aw/journal/` is the write journal of the engine, so the move journal has its own folder.
   4. It pauses the engine folders and closes the service. A paused folder gets no `.stignore` write, because the engine creates the folder path to write it.
   5. It moves the folder. First awd tries `rename(from, to)`. On `EXDEV` (another disk), it uses `fs.cp(from, <to>.aw-moving, {recursive, preserveTimestamps, errorOnExist})`. Then it compares the list of files and their sizes, renames `<to>.aw-moving` to `to`, and removes `from`.
   6. It writes the new path to `config.yaml`, then opens the slot. The engine path changes in place, and the folders resume.
   7. It removes the journal file.

   `fs.cp` is in Node, so the move needs no new dependency.
6. **Journal recovery.** At start, before awd opens the workspaces, it reads each `~/.aw/moves/*.json`.
   - When `to` is valid and `from` is gone or equal to `to`, awd finishes the move: `config.yaml`, then the engine path.
   - When `from` is still valid, awd rolls back: it removes `<to>.aw-moving` and keeps `from`.
   - The step value decides the case where both folders are valid, after the rename and before the removal of `from`. Then the copy is complete, so awd removes `from`.
7. **Engine rules for a folder with no path** (found in the manual check on a real engine, v2.1.7).
   - The engine makes the path of each configured folder when it starts, also of a paused folder (empty folders, no marker).
   - The engine makes the path and a `.stfolder` marker when it starts a folder whose path is missing. For a folder with files in its index, it refuses a path with no marker.
   - Writing the ignores (`setIgnores`) makes the path too.

   So the transport does these steps:
   1. Before each serve, it sets `<paused>true</paused>` in `config.xml` for each workspace folder whose path is not a folder (`pauseMissingFolders`).
   2. `#ensureFolder` keeps a folder with no path paused, and writes no ignores for it.
   3. After each engine start, it removes with `rmdir` the empty folders of each paused folder, and the workspace root when it is empty. `rmdir` never removes a file.
8. **Desktop.** When the current workspace has `folder_problem`, the main area shows one page:
   - The title is "The folder of <name> is missing".
   - The text gives the path and the cause.
   - "Change folder…" opens the folder picker, then calls the folder route.
   - "Remove from this device…" opens the current `RemoveDialog`.

   The switcher shows a warning icon next to the workspace, and has no folder action (the person asked for the folder actions in Settings). Settings, "Workspaces on this computer", shows each folder with "Move…", or a warning icon and "Change folder…" for a missing folder. "Move…" opens a dialog with a Location field and the picker. The move dialog shows the session error.
9. **CLI text.** `aw status` shows `Folder missing: <path> (<cause>)`, then `Run: aw workspace set-folder <new path>, or aw workspace remove`.

## Risks / Trade-offs

- [A hook of a running session arrives while the workspace is in the state "folder missing"] → aw-hook writes each event to the spool of the session (`daemon/src/bin/aw-hook.ts`), and the manager reads the spool when it attaches again. Task 3.5 checks this with the fake agent.
- [A copy to another disk fails in the middle (disk full)] → awd removes `<to>.aw-moving`, keeps `from`, resumes the folders, and returns the error.
- [`from` and `to` are both on the disk for a short time] → The engine folders are paused, and only `from` is registered, so the engine never shares both.
- [One `stat` for each write] → The writes are small files at a low rate (logs, snapshots). The cost is small next to the `fsync` that each atomic write does.
- [The engine sees the new path with the same files] → Folder config with a new path makes the engine rescan. After a rename, the size and the time of each file stay the same, so the engine finds no change. After a copy to another disk, `fs.cp` keeps the times to the microsecond only: the engine can hash a file again and send a metadata update with the same blocks. A peer gets no delete and no conflict copy (e2e test `workspace-move.docker.test.ts`).
