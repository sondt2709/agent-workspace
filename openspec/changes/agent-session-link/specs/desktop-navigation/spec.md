## MODIFIED Requirements

### Requirement: Command menu
⌘K (Ctrl+K on other systems) SHALL open the command menu: a search field with the actions New task, Sync now and Add a project, the screens, the projects and the tasks of the current workspace by key and title. The menu SHALL have no action "New session". Each action SHALL show its shortcut. When the search text is a task key, that task SHALL be the first row. Enter SHALL run the selected item, and Esc SHALL close the menu. ⌘1, ⌘2, ⌘3 and ⌘4 SHALL open Inbox, Tasks, Devices & sync and Settings. On macOS the keys SHALL use ⌘ only, so Ctrl+K stays "delete to the end of the line" in a text field. While another dialog is open, the keys SHALL do nothing.

#### Scenario: Open a task by key
- **WHEN** the person presses ⌘K, types "AW-7" and presses Enter
- **THEN** the app opens the task `AW-7`, also when the title of `AW-3` contains "AW-7"

#### Scenario: No New session action
- **WHEN** the person presses ⌘K and types "session"
- **THEN** the menu shows no action "New session"
