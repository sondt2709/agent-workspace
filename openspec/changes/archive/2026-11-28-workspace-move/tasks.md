## 1. Failing tests first

- [x] 1.1 Add the daemon test "a start with the folder missing creates no file at the old path" (real awd, `AW_HOME` temp). Run it on `01a8c0b1` and keep the failure output.
- [x] 1.2 Add the daemon test "a plain mv while awd runs gives the state folder missing, and no stub". Run it on `01a8c0b1` and keep the failure output.

## 2. Files layer and transport

- [x] 2.1 Add the option `requireRoot` and `RootMissingError` to `openWorkspace` in `shared/core/src/files/workspace.ts`, with unit tests for a document, a log line and a removal.
- [x] 2.2 Add `pauseWorkspace(id)` and `resumeWorkspace(id)` to `SyncthingTransport`, keep the pause in the folder config, and add tests.
- [x] 2.3 Add a test that `addWorkspace(id, newRoot)` writes the new path in place with the same folder id.

## 3. Folder check and state "folder missing"

- [x] 3.1 Add `checkWorkspaceFolder(root, id)` to `daemon/src/service/workspace-folder.ts`, with a unit test for each problem code.
- [x] 3.2 Set `requireRoot` in `WorkspaceService`. Check the folder in `#tryOpen`, in the heartbeat loop and after a `RootMissingError`.
- [x] 3.3 Add `folderProblem` to `WorkspaceSlot`: detach the sessions, close the service, pause the engine folders, and check again every `OPEN_RETRY_MS`. Add `folder_problem` to the summary and to `shared/client/src/types.ts`.
- [x] 3.4 Show `Folder missing: <path> (<cause>)` and the 2 commands in `aw status`. Let `aw workspace remove` work in this state. Add tests.
- [x] 3.5 Add a test with the fake agent: a session runs, the move refuses, the folder goes missing, the person changes the folder, and an answer to the open gate reaches the same session.

## 4. Change folder

- [x] 4.1 Add `Daemon.setWorkspaceFolder(ws, path)`, the route `PUT /v1/workspaces/{ws}/folder` and `aw workspace set-folder <path>`, through the same service code. Add tests for the scenarios of the spec.
- [x] 4.2 Run `pnpm api:generate` for `contracts/openapi.yaml`.

## 5. Move folder

- [x] 5.1 Add `daemon/src/service/workspace-move.ts`: the target choice, the session check, the journal, the rename, the copy on `EXDEV`, the check, the removal of the old folder. Add unit tests, with a fault point for the tests only.
- [x] 5.2 Add `Daemon.moveWorkspace(ws, {path} | {parent})` in the init queue, the route `POST /v1/workspaces/{ws}/move` and `aw workspace move <path> | --in <location>`. Add tests.
- [x] 5.3 Add the journal recovery at the start of awd, before the workspaces open. Add tests for "stopped during the copy" and "stopped after the rename".
- [x] 5.4 Add an e2e test in `e2e/`: device A moves the workspace to a tmpfs mount, device B creates a task after the move. The task arrives at the new folder of A, and B has all its files and no conflict copy.

## 6. Desktop

- [x] 6.1 Add `setWorkspaceFolder` and `moveWorkspace` to `desktop/src/main/setup-calls.ts`, the preload bridge and `setup-queries.ts`.
- [x] 6.2 Add the page "The folder of <name> is missing" with "Change folder…" and "Remove from this device…", and the warning icon in the switcher. Add tests.
- [x] 6.3 Add "Move folder…" to the switcher, with the Location field, the picker, the result and the session error. Add tests.
- [x] 6.4 Move the folder actions to Settings, "Workspaces on this computer": "Move…", or "Change folder…" for a missing folder. Remove "Move folder…" from the switcher. Add tests.
- [x] 6.5 List the running sessions in the move dialog, with "Stop sessions and move" (`stop_sessions`, `--stop-sessions`). No CLI command in the app. Add tests.

## 7. Documents

- [x] 7.1 Add the amendment to `docs/decisions/2026-11-24-workspace-folder.md`, and update `docs/phase-1.md` 3.1.

## 8. Checks and evidence

- [x] 8.1 Break the root guard once, see the tests of 1.1 and 1.2 fail, then restore it.
- [x] 8.2 Run `task check` on the last commit and keep the output with the SHA.
- [x] 8.3 Run the cases of the explore again on the last commit (plain `mv` while awd runs, start with the folder missing, set-folder, move), and keep `aw status` and the file listings.
- [x] 8.4 Take screenshots on `local-desktop-seed`: the page "folder missing" before and after "Change folder…", and the "Move folder…" dialog before and after a move.
