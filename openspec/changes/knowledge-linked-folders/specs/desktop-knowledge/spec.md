## ADDED Requirements

### Requirement: Add a folder
The Knowledge page SHALL have the button "Add folder". The dialog SHALL let the person choose a folder with the system dialog, then SHALL show the preview, and the fields "Name", "Description", "Start file" and "Used by" ("All projects" or one project). On the page of a project, "Used by" SHALL start with this project. The dialog SHALL name the computers that get the files. The dialog SHALL have the field "Ignored files" with the text of `.awignore`. Each of the largest folders in the preview SHALL have the button "Ignore", which adds the rule of this folder to the field. The preview SHALL follow each change of the field. "Add" SHALL be available only when the preview shows the rules of the field. The dialog SHALL link nothing and write nothing before the person selects "Add". A refused folder SHALL show the cause.

#### Scenario: Add for the workspace
- **WHEN** the person chooses the folder `team-notes`, writes a description and selects "Add"
- **THEN** the group "Knowledge" shows `team-notes` with a folder icon, and its view is open

#### Scenario: Ignore a large folder
- **WHEN** the preview shows `recordings` with 2.0 GB, and the person selects "Ignore" for it
- **THEN** the field "Ignored files" has `/recordings/`, and the preview shows the size without this folder

#### Scenario: Cancel
- **WHEN** the person changes "Ignored files" and selects "Cancel"
- **THEN** the folder has no new file and no changed file

### Requirement: View of a linked folder
The view of a linked folder SHALL show the description, the start file, the path on this computer, the state on each computer, and the rules that AW does not use with their line. It SHALL have "Edit", "Change path", "Change ignored files" and "Unlink". "Edit" SHALL open a dialog with the fields "Name", "Description", "Start file" and "Used by" of "Add folder", with their current values. "Save" SHALL be available only when a field changed and "Name" is not empty, and SHALL send only the changed fields. An error SHALL show in the dialog, and the fields SHALL keep their text. After a change of "Used by", the view SHALL stay open. "Change ignored files" SHALL open a dialog with the field "Ignored files" and the preview, and "Save" SHALL write the rules. When a computer has copies of ignored files, the view SHALL show their number and paths, with "Delete copies". "Unlink" and "Delete copies" SHALL ask for a confirmation that names the effect. The page SHALL show a link and an unlink of another computer in 10 seconds after the sync. When the open folder is unlinked, its view SHALL close, and its card SHALL NOT open as a file.

#### Scenario: Add the missing description
- **WHEN** `team-notes` has no description and no start file, and the person selects "Edit", writes both and selects "Save"
- **THEN** the view shows the description and the start file

#### Scenario: Change "Used by"
- **WHEN** the person selects one project in "Used by" and selects "Save"
- **THEN** the view of the same folder stays open and shows this project

#### Scenario: Copies on another computer
- **WHEN** `ubuntu-01` has 2 copies of ignored files
- **THEN** the view shows the 2 paths for `ubuntu-01` and the button "Delete copies"

#### Scenario: Folder missing
- **WHEN** the folder does not exist on this computer
- **THEN** the view shows "Folder missing" and "Change path"

#### Scenario: Unlink on another computer
- **WHEN** the view of `team-notes` is open on `macbook-pro`, and a person unlinks the folder on `ubuntu-01`
- **THEN** the view closes, and the list does not show `team-notes`
