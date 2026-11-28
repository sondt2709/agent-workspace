## ADDED Requirements

### Requirement: Pause and change the path of workspace folders
The transport SHALL pause and resume the 3 folders of one workspace, and keep the pause in the engine folder config. `addWorkspace(id, root)` with a new root for a known workspace SHALL write the new path of each folder in place, with the same folder id, so the engine keeps its index. A paused folder SHALL stay paused after an engine restart until awd resumes it.

#### Scenario: New path
- **WHEN** awd changes the root of the workspace from `~/AW/Personal` to `~/Work/Personal`
- **THEN** the engine folder `aw-<id>-tasks` has the path `~/Work/Personal/tasks` and the same id, and a peer gets no delete

### Requirement: No engine path for a missing workspace folder
Before each engine start, the transport SHALL pause in `config.xml` each workspace folder whose path is not a folder. The transport SHALL keep a folder with no path paused, and SHALL write no ignores for it. After each engine start, the transport SHALL remove the empty folders that the engine made for a paused folder, and the workspace root when it is empty, and SHALL never remove a file.

#### Scenario: Folder moved while awd was stopped
- **WHEN** the person moves `~/AW/Second` while awd is stopped, and awd starts
- **THEN** the engine folders of Second are paused before the engine starts, and `~/AW/Second` does not exist after the start

#### Scenario: Folder moved before awd paused it
- **WHEN** the workspace folder goes away, and a config step of the folders runs before awd paused them
- **THEN** the transport writes no ignores, and the old path is not created again
