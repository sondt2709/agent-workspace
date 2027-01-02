## 1. Ignore rules

- [x] 1.1 Write the translation of `.gitignore` and `.awignore`, the matcher and the folder walk in `shared/core/src/ignore/`.
- [x] 1.2 Compare the matcher with real git for the common rule sets and for generated rule sets. Prove that no file that git ignores is included.
- [x] 1.3 Compare the matcher with the real engine for the same rules.

## 2. Sync transport

- [x] 2.1 Add the folder kind `linked` to `SyncFolderKind`, `FolderSpec`, the ids, `pauseMissingFolders`, the peer rule and the status.
- [x] 2.2 Add a new linked folder paused, write the rules, then start it. Remove `.stignore` of AW at the unlink.
- [x] 2.3 Resolve the conflict copies of a linked folder. Keep the losing version in `sync-versions`.
- [x] 2.4 Give the copies of ignored files from the engine index.
- [x] 2.5 Test with 2 real engines: rules before the scan, edit, delete, conflict, missing path, restart, removal, and a file that is deleted as a copy and then included again.

## 3. Knowledge store

- [x] 3.1 Read and write the card of a folder.
- [x] 3.2 Change the order of the session context, and add the line of a linked folder.
- [x] 3.3 Search in the linked folders outside the operation queue of the store.

## 4. awd and CLI

- [x] 4.1 Add `linked_folders` to `config.yaml` and to `health.yaml`. Generate the schemas, the samples and the Kotlin classes.
- [x] 4.2 Write the linked folder service: folder checks, preview, link, path, clean, unlink, and the reconcile after a change of the cards, of the ignore files or of the folder.
- [x] 4.3 Pause the linked folders while the workspace folder is missing. Remove them when the workspace is removed.
- [x] 4.4 Give the linked folders to the session context, the read rules of a session and the Inbox session.
- [x] 4.5 Add the routes, the client, the CLI commands and the person commands. Generate `contracts/openapi.yaml`.

## 5. Apps

- [x] 5.1 Desktop: "Add folder" with the preview.
- [x] 5.2 Desktop: the view of a linked folder, with the state of each computer, "Change path", "Delete copies" and "Unlink".
- [x] 5.3 Phone: the section "Linked folders" on the Devices screen.
- [x] 5.4 Check the desktop and the phone screens with synthetic data, and take screenshots.
- [x] 5.5 awd and client: the preview for a given rule text, the rule of each large folder, and the write of `.awignore` at the link and later. Generate `contracts/openapi.yaml`.
- [x] 5.6 Desktop: the field "Ignored files" and the buttons "Ignore" in "Add folder", and the dialog "Change ignored files".
- [x] 5.7 awd, client and CLI: `PATCH` of a linked folder and `aw kb edit`, with the check of the start file. It also changes the path and `.awignore`, in place of their own routes. Generate `contracts/openapi.yaml`.
- [x] 5.8 Desktop: the button and the dialog "Edit", in place of "Change path" and "Change ignored files".
- [x] 5.9 Desktop: the info icon shows its explanation after a click.
- [x] 5.10 Sync: "Delete copies" moves each copy to the old versions, and AW looks again for a copy that no computer confirmed.

## 6. Documents and checks

- [x] 6.1 Write `docs/decisions/2026-12-31-linked-folders.md`. Update the documents that describe the folders, the knowledge screens and the commands.
- [x] 6.2 Add an e2e test in Docker with 2 devices: link, edit on both sides, ignore, delete copies, restart, unlink.
- [x] 6.3 Break the code once for each new test group, and see the test fail.
- [x] 6.4 Run `task check`, `task e2e` and `task leakcheck`.
- [x] 6.5 Add the edit of a linked folder to the e2e test, also with the delete of the old card first. Break the code once for each new test. Run the checks of 6.4 again.
