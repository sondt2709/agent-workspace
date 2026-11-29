## ADDED Requirements

### Requirement: Folder check at each open
awd SHALL check the folder of a registered workspace before each open, every 30 s while the workspace is open, and after the files layer refuses a write because the root is missing. A folder SHALL be valid when it is a folder, its `tasks/workspace.yaml` is readable and valid YAML, and its `id` is the registered id. Else awd SHALL give one problem code: `missing`, `not_a_folder`, `no_workspace_file`, `other_workspace` or `unreadable`.

#### Scenario: Valid folder
- **WHEN** awd starts, and `~/AW/Personal/tasks/workspace.yaml` has the registered id
- **THEN** awd opens the workspace as before

#### Scenario: Folder moved before a start
- **WHEN** the person moved `~/AW/Personal` to `~/Work/Personal` while awd was stopped, and awd starts
- **THEN** the workspace gets the state "folder missing" with the code `missing`, and awd creates no file or folder in `~/AW/Personal`

#### Scenario: Folder of another workspace
- **WHEN** the registered folder has a `tasks/workspace.yaml` with another id
- **THEN** the workspace gets the state "folder missing" with the code `other_workspace`

### Requirement: State "folder missing"
When the folder check finds a problem, awd SHALL stop the session manager of the workspace (the sessions continue in tmux), close the workspace, pause its 3 engine folders, and keep its entry in `config.yaml`. The workspace summary SHALL have `ready: false` and `folder_problem: {code, message}`. awd SHALL write no file in the folder in this state. awd SHALL check the folder again every 30 s, and SHALL open the workspace when the folder is valid again. `aw status` SHALL show `Folder missing: <path> (<cause>)` and the commands `aw workspace set-folder <new path>` and `aw workspace remove`. `aw workspace remove` SHALL work in this state.

#### Scenario: Plain mv while awd runs
- **WHEN** the person runs `mv ~/AW/Personal ~/Work/Personal`, and awd runs
- **THEN** within 30 s `aw status` shows `Folder missing: ~/AW/Personal`, and `~/AW/Personal` does not exist again after 60 s

#### Scenario: Disk mounted again
- **WHEN** the workspace folder is on a disk that the person ejected, and the person mounts the disk again
- **THEN** awd opens the workspace within 30 s

#### Scenario: Remove in the state "folder missing"
- **WHEN** the workspace is in the state "folder missing", and the person runs `aw workspace remove`
- **THEN** awd unregisters the workspace and removes its engine folders

### Requirement: Change folder
`PUT /v1/workspaces/{ws}/folder {path}` and `aw workspace set-folder <path>` SHALL register the given absolute folder for the workspace when its current folder has a problem. The new folder SHALL pass the folder check with the same id and the safety checks (the folder of the same workspace is allowed). awd SHALL write the new path to `config.yaml`, change the paths of the 3 engine folders in place (the same folder ids), resume them, open the workspace and attach its session manager. awd SHALL move no file. When the current folder is valid, awd SHALL answer 409 `conflict` and name `aw workspace move`. A folder that fails the check SHALL give 409 `conflict` with the cause.

#### Scenario: Point AW to the moved folder
- **WHEN** the workspace is in the state "folder missing", and the person runs `aw workspace set-folder ~/Work/Personal`
- **THEN** `aw status` shows `Folder: ~/Work/Personal`, the tasks are back, and the engine folder `aw-<id>-tasks` has the path `~/Work/Personal/tasks`

#### Scenario: Folder of another workspace
- **WHEN** the person gives a folder whose `tasks/workspace.yaml` has another id
- **THEN** awd answers 409, and the registered path stays

#### Scenario: Sessions continue
- **WHEN** a session of AW-1 ran in tmux while the folder was missing, and the person changes the folder
- **THEN** the session manager adopts the same session, and an answer to its open gate reaches the agent

### Requirement: Move folder
`POST /v1/workspaces/{ws}/move` with `path` (the new workspace folder) or `parent` (a location) and `aw workspace move <path>` or `aw workspace move --in <location>` SHALL move the files of a valid workspace. With `parent`, awd SHALL choose the folder with the folder rule and `match: {id}`. With `path`, the folder SHALL be missing or empty. The target SHALL pass the safety checks. When sessions of the workspace run on this device and `stop_sessions` (`--stop-sessions`) is not true, awd SHALL refuse with 409 `conflict`, a message that names the task keys, and `details.sessions` (`id`, `task`, `key`, `title` of each session). With `stop_sessions: true`, awd SHALL stop these sessions first, then move. awd SHALL pause the engine folders, close the workspace, then rename the folder. On another file system, awd SHALL copy it to `<target>.aw-moving` with the file times kept, check the list of files and their sizes, rename the copy to the target, and remove the old folder. Then awd SHALL write the new path, change the engine folder paths in place, resume them and open the workspace. The reply SHALL name the new folder. A failed copy SHALL remove `<target>.aw-moving`, keep the old folder registered and return the error.

#### Scenario: Move on the same disk
- **WHEN** the person runs `aw workspace move --in ~/Work` for the workspace at `~/AW/Personal`
- **THEN** the reply names `~/Work/Personal`, `~/AW/Personal` does not exist, and the tasks are the same

#### Scenario: Move to another disk
- **WHEN** the person moves the workspace to a folder on another file system
- **THEN** the files are in the new folder with the same sizes and times, the old folder is gone, and a peer gets no delete and no conflict copy

#### Scenario: Sessions run
- **WHEN** a session of AW-3 runs on this device, and the person runs `aw workspace move ~/Work/Personal`
- **THEN** awd answers 409 with "Sessions of the workspace run on this device: AW-3." and the session in `details.sessions`, and no file moves

#### Scenario: Stop the sessions and move
- **WHEN** a session of AW-3 runs on this device, and the person runs `aw workspace move ~/Work/Personal --stop-sessions`
- **THEN** awd stops the session of AW-3, and moves the folder

#### Scenario: Interrupted move
- **WHEN** awd stops during the copy, and awd starts again
- **THEN** awd removes `<target>.aw-moving`, keeps the old folder registered and opens the workspace
