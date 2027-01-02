# linked-folders Specification

## Purpose
A linked folder is a local folder that a person adds as Knowledge, for all projects or for one project. AW syncs it to the other computers and tells each agent session its path on that computer.
## Requirements
### Requirement: Card of a linked folder
AW SHALL describe a linked folder with one knowledge file, the card. The card SHALL have the front matter `type: folder`, `id`, `name`, `description` and the optional `start`. It SHALL be in `shared/` for all projects, or in `projects/<project>/` for one project. The card SHALL have no path of a computer. AW SHALL ignore a card with no valid `id` or `name`, and a second card with the same `id`, and SHALL show the problem.

#### Scenario: Link for all projects
- **WHEN** the person links `/srv/notes/team-notes` with the name `team-notes` and no project
- **THEN** `knowledge/shared/team-notes.md` has `type: folder`, an id and the description, and does not have the text `/srv/notes`

#### Scenario: Name with a path
- **WHEN** a synced card has the name `../../outside`
- **THEN** no folder is made outside `<workspace folder>-linked`

### Requirement: Path on each computer
Each computer SHALL keep its own path of a linked folder in `config.yaml`. A computer that gets a card with no local path SHALL make `<workspace folder>-linked/<name>`, or the first free name `<name>-aw1` to `-aw99` when that folder has files, and SHALL save this path. The person SHALL be able to change the path of a computer. AW SHALL move no file for this change. When the folder of a saved path does not exist, AW SHALL pause its sync and SHALL NOT make it again.

#### Scenario: Remote computer
- **WHEN** the card of `team-notes` arrives on `ubuntu-01`, where the workspace folder is `/srv/aw/acme`
- **THEN** awd makes `/srv/aw/acme-linked/team-notes`, and the files of the folder arrive there

#### Scenario: Folder goes away
- **WHEN** the person moves the linked folder of `ubuntu-01` to another place
- **THEN** `ubuntu-01` shows "Folder missing", the sync is paused, and no file is deleted on `macbook-pro`

### Requirement: Edit of a linked folder
AW SHALL let a person change the name, the description, the start file and the project of a linked folder on each computer of the workspace. AW SHALL change only the given fields. The id SHALL stay. Each computer that has the folder SHALL keep its path and its files. AW SHALL refuse a name that another linked folder of the workspace has, a project that does not exist, and a card path that is in use, and SHALL then change nothing.

#### Scenario: New description
- **WHEN** the person changes the description of `team-notes` on `macbook-pro`
- **THEN** the card on `ubuntu-01` has the new description, and the start file and the text of the card are the same as before

#### Scenario: New name
- **WHEN** the person changes the name `team-notes` to `handbook`
- **THEN** `ubuntu-01` shows `handbook`, and the folder there is still `/srv/aw/acme-linked/team-notes`

#### Scenario: From all projects to one project
- **WHEN** the person selects the project `billing-api` for a folder of all projects
- **THEN** the card is in `projects/billing-api/`, `shared/` has no card of the folder, a session of `web-shop` does not get the folder, and the files of both computers stay

#### Scenario: The delete arrives first
- **WHEN** the card moves, and `ubuntu-01` gets the delete of the old card before the new card
- **THEN** `ubuntu-01` keeps all files, and syncs the folder again at the same path when the new card arrives

### Requirement: Start file
When the person gives a start file, AW SHALL refuse a path outside the folder. On a computer that has all files of the folder, AW SHALL also refuse a path that is not a file in the folder, with the exact letter case, and a file that an ignore rule keeps out. The error SHALL name the path.

#### Scenario: Wrong letter case
- **WHEN** the folder has `CLAUDE.md`, and the person gives the start file `claude.md` on macOS
- **THEN** AW refuses it, and the card does not change

#### Scenario: Folder still syncs
- **WHEN** `ubuntu-01` still gets the files, and the person gives the start file `README.md` there
- **THEN** AW accepts it

### Requirement: Folders that AW refuses
AW SHALL refuse to link a folder that does not exist, that it cannot write, that is a symbolic link, that is the user home or holds it, or that is in the state folder, a workspace folder or another linked folder, or holds one of them. It SHALL refuse a git repository with a remote and a git worktree. It SHALL refuse a folder that another Syncthing uses. The error SHALL name the cause. The same rules SHALL apply to a changed path.

#### Scenario: Code repository
- **WHEN** the person links a git repository with the remote `origin`
- **THEN** AW refuses with a message that code syncs through git, and changes nothing in the folder

### Requirement: Ignore rules
AW SHALL read `.gitignore` and `.awignore` at the top of the linked folder, with the syntax of `.gitignore`. A rule of `.awignore` SHALL win over a default rule, and a default rule SHALL win over a rule of `.gitignore`. The default rules SHALL ignore `node_modules`, `.DS_Store`, and the key files `.env*`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.ovpn`, `*.kdbx`, `id_rsa*`, `id_ecdsa*` and `id_ed25519*`. AW SHALL never sync `.git` and SHALL always sync the 2 ignore files. Letter case SHALL NOT count.

For the same rules, AW SHALL keep out each file that git ignores. When AW cannot apply a `!` rule exactly as git does, it SHALL NOT use this rule, and SHALL show the file name and the line. A folder in a folder with the same name MAY stay out with no message. A change of an ignore file SHALL apply on each computer with no restart. AW SHALL refuse an ignore file of more than 256 KiB, and more than 2,000 rules in the 2 files. A linked folder with such rules SHALL stop its sync and SHALL show the cause.

#### Scenario: Include a file again
- **WHEN** `.gitignore` has `*.log` and `!keep.log`
- **THEN** `keep.log` syncs and `debug.log` does not

#### Scenario: Key file in an included folder
- **WHEN** `.gitignore` has `/*` and `!/config`, and the folder has `config/.env` and `config/app.yaml`
- **THEN** `config/app.yaml` syncs and `config/.env` does not

#### Scenario: Ignored folder stays ignored
- **WHEN** `.awignore` has `secrets/` and `!*.md`, and the folder has `secrets/n.md`
- **THEN** `secrets/n.md` does not sync

#### Scenario: Key file on request
- **WHEN** `.awignore` has `!slides.key`
- **THEN** `slides.key` syncs

#### Scenario: Rules before the first scan
- **WHEN** the person links a folder with `.env` and no ignore file
- **THEN** no other computer gets `.env` at any time

### Requirement: Preview before the link
Before AW links a folder, it SHALL show the number of files and the size that sync, at most 5 largest subfolders with their size, the key files that stay out, the rules that AW does not use, and the computers that get the files. The preview SHALL change nothing in the folder and SHALL start no sync. The person SHALL be able to get the preview for rules that are not in `.awignore` yet.

#### Scenario: Preview only
- **WHEN** the person asks for the preview of a folder with 120 files, of which 20 are ignored
- **THEN** AW shows 100 files, and the folder has no `.stfolder` and no `.stignore`

### Requirement: Ignore rules from the person
AW SHALL let a person change the rules of `.awignore` when they link a folder, and later for a linked folder on each computer. AW SHALL write only `.awignore`, and SHALL NOT change `.gitignore`. At a link, AW SHALL write the rules before the first scan. When the link fails, `.awignore` SHALL have its old text, or SHALL NOT exist when it did not exist before. When `.awignore` changed after the person got its text, AW SHALL refuse the write and SHALL keep the file. AW SHALL refuse the write when the folder is missing, and SHALL make no folder.

#### Scenario: Rules at the link
- **WHEN** the person links `team-notes` with the rule `/recordings/`
- **THEN** `team-notes/.awignore` has `/recordings/`, and no other computer gets a file of `recordings` at any time

#### Scenario: Link that fails
- **WHEN** the person links a folder with a new rule, and the name is in use
- **THEN** the folder has no `.awignore`

#### Scenario: Newer text
- **WHEN** an agent changes `.awignore` while the person edits the rules, and the person then saves
- **THEN** AW refuses the write, and `.awignore` has the text of the agent

### Requirement: Sync of a linked folder
AW SHALL sync a linked folder in both directions between the computers of the workspace, and SHALL NOT share it with a phone. A conflict SHALL follow the priority rule of the shared files when 2 computers share the folder. AW SHALL keep the losing version in `sync-versions` and SHALL leave no conflict copy in the folder. When the author of a version is not known, the newer version SHALL stay. AW SHALL NOT change a conflict copy that no device of the workspace made. A task SHALL NOT wait for the sync of a linked folder.

#### Scenario: Edit on the remote computer
- **WHEN** an agent on `ubuntu-01` edits a file of the linked folder
- **THEN** the file on `macbook-pro` has the edit, in the original folder

#### Scenario: Conflict
- **WHEN** both computers change `plan.md` while they are offline, and then connect
- **THEN** each computer has the version of the device with the higher priority, and one computer or more has the other version in `sync-versions`

### Requirement: State of a linked folder
Each computer SHALL write the state of each linked folder to its `health.yaml`: the id, the name, the state (`synced`, `syncing`, `missing`, `paused`, `error` or `off`) and the copies of ignored files. The state SHALL have no absolute path.

#### Scenario: State of another computer
- **WHEN** `ubuntu-01` still gets files
- **THEN** `macbook-pro` shows "Syncing" for `ubuntu-01`

### Requirement: Copies of ignored files
When a rule ignores a file that synced before, a computer that did not link the folder SHALL count this file as a copy, and SHALL give at most 20 of these paths in its state. A file that never synced, that changed on this computer after the sync, or that the index of no other computer has, SHALL NOT count. While no connected computer confirms a copy, AW SHALL look again at each heartbeat. "Delete copies" SHALL move these copies to `sync-versions` on each computer that did not link the folder, one time for each request. The folder SHALL then be "synced" on each computer, also when a rule ignores a whole subfolder. It SHALL NOT delete a file on the computer that linked the folder. When a later rule includes the file again, the file SHALL come back from the other computer, and no delete SHALL be sent.

#### Scenario: The only version
- **WHEN** the person gives the folder a new path that does not have `big/one.md`, with the rule `/big/`, and then selects "Delete copies"
- **THEN** `ubuntu-01` has `big/one.md` in `sync-versions`

#### Scenario: Delete the copies
- **WHEN** `private.md` synced to `ubuntu-01`, `.awignore` then gets `private.md`, and the person selects "Delete copies"
- **THEN** `ubuntu-01` has no `private.md`, and `macbook-pro` still has it

#### Scenario: Local build files
- **WHEN** an agent on `ubuntu-01` made `node_modules` in the linked folder, and the person selects "Delete copies"
- **THEN** `node_modules` stays on `ubuntu-01`

### Requirement: Unlink
Unlink SHALL delete the card and stop the sync on each computer. It SHALL keep each file of the folder on each computer, and SHALL remove `.stfolder` and the `.stignore` of AW. A workspace folder that is missing SHALL NOT count as an unlink. An Undo of the unlink SHALL sync the folder again at the same path.

#### Scenario: Unlink keeps the files
- **WHEN** the person unlinks `team-notes`
- **THEN** both computers keep all files, and a later edit on one computer does not reach the other

