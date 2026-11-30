## ADDED Requirements

### Requirement: Merge of a missing workspace folder
When the workspace root does not exist, a merge SHALL fail and keep the last view. awd SHALL then start the state "folder missing" at once. A merge of a missing root SHALL stop no session. A missing `tasks` folder in an existing root SHALL give an empty view, as before.

#### Scenario: Watcher refresh after a plain mv
- **WHEN** a session of AW-1 runs in tmux, the person runs `mv ~/AW/Personal ~/Work/Personal`, and a refresh runs before the heartbeat
- **THEN** the session of AW-1 continues in tmux, and the workspace is in the state "folder missing"

### Requirement: Workspace name in the state "folder missing"
A workspace in the state "folder missing" SHALL keep its name for the selection by name. `aw workspace set-folder` and `PUT /v1/workspaces/{ws}/folder` SHALL find the workspace by its name also after an open retry.

#### Scenario: Change folder by name after a retry
- **WHEN** the workspace `acme` is in the state "folder missing", awd tried the open again, and the person runs `aw workspace set-folder --workspace acme ~/Work/acme`
- **THEN** awd registers the folder and opens the workspace
