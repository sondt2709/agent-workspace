## Context

The knowledge store reads and hashes each file of `knowledge/` at each list, keeps each version in its history, and lists each file in the session context. This is correct for some hundred notes. In a test with 2,087 text files (81 MB), a list took 0.7 s and 1,703 files were not in the context.

A symbolic link in `knowledge/` is no solution. The store refuses links (a security rule), and the engine syncs only the link, not its files.

The transport knows 3 folder kinds for each workspace. Each has a fixed path in the workspace folder.

## Goals / Non-Goals

**Goals:**
- A person links one or many folders of any size and any layout.
- An agent on each computer knows the path of the folder on its own computer.
- Nothing leaves the computer before the ignore rules apply.
- The card can describe later types: a link, a file, a synced document, the memory of an agent.

**Non-Goals:**
- The "Add" button for text, files and links. Page copies, Google Drive and agent memory.
- Ignore files in subfolders.
- The files of a linked folder on the phone. Link and unlink on the phone.
- Undo, history and approval in AW for the files of a linked folder.
- A change of paths inside the files.

## Decisions

1. **A card for each item.** The card is `shared/<slug>.md` or `projects/<project>/<slug>.md` with `type: folder`, `id` (UUIDv7), `name`, `description` and the optional `start`. It is a normal knowledge file: history, Undo, search, approval and sync work with no new code. The front matter reader keeps unknown fields, so an older awd reads it. Alternative: a new file kind `knowledge/linked/<id>.yaml`. Rejected: it needs its own history, sync rule and Undo.
2. **The path is local.** `config.yaml` gets `linked_folders.<workspace>.<id>` with `path`, `origin` (this computer linked the folder) and `cleaned`. A home path is personal data and is correct on one computer only. The entry stays after an unlink, so an Undo of the unlink finds the folder again.
3. **The default path is outside the workspace folder.** `<workspace folder>-linked/<name>`, or `<name>-aw1` when that folder has files. A session cannot work inside a workspace folder, and it can work here. AW makes the folder only once. When it goes away later, AW pauses its sync, so that no delete goes to the other computers. The engine makes each path again at its start, so an empty folder with no engine marker counts as missing too. A new path starts with an empty index, so a file that is not there comes from the other computers.
4. **One engine folder for each linked folder**, with the id `aw-<workspace>-linked-<id>`. It is `sendreceive`, for computers only, with the 10 old versions that the other folders have.
5. **The ignore rules apply before the first scan.** The transport adds the folder paused, writes the rules, then starts it. A test with the real engine shows that no index entry exists before the rules. Each linked folder is paused at an engine start too, because an ignore file can change while awd is stopped.
6. **AW translates the ignore rules.** The engine uses the first matching rule, git uses the last one. The engine also applies a `!` rule to all files of a folder. A test showed 3 leaks with a simple reversed list:

   | Rules | git | Engine, reversed list |
   |---|---|---|
   | `.env*`, `!/config` | keeps `config/.env` out | syncs it |
   | `*`, `!*/`, `!*.md` | keeps `a/b.bin` out | syncs it |
   | `secrets/`, `!*.md` | keeps `secrets/n.md` out | syncs it |

   So the translation adds guard rules before each `!` rule. When AW cannot translate a `!` rule exactly, it does not use the rule, and it shows the line. The file then stays out. One case has no message: with `lib*` and `!lib`, AW keeps out the folder `lib/lib`, and git includes it. The engine has no rule for this difference. A test compares the result with real git for many generated rule sets. Rules have no letter case, because the engine on macOS ignores case and the engine on Linux does not. Alternative: the npm package `ignore`. Rejected: it gives the git result for AW, but the engine still needs a list in its own format, and the two results would differ.
7. **The order of the rules**, a later group wins: `.gitignore`, the default rules, `.awignore`. So a `.gitignore` never includes a key file, and only `.awignore` does. `.git`, the temporary files of AW and the two ignore files are fixed: `.git` never syncs, and the ignore files always sync.
8. **One matcher.** The preview, the search and the check of the copies use the translated rules. So the preview shows what the engine sends. A walk skips each ignored folder when no `!` rule can include a file in it.
9. **Refused folders:** a folder that does not exist or that AW cannot write, a symbolic link, the user home or a folder that holds it, a folder in the state folder, in a workspace folder or in another linked folder (or one that holds them), a git repository with a remote, a git worktree, and a folder of another Syncthing (`.stfolder` or a `.stignore` that AW did not write). Code goes through git, not through AW sync.
10. **A conflict** follows the priority rule of the other folders. The losing version goes to `sync-versions/<folder id>/`, where the engine also keeps the old versions. With 3 or more computers, the author of a copy is often not known. The newer version then stays. The write journal does not record linked folders: it reads each changed file, and a linked file can have some hundred MB. AW leaves a conflict copy of another Syncthing.
11. **Copies of ignored files.** A new rule does not delete a file that synced before. The engine keeps its index entry with `ignored`. A file that never synced has no entry. So a computer that is not the origin can name its copies: ignored now, present on disk and unchanged since the sync, with an index entry, and the index of another computer has the same version. A file that an agent changed or that never reached another computer is no copy. An ignored entry does not prove that the other computer has the file: after a new path, its engine takes the entry and not the file. So "Delete copies" moves each copy to `sync-versions`, where the engine also keeps each deleted file, and AW never deletes the only version. AW then deletes an empty subfolder only when the engine ignores it too. The rule `/docs/` ignores the files in `docs`, not `docs`, and a delete of `docs` is an error on the computer that has the files. "Delete copies" writes `clean: <time>` into the card. Each computer that is not the origin then does this once. Only a connected computer confirms a copy, so AW looks again at each heartbeat while a copy waits for this. The origin never deletes a file. When a later rule includes the file again, the engine gets it again from the origin and sends no delete.
12. **The state is in `health.yaml`.** Each computer writes the id, the name, the state and the copies of each linked folder. The desktop app and the phone show it for each computer. It has no absolute path.
13. **A task does not wait for a linked folder.** The first sync can take hours. The context line says "still syncing".
14. **The search reads the files.** It walks the folder with the matcher, and reads text files of at most 1 MiB. No index: a test with 2,087 files took 0.5 s. A result has the path in the folder and the absolute path on this computer.
15. **Read access.** A session gets a read rule for each linked folder of its scope, as it has for the artifacts. AW adds no write rule.
16. **Link, edit, unlink, path, clean and ignore are actions of a person** (the default access of a write route). An agent can edit the description of a card with the current approval rules.
17. **The person changes the ignore rules in the app.** The preview takes the text of the field in place of `.awignore`, so the folder does not change before "Add" or "Save". The app edits the text of `.awignore` and has no list of its own: the file stays the only source, and an editor or an agent can change it too. A write has the hash of the text that it changes, so it never replaces newer rules. awd makes the rule of a folder (`/docs/`, with a backslash before a special character), because it also reads the rules. Alternative: a list of check boxes for each file and folder. Rejected: it cannot show patterns such as `*.mp4`, and it needs a second format.
18. **One "Edit" for each field.** The dialog, the route and the command change the card, the path of this computer and `.awignore` in one request. AW checks each field first, and puts `.awignore` back when a later step fails. Alternative: a button for each of them. Rejected by the product owner: a person looks for one place. The id of the folder stays, so each computer keeps its path and its engine folder. A new name is for the text and for a computer that has no path yet. The file name of the card stays. A request has only the changed fields, so an edit of another field on another computer stays. A change of the project moves the card: AW writes the new card first, then deletes the old one. Another computer can get the delete first. It then stops the sync for a short time, keeps the files and its path, and starts again with the new card. Alternative: unlink and link again. Rejected: each computer gets a new id and a second copy of the files.
19. **AW checks the start file.** An agent reads this file first, so a wrong name is an error at "Add" and "Save". The check reads the real names in each folder, because macOS accepts a wrong letter case and Linux does not. AW checks only a start file that the person gives, and only on a computer that has all files.

## Risks / Trade-offs

- [A linked folder can hold secrets in its text files, and AW does not redact them] → Key files stay out by default. The preview comes before the link. The confirmation names the computers that get the files.
- [A delete on one computer deletes the file on each computer] → Each other computer keeps 10 old versions. The desktop view says that sync is not a backup.
- [Agents can edit the files with no approval] → The person selects the folder. The files are not rules of AW.
- [`*.key` is also the file type of Keynote] → The preview lists the key files that stay out. `.awignore` includes them again.
- [A large folder uses the disk of each computer] → The preview shows the size.
- [The unlink arrives while a file still syncs] → The files that arrived stay. No file is deleted.
- [The person gives new rules and an empty folder in one "Save"] → The rules of the other computer arrive later and are a conflict. It follows decision 10, and the losing text stays in `sync-versions`.
- [The card moves, and the delete of the old card fails] → AW deletes the new card again and shows the error.
- [A linked folder makes "Sync now" longer] → "Sync now" keeps its time limit and names what is not synced.

## Migration Plan

1. Update each computer. No file changes.
2. To go back, unlink each folder first. An older awd does not remove the engine folder of a linked folder.
