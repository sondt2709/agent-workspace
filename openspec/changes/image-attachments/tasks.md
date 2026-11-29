## 1. Before evidence and docs

- [ ] 1.1 Capture the current New task, message box and Inbox ask on the desktop and the phone (screenshots in `.claude/evidences/image-attachments/before/`)
- [x] 1.2 Update `docs/phase-1.md` (3.1 file layout `tasks/inbox/artifacts/`, 3.3 the `attachments` field, the delivery wait, the phone ignore lines, the read rules)
- [x] 1.3 Update `docs/design.md` (the attachment box, the thumbnails, the image viewer) and `docs/prd.md` (new requirement for images in messages)

## 2. Schema, files and contracts

- [x] 2.1 Test first: `attachments` in `task.created`, `message.sent`, `message.human`, `inbox.ask`; old events parse; a path outside `artifacts/`, a sixth record, a size over 2.5 MiB and an unknown type fail
- [x] 2.2 Add `attachment`, `MAX_ATTACHMENT_BYTES`, `MAX_ATTACHMENTS` and the field to `shared/schema`
- [x] 2.3 Test first, then add the ownership rule `inbox-artifact` (`tasks/inbox/artifacts/<device>/<name>`) and its redaction in `shared/core`
- [x] 2.4 Run `pnpm schema:generate`; check `contracts/schemas`, `contracts/samples` and the Kotlin classes

## 3. awd

- [x] 3.1 Test first: the route `POST /v1/workspaces/:ws/attachments` (200, 413 over 2.5 MiB, 400 wrong magic bytes, 400 unknown type, person caller only, upload removed after 1 h with the fake clock)
- [x] 3.2 Implement the upload store in `daemon/src/service/` and the route; body limit 2.5 MiB on this route only
- [x] 3.3 Test first, then `createTask`, `sendMessage` and `askCard` take upload ids, move the files and write the records; an unknown id gives 400 and no event
- [x] 3.4 Update `shared/client` bodies and calls; run `pnpm api:generate` and check `contracts/openapi.yaml`
- [x] 3.5 Test first: delivery waits for a missing file, checks the sha256, adds `[AW image <path>]` lines, and after 10 min writes the comment and delivers; `message.human` copies the records
- [x] 3.6 Implement the wait in `daemon/src/sessions/manager.ts` (messages and the first input) and in `daemon/src/inbox/collector.ts` (asks)
- [x] 3.7 Test first, then add the read rules: task artifacts in `sessionSettings` of agent-claude, the Inbox artifacts folder in the read folders of the Inbox session

## 4. Desktop

- [ ] 4.1 Test first: `downscale` (a small file unchanged, a large file to at most 2.5 MiB and 4096 px, an input over 50 MiB refused) and the box rules (type, 5 images)
- [ ] 4.2 Add main calls `uploadAttachment` and `taskImage` (read-only, only `artifacts/`, 4 types, 2.5 MiB) with tests, and the channel types
- [ ] 4.3 Add `AttachmentBox` (drop outline, paste, "Attach", chips with remove) and use it in `NewTaskDialog`, `Composer` and the Inbox `Ask`
- [ ] 4.4 Add `AttachmentThumbs` (at most 160 × 120 px) and `ImageViewer` (at most 90 vw × 85 vh, Esc closes) in the thread and the Inbox chat
- [ ] 4.5 Component tests for drop, paste, Attach, remove, thumbnail and viewer

## 5. Android

- [ ] 5.1 Test first (JVM): `EngineSetup` ignore lines for the own artifacts folders; `ARTIFACT_PATH` accepts the Inbox path
- [ ] 5.2 Test first (JVM): `PhoneActions` writes the image files and the records for create, message and ask; the downscale size rule; the 5 image limit
- [ ] 5.3 Implement the control code: the attachment list state, the downscale, the writes, the attachments in `ArtifactList` for Download
- [ ] 5.4 Add the "Attach" icon button with the photo picker, the chips, the thumbnails (96 dp), the placeholder with "Download" and the full-screen viewer in New task, the task screen and the Inbox card
- [ ] 5.5 Add JVM screenshot tests for the button height in the message row (`ControlHeightTest`) and a thread with thumbnails (`ScrollBackTest`)

## 6. Verify

- [ ] 6.1 Run `task check`
- [ ] 6.2 Desktop on the NUC (awd + fake agent + Electron in Xvfb): drop, paste and Attach in the 3 boxes, thumbnail, viewer; the fake agent pane shows the `[AW image]` lines; screenshots and a video
- [ ] 6.3 Phone on an own emulator, paired as Pixel 9: pick an image in the 3 boxes, see it sync to awd and reach the fake agent; image of the desktop shows "Download"; `android layout` heights and a scroll up in small steps; screenshots
- [ ] 6.4 One real Claude Code run with haiku: a message with an image; the agent describes the image with no permission dialog
- [ ] 6.5 Run `task leakcheck` and read the full diff of each non-code file
