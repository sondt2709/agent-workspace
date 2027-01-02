# Decision: A person links a local folder as knowledge, and AW syncs it to the other computers

| Item | Value |
|---|---|
| Date | 2026-12-31 |
| Status | Accepted by the product owner (the gate of 2026-12-31) |
| Changes | `../phase-1.md` 3.1 and 5; `../architecture.md` 4.1, 4.2, 4.8 and 6; `../design.md` 8.16; `../prd.md` KB-18; openspec change `knowledge-linked-folders` |

## Request
A person has notes, runbooks and documents in a folder on one computer. The agents on the other computers cannot read them. The person asked for these changes:
- Add text, files, folders and links as knowledge, for all projects of a workspace or for one project.
- AW syncs a local folder to the other computers.
- An agent on another computer knows the path of the folder there.
- An ignore file keeps files out, as `.gitignore` does.

## Decision
1. **Each item of knowledge has a card.** A card is a small Markdown file in `knowledge/`. It has the type, the name, the description and the first file to read. The folder of the card selects the scope: `shared/` or `projects/<project>/`. So a later type (a link, a synced document, the memory of an agent) needs no new storage.
2. **A linked folder stays where it is.** AW does not move it into the workspace folder. The card has no path, because a path is correct on one computer only and can have a user name.
3. **Each computer has its own path.** The path is in `~/.aw/config.yaml`. The default on the other computers is `<workspace folder>-linked/<name>`. The person can change it.
4. **The agent gets the path of its own computer.** The session context has one line for each linked folder: the name, the description, the path and the first file. The agent reads the files with its normal tools.
5. **The sync is two-way.** Each linked folder is one more folder of the sync engine, for computers only. The phone shows the state and gets no file.
6. **The ignore rules apply before the first file leaves the computer.** AW reads `.gitignore` and `.awignore` at the top of the folder. `.awignore` has the same syntax and wins. `.git` never syncs.
7. **Key files stay out by default** (`.env*`, `*.pem`, `*.key` and more). Only `.awignore` can include them. The person sees a preview before the link, and can change the rules there. The app edits the text of `.awignore`, so the file is the only source of the rules. AW never changes `.gitignore`.
8. **AW never deletes a file by itself.** A new rule does not delete the copies that synced before. AW shows them, and the person removes them with "Delete copies". Each computer moves them to its old versions, because a copy can be the only version. The computer that linked the folder keeps its files.
9. **A missing folder is not a delete.** AW pauses the sync of the folder until it comes back, or until the person gives a new path. "Unlink" stops the sync and keeps the files on each computer.
10. **Only a person links, edits in the app, unlinks or deletes copies.** An agent can edit the description in the card with the normal approval rules.
11. **A person can correct each field later.** "Edit" is one dialog for the name, the description, the start file, the projects, the folder on this computer and the ignored files. The id stays, so no computer moves or copies a file. AW checks that the start file is in the folder and syncs.
12. **Code syncs through git.** AW refuses a git repository with a remote, a git worktree, a folder in a workspace folder and a folder of another Syncthing.

## Reasons
- A symbolic link in `knowledge/` does not work. The sync engine syncs the link, not its files, and the knowledge store refuses links for security.
- A copy of the folder in `knowledge/` does not work for a large folder. The knowledge store keeps each version of each file and lists each file in the session context.
- The sync engine and git read ignore rules in a different order. So AW translates the rules, and a test compares the result with git.

## Later
- The button "Add" for text, files and links.
- The content of a web page or of a Google document as synced text.
- The memory of an agent as knowledge, so a person can change the computer and keep it.
- Ignore files in subfolders.
