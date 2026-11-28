## ADDED Requirements

### Requirement: Pause and change the path of workspace folders
The transport SHALL pause and resume the 3 folders of one workspace, and keep the pause in the engine folder config. `addWorkspace(id, root)` with a new root for a known workspace SHALL write the new path of each folder in place, with the same folder id, so the engine keeps its index. A paused folder SHALL stay paused after an engine restart until awd resumes it.

#### Scenario: New path
- **WHEN** awd changes the root of the workspace from `~/AW/Personal` to `~/Work/Personal`
- **THEN** the engine folder `aw-<id>-tasks` has the path `~/Work/Personal/tasks` and the same id, and a peer gets no delete
