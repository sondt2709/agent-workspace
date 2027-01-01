## ADDED Requirements

### Requirement: Linked folder commands
The CLI SHALL have these commands. `<item>` is the name, the card path or the id of a linked folder.
- `aw kb link <path>`: show the preview. With `--yes`, link the folder. Options: `--name`, `--description`, `--start`, `--project`.
- `aw kb folders`: list the linked folders with the path and the state on this computer, and the state on each other computer.
- `aw kb edit <item>`: change the card. Options: `--name`, `--description`, `--start`, `--project`, `--all-projects`. An empty text for `--description` or `--start` removes it. With no option, or with both `--project` and `--all-projects`, the command SHALL exit with 2 and change nothing.
- `aw kb set-path <item> <path>`: change the path on this computer.
- `aw kb clean <item>`: delete the copies of ignored files on the other computers.
- `aw kb unlink <item>`: unlink the folder.

Each command except `aw kb folders` SHALL be a person command.

#### Scenario: Preview with no --yes
- **WHEN** the person runs `aw kb link ./team-notes`
- **THEN** the CLI shows the files, the size and "Add --yes to link it", exits with 1, and links nothing

#### Scenario: Edit
- **WHEN** the person runs `aw kb edit team-notes --start README.md`
- **THEN** the card has the start file `README.md`, and the other fields are the same as before

#### Scenario: Remote computer
- **WHEN** the person runs `aw kb folders` on `ubuntu-01`
- **THEN** the output has `team-notes`, the path on `ubuntu-01` and its state
