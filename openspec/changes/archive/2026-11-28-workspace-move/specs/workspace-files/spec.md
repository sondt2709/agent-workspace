## ADDED Requirements

### Requirement: Root guard
`openWorkspace` SHALL accept the option `requireRoot`. With it, each write (document, log line, artifact, removal) SHALL first check that `<root>/tasks/workspace.yaml` exists, and SHALL throw `RootMissingError` with no change on disk when it does not. awd SHALL set the option for each open workspace. The first write of `aw workspace init` SHALL not use it.

#### Scenario: Write after the folder moved
- **WHEN** the workspace folder was moved, and the heartbeat writer appends a line
- **THEN** the write throws `RootMissingError`, and no folder is created at the old path
