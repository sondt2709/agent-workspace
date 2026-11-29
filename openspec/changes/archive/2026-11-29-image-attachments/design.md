## Context

- A person sends only text. `task.created.first_message`, `message.sent.text` and `inbox.ask.text` are strings.
- awd delivers a message to the agent as pasted text (`daemon/src/sessions/manager.ts` `#deliver`). The Inbox collector sends one line per ask (`daemon/src/inbox/collector.ts`).
- Binary files exist only as agent artifacts: `tasks/<task>/artifacts/<device>/<name>`, one writer per folder (`shared/core/src/files/ownership.ts` rule `task-artifact`).
- The phone writes only its own files. It ignores `/*/artifacts` and gets an artifact only on request (`android/engine/.../EngineSetup.kt`, SYN-12). Syncthing does not send an ignored local file either.
- The desktop renderer talks only to main (`window.aw.call`). The CSP allows `img-src 'self' data:`.
- The local API has a body limit of 1 MiB (`daemon/src/api/app.ts`).
- Claude Code reads an image file with its Read tool. A read outside the session folder needs an allow rule (`plugins/agent-claude/src/claude.ts`; the Inbox session already uses `Read(//<dir>/**)` rules).

## Goals / Non-Goals

**Goals:**
- Images in New task, the task message box and the Inbox "Ask the agent" box, on the desktop and the phone.
- The agent sees each image of a message, also when the phone sent it and the session runs on another device.
- The phone keeps its rule: large files of other devices only on request.

**Non-Goals:**
- Images in the Inbox reply to the source chat (each chat connector needs its own upload).
- Other file types (PDF, logs). The design allows them later.
- Camera capture on the phone. The photo picker only.
- Edit or remove an image after the send.

## Decisions

### D1. One attachment record in 4 events
`attachments: [{path, size, sha256, type}]`, optional, at most 5. `path` is relative to the owner folder: the task folder (`artifacts/<device>/<name>`) or the Inbox folder `tasks/inbox/` (`artifacts/<device>/<name>`). `type` is `image/png`, `image/jpeg`, `image/webp` or `image/gif`. The events are `task.created`, `message.sent`, `message.human` (the session device copies it from `message.sent` or `task.created`) and `inbox.ask`.
- Alternative: a separate `artifact.added` by the person for each image. Rejected: the thread would show each image twice, and the message would not name its images.

### D2. Staged upload on the desktop, direct write on the phone
- Desktop: the renderer reads the bytes, downscales them, and sends them to main. Main posts them to `POST /v1/workspaces/:ws/attachments` (raw body, `Content-Type` of the image, body limit 2.5 MiB on this route only). awd checks the magic bytes and the size. It keeps the bytes in `<AW_HOME>/uploads/<upload id>` (not synced) and returns `{upload, size, sha256, type}`. `createTask`, `sendMessage` and `askCard` take `attachments: [<upload id>]`. The service moves each upload into the owner folder through `shared/core` `files`, then writes the event with the records. Uploads older than 1 h are removed at the next check.
- Phone: `PhoneActions` writes the image into `artifacts/<phone>/` of the task or of the Inbox through the file layer, then writes the event. No HTTP: the phone has no awd.
- Alternative: base64 in the JSON body. Rejected: 33 % larger, and a new task has no task id before `createTask`, so the client cannot name the folder.

### D3. Downscale in the app, a hard limit in awd
`MAX_ATTACHMENT_BYTES = 2.5 MiB` (2,621,440) in `shared/schema`. `@aw/client/attachments` and the Kotlin `AttachmentRules` keep the same value, and a test of each compares it with `shared/schema` or `contracts/schemas/event.v1.schema.json`. The desktop renderer cannot load `@aw/schema` at run time.
1. The app accepts an input file up to 50 MiB. A larger file shows "Image too large".
2. An image of 2.5 MiB or less is sent as it is.
3. A larger image is decoded, scaled to a long side of at most 4096 px, and encoded as JPEG at quality 0.85. While the result is larger than the limit, the app scales it by 0.8 again. Alpha becomes a white background. An animated GIF keeps only its first frame.
- Desktop: `createImageBitmap` and `OffscreenCanvas.convertToBlob`. Phone: `ImageDecoder` with a target size, then `Bitmap.compress(JPEG)`. No new library.
- The awd limit protects against an old or wrong client. awd never resizes.

### D4. The phone sends its own artifacts folders
`EngineSetup` puts `!/*/artifacts/<phone>` and `!/inbox/artifacts/<phone>` before `/*/artifacts`. The download requests stay as they are. `ARTIFACT_PATH` also accepts `inbox/artifacts/<device>/<name>`.

### D5. Delivery waits for the files
Before awd delivers a message, starts a session with a first message, or sends an Inbox ask, it checks each attachment: the file exists in the owner folder and its sha256 matches. When a file is missing, the item stays in the queue and awd checks again at the next pass and at each disk event of the engine. After 10 min (clock module, from the first time this device saw the item) awd writes `comment.added` "Image <name> did not arrive from <device>" and delivers the text with the files it has. The text gets one line per image after the message text:
```
[AW image /<workspace>/tasks/<task>/artifacts/pixel-9/screen.jpg]
```
The Inbox ask line keeps its one-line form and adds ` [AW image <path>]` for each image.
- Alternative: copy the image into the session folder. Rejected: it changes the git worktree of the person.

### D6. Read rules
`sessionSettings` adds `Read(//<workspace>/tasks/<task>/artifacts/**)` to the allow rules of each task session. The Inbox session adds `<workspace>/tasks/inbox/artifacts` to its read folders. The rules allow reads only. The session folder of the task stays the only write folder.

### D7. Show and enlarge
- Desktop: a shared `AttachmentBox` component wraps the text field of the 3 boxes: a drop zone (outline on drag over), paste of image data, and an icon button "Attach" (`<input type="file" accept>`). It shows the chosen images as chips with a thumbnail and a remove icon.
- Desktop thread and Inbox chat: `AttachmentThumbs` shows each image at most 160 × 120 px, `object-fit: contain`. Main gives the bytes as a data URL through the read-only call `taskImage` (only paths under `artifacts/`, only the 4 types, at most 2.5 MiB). A click opens `ImageViewer`, a dialog with the image at most 90 vw × 85 vh, closed by Esc or a click outside.
- Phone: "Attach" icon button next to Send (36 dp row height). Chips above the field. Thumbnails at most 96 dp. An image of another device that is not local shows a placeholder with "Download". A tap on a local image opens a full-screen viewer in the app.

## Risks / Trade-offs

- [A phone image arrives after its message] → D5 waits up to 10 min, then a comment names the missing file.
- [A large photo fills the disk of each device] → 2.5 MiB limit, 5 images per message.
- [The read rule allows the agent to read other images of the task] → It is the same task. Other tasks stay outside the rule.
- [A JPEG re-encode loses detail in a screenshot] → Only images over 2.5 MiB are re-encoded. A 4096 px long side keeps text readable.
- [An old phone app ignores `attachments`] → It shows the text only. The field is optional.
- [Upload left in `uploads/`] → Removed after 1 h.

## Migration Plan

No data migration. The field is optional. Rollback: revert the PR. Images already written stay in the artifacts folders, and old readers ignore the field.

## Open Questions

None.
