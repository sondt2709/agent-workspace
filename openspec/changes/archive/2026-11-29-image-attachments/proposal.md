## Why

A person can send only text to an agent. A screenshot of a bug or a photo of a sketch explains more than text. People asked to attach images to a new task, a task message and an Inbox "Ask the agent" message, from the desktop and from the phone.

## What Changes

- **Attach images.** New task, the task message box and the Inbox "Ask the agent" box accept images. Types: PNG, JPEG, WebP, GIF. At most 5 images in one message.
- **Desktop.** A person drops an image on the box, pastes it, or clicks "Attach" (the non-drag way, NFR-05).
- **Phone.** "Attach" opens the Android photo picker. It needs no permission. The picker removes the location data.
- **Downscale.** The app makes each image larger than 2.5 MiB smaller before it sends it, with no question. awd refuses an image larger than 2.5 MiB.
- **Files.** An image goes to `tasks/<task>/artifacts/<device>/<name>`. An Inbox image goes to `tasks/inbox/artifacts/<device>/<name>` (new owned path). The phone now sends its own artifacts folder; it gets the images of other devices only on request (SYN-12).
- **Events.** `task.created`, `message.sent`, `message.human` and `inbox.ask` get the optional field `attachments: [{path, size, sha256, type}]`. Old readers ignore it.
- **Local API.** New route `POST /v1/workspaces/:ws/attachments` (raw image body). `createTask`, `sendMessage` and `askCard` take `attachments`.
- **Delivery.** awd sends a message to the agent only when each image is on the session device with the same sha256. It adds one line `[AW image <absolute path>]` for each image. After 10 min with a missing image, awd writes a comment with the cause and sends the text with the lines it has.
- **Agent read rule.** Each task session gets `Read(//<tasks>/<task>/artifacts/**)`. The Inbox session gets `Read(//<tasks>/inbox/artifacts/**)`. The agent reads the image with no permission dialog.
- **Show.** The thread and the Inbox chat show a thumbnail of each image (at most 160 × 120 px on the desktop, 96 dp on the phone). A click opens the image large in the app. On the phone, an image of another device shows "Download" first.
- **Docs.** `docs/phase-1.md` (files, events, delivery), `docs/design.md` (the attachment box and the viewer), `docs/prd.md` (new requirement).

## Capabilities

### New Capabilities
- `image-attachments`: the attachment of images to a new task, a task message and an Inbox ask; the limits, the downscale, the files, the delivery to the agent and the read rule.

### Modified Capabilities
- `workspace-schemas`: the `attachments` field in 4 events.
- `workspace-files`: the owned path `tasks/inbox/artifacts/<device>/<name>`.
- `local-api`: the attachment route; `attachments` in the create, message and ask bodies.
- `desktop-app`: drop, paste and Attach in the 3 boxes; thumbnails and the image viewer.
- `android-app`: Attach with the photo picker in the 3 boxes; thumbnails, Download and the image viewer.
- `android-sync-engine`: the phone sends its own artifacts folders.
- `inbox-triage`: the ask line has the image lines; the read rule of the Inbox session.

## Impact

- Code: `shared/schema`, `shared/core` (ownership), `shared/client`, `daemon` (API, service, sessions, inbox), `plugins/agent-claude`, `desktop` (main, preload, renderer), `android` (control, engine, app).
- Contracts: generated schemas, samples, Kotlin classes, `contracts/openapi.yaml`.
- No new dependency, service or data store. No migration: the field is optional.
