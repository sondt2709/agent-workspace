## ADDED Requirements

### Requirement: Linked folder routes
The local API SHALL have these routes under `/v1/workspaces/{ws}/knowledge/folders`:
- `GET ""`: each linked folder with its card, the path and the state on this computer, the rules that AW does not use, and the state on each other computer.
- `POST "/preview"` with `path`: the preview of a folder.
- `POST ""` with `path`, `name`, `description`, and the optional `start` and `project`: link the folder.
- `PUT "/{id}/path"` with `path`: change the path on this computer.
- `POST "/{id}/clean"`: delete the copies of ignored files on the other computers.
- `DELETE "/{id}"`: unlink the folder.

Each route except `GET` SHALL be a person route. A folder that AW refuses SHALL give 409 `conflict`, 403 `refused` or 400 `invalid_input` with the cause, and SHALL change nothing.

#### Scenario: Agent links a folder
- **WHEN** the agent of a session sends `POST /v1/workspaces/-/knowledge/folders`
- **THEN** the reply is 403 `refused` and no card exists

#### Scenario: Name in use
- **WHEN** `shared/team-notes.md` exists and the person links another folder with the name `team-notes`
- **THEN** the reply is 409 `conflict` and names the file
