## ADDED Requirements

### Requirement: Folder missing page, Move and Change folder in Settings
When the current workspace has `folder_problem`, the desktop main area SHALL show the page "The folder of <name> is missing" with the path, the cause, "Change folder…" and "Remove from this device…". "Change folder…" SHALL open a dialog with a Folder field and the folder picker, SHALL call the folder route, and SHALL show the error of the route. The workspace switcher SHALL show a warning icon next to a workspace with `folder_problem`, and SHALL have no folder action. Settings, "Workspaces on this computer", SHALL show for each workspace its folder and "Move…", or, for a workspace with `folder_problem`, a warning icon and "Change folder…". "Move…" SHALL open a dialog with a Location field and the folder picker. It SHALL show the new folder after the move. When sessions run, it SHALL list them under "Running sessions" (task key and title), show no CLI command, and replace "Move" with "Stop sessions and move", which stops the sessions and moves.

#### Scenario: Folder missing
- **WHEN** the person moved the folder of Personal with Finder, and opens the desktop app
- **THEN** the page "The folder of Personal is missing" shows, and "Change folder…" with the new folder opens the Inbox of Personal

#### Scenario: Move in Settings
- **WHEN** the person selects "Move…" in the row of Personal in Settings, gives the location `~/Work` and selects "Move"
- **THEN** the dialog shows "Moved to ~/Work/Personal", and the row shows the new folder

#### Scenario: Change folder in Settings
- **WHEN** the folder of Personal is missing, and the person opens Settings
- **THEN** the row of Personal shows the warning icon and "Change folder…", and no "Move…"
