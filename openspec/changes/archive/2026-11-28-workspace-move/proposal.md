## Why

A person cannot move a workspace folder. `aw workspace init <new path>` refuses with "The workspace … is registered at <old path>". A plain `mv` is dangerous. awd keeps the old path and shows 0 tasks. Its writers create a stub workspace at the old path (`device.yaml`, `secure/keys/<device>.age`, heartbeats). At the next start, awd creates an empty workspace there, and the engine writes `.stfolder` into it. With a peer, the engine can then send a delete for each file.

## What Changes

- awd checks the folder of each registered workspace each time it opens the workspace, and while the workspace is open. A valid folder has a readable `tasks/workspace.yaml` with the registered id.
- A workspace with a folder that is not valid gets the state "folder missing". awd writes no file in it, pauses its 3 engine folders, and stops its session manager. The sessions continue in tmux. awd checks the folder again every 30 s, so a disk that the person mounts again opens the workspace.
- The files layer of `shared/core` refuses a write when the workspace root has no `tasks/workspace.yaml`. So no writer can create a stub workspace.
- New action "Change folder": the person gives the folder where the files are now. awd checks that it is the folder of the same workspace, and registers it. awd changes the engine folder paths in place and opens the workspace. AW moves no file.
- New action "Move folder": AW moves the files of a valid workspace to a new folder, on the same disk or on another disk. When sessions of the workspace run, the person sees them by task and can stop them and move with one action. A journal lets the next start finish or roll back an interrupted move.
- "Remove from this device" also works in the state "folder missing".
- CLI: `aw workspace move <path>` or `--in <location>`, and `aw workspace set-folder <path>`. `aw status` shows the state with the 2 commands.
- API: `POST /v1/workspaces/{ws}/move` and `PUT /v1/workspaces/{ws}/folder`. The workspace summary gets `folder_problem`.
- Desktop: a "folder missing" page with "Change folder…" and "Remove from this device…". In Settings, "Workspaces on this computer": "Move…" for each workspace, and "Change folder…" for a folder that is missing.
- The decision `2026-11-24-workspace-folder.md` gets an amendment: the move is in scope now.

## Capabilities

### New Capabilities
None.

### Modified Capabilities
- `workspace-folder`: the folder check at each open, the state "folder missing", "Change folder" and "Move folder".
- `workspace-files`: the files layer refuses a write when the root has no `tasks/workspace.yaml`.
- `sync-transport`: pause the folders of one workspace, and change the path of a folder in place.
- `desktop-navigation`: the "folder missing" page, and "Move…" and "Change folder…" in Settings.

## Impact

- `daemon/src/service/daemon.ts`, `workspace.ts`, `workspace-folder.ts`, `sync.ts`, a new `workspace-move.ts`.
- `shared/core/src/files/workspace.ts` (the root guard).
- `plugins/sync-syncthing/src/transport.ts`.
- `daemon/src/api/setup-routes.ts`, `daemon/src/cli/run.ts`, `contracts/openapi.yaml` (generated), `shared/client/src/types.ts`.
- `desktop/src/renderer/src/components/WorkspaceMenu.tsx`, a new folder-missing page, `desktop/src/main/setup-calls.ts`.
- `docs/phase-1.md` 3.1, `docs/decisions/2026-11-24-workspace-folder.md`.
- No Android change: the phone folders are in app storage.
