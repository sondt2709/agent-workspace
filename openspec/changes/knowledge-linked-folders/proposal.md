## Why

People keep notes, decisions and documents in folders on their own computer. The agents of a workspace cannot use such a folder, and an agent on a remote computer does not have its files. A person can now add a folder as knowledge, and AW syncs it to the other computers.

## What Changes

**Items**
- One card for each knowledge item. A card is a Markdown file with front matter in the `knowledge` folder. The new `type: folder` describes a linked folder. Current files need no change.
- A card belongs to all projects of the workspace (`shared/`) or to one project (`projects/<project>/`), as each knowledge file does.
- The card has an id and no path. Each computer keeps its own path of the folder in `~/.aw/config.yaml`, which does not sync.

**Linked folders**
- A person links a folder that exists. AW leaves the files where they are, and syncs them in both directions between the computers of the workspace.
- Another computer gets the folder at `<workspace folder>-linked/<name>`. The person can change this path.
- AW obeys the `.gitignore` and `.awignore` files at the top of the folder. It keeps out `node_modules` and key files by default, and never syncs `.git`.
- Before the link, AW shows the number of files, the size, the largest subfolders and the key files that stay out.
- When a new rule ignores files that synced before, AW shows the copies on the other computers. The person decides if AW deletes them.
- The person can change the name, the description, the start file and the projects of a linked folder later. No file moves.
- Unlink stops the sync and keeps all files.

**Agents**
- The session context has one line for each linked folder: the description, the path on this computer, the start file and the sync state.
- `aw kb search` also finds text in linked folders.
- The context lists the items of people before the learned items, and the newest learned items first. Before, a long list dropped the newest items.

**Apps**
- Desktop: add, status, edit, path, delete copies and unlink. Phone: the list and the status.

## Capabilities

### New Capabilities
- `linked-folders`: the card of a folder, the path on each computer, the ignore rules, the sync, the status, the copies of ignored files and the unlink.

### Modified Capabilities
- `knowledge-store`: the order of the session context, the line of a linked folder, and the search in linked folders.
- `sync-transport`: engine folders for linked folders, with ignore rules before the first scan.
- `local-api`: the routes of linked folders.
- `aw-cli`: `aw kb link`, `folders`, `edit`, `set-path`, `clean` and `unlink`.
- `desktop-knowledge`: "Add folder" and the view of a linked folder.
- `android-app`: the linked folders on the Devices screen.
- `workspace-schemas`: the linked folders in `health.yaml`.

## Impact

- `shared/core` (ignore rules, folder walk), `shared/schema` (health), `shared/plugin-api`, `shared/client`.
- `plugins/kb-files` (card, context, search), `plugins/sync-syncthing` (folder kind, conflict copies).
- `daemon` (service, API, CLI, session context), `desktop`, `android`.
- `docs/decisions/2026-12-31-linked-folders.md`. It adds exceptions to the device sync decision and to the knowledge approval rules.
- The sync engine writes `.stfolder` and `.stignore` into a linked folder. AW removes both at unlink.
- No new dependency. No data migration.
- An older awd shows the card as a normal knowledge file and does not sync the folder.
