## ADDED Requirements

### Requirement: Folder missing page and Move folder
When the current workspace has `folder_problem`, the desktop main area SHALL show the page "The folder of <name> is missing" with the path, the cause, "Change folder…" and "Remove from this device…". "Change folder…" SHALL open the folder picker and call the folder route, and SHALL show the error of the route. The workspace switcher SHALL show a warning icon next to a workspace with `folder_problem`, and SHALL have "Move folder…" for a valid workspace. "Move folder…" SHALL open a dialog with a Location field and the folder picker. It SHALL show the new folder after the move, and the session list when sessions run.

#### Scenario: Folder missing
- **WHEN** the person moved the folder of Personal with Finder, and opens the desktop app
- **THEN** the page "The folder of Personal is missing" shows, and "Change folder…" with the new folder opens the Inbox of Personal

#### Scenario: Move folder
- **WHEN** the person selects "Move folder…", gives the location `~/Work` and selects "Move"
- **THEN** the dialog shows "Moved to ~/Work/Personal", and the switcher shows the new path
