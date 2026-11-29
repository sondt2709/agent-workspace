## ADDED Requirements

### Requirement: Attachment upload
`POST /v1/workspaces/:ws/attachments` SHALL take the raw bytes of one image with its `Content-Type` and the query `name`. It SHALL refuse a body over 2.5 MiB (413), a type that is not one of the 4 image types, or bytes whose magic bytes do not match the type (400). It SHALL keep the bytes in `<AW_HOME>/uploads/` and return `{upload, size, sha256, type}`. It SHALL remove an upload that is older than 1 h. Only a person caller SHALL use it.

#### Scenario: Upload a PNG
- **WHEN** the desktop posts 300 KiB of PNG bytes with `Content-Type: image/png` and `name=screen.png`
- **THEN** awd returns 200 with an upload id, the size 307200 and the sha256

#### Scenario: Text sent as an image
- **WHEN** a client posts text bytes with `Content-Type: image/png`
- **THEN** awd returns 400 "Not a PNG image"

### Requirement: Attachments in create, message and ask
The bodies of create task, send message and Inbox ask SHALL take `attachments`: at most 5 upload ids. The service SHALL move each upload into the owner folder and write the records in the event. An unknown or expired upload id SHALL give 400 and write no event.

#### Scenario: Message with an upload
- **WHEN** the desktop sends a message to AW-3 with one upload id
- **THEN** the file is in `tasks/<AW-3 id>/artifacts/<device>/`, and `message.sent` has its record
