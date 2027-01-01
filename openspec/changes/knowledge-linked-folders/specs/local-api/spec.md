## ADDED Requirements

### Requirement: Linked folder routes
The local API SHALL have these routes under `/v1/workspaces/{ws}/knowledge/folders`:
- `GET ""`: each linked folder with its card, the path and the state on this computer, the rules that AW does not use, and the state on each other computer.
- `POST "/preview"` with `path`, and the optional `ignore`: the preview of a folder. `ignore` is a text in place of the text of `.awignore`. The reply SHALL have the text and the hash of `.awignore`, and for each of the largest subfolders the rule that ignores it.
- `POST "/{id}/preview"` with the optional `ignore`: the preview of a linked folder on this computer.
- `PUT "/{id}/ignore"` with `text` and `base`: write `.awignore` of a linked folder. `base` is the hash of the text that the person changed, or null when the file did not exist.
- `POST ""` with `path`, `name`, `description`, and the optional `start`, `project` and `ignore` (`text` and `base`): link the folder.
- `PATCH "/{id}"` with at least one of `name`, `description`, `start` and `project`: change the card of a linked folder. `start: null` removes the start file. `project: null` selects all projects. A field that is not in the body does not change. The reply has the new path of the card.
- `PUT "/{id}/path"` with `path`: change the path on this computer.
- `POST "/{id}/clean"`: delete the copies of ignored files on the other computers.
- `DELETE "/{id}"`: unlink the folder.

Each route except `GET` SHALL be a person route. A folder that AW refuses SHALL give 409 `conflict`, 403 `refused` or 400 `invalid_input` with the cause, and SHALL change nothing.

#### Scenario: Agent links a folder
- **WHEN** the agent of a session sends `POST /v1/workspaces/-/knowledge/folders`
- **THEN** the reply is 403 `refused` and no card exists

#### Scenario: Agent edits a folder
- **WHEN** the agent of a session sends `PATCH /v1/workspaces/-/knowledge/folders/{id}`
- **THEN** the reply is 403 `refused` and the card does not change

#### Scenario: Name in use
- **WHEN** `shared/team-notes.md` exists and the person links another folder with the name `team-notes`
- **THEN** the reply is 409 `conflict` and names the file
