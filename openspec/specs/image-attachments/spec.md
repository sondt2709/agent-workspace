# image-attachments Specification

## Purpose
A person attaches images to a new task, a task message and an Inbox ask from the desktop and the phone. The agent reads each image from its `[AW image <path>]` line.
## Requirements
### Requirement: Images in a new task, a task message and an Inbox ask
A person SHALL attach images to New task, to the task message box and to the Inbox "Ask the agent" box, on the desktop and on the phone. The types SHALL be PNG, JPEG, WebP and GIF. A message SHALL have at most 5 images. A message with images and no text SHALL be allowed in the task message box. The Inbox ask and New task SHALL keep their text rules.

#### Scenario: Task message with an image
- **WHEN** a person adds `screen.png` to the message box of AW-3 and sends "Fix this layout"
- **THEN** the `message.sent` of AW-3 has the text and one attachment `{path: "artifacts/macbook-pro/screen.png", type: "image/png"}`

#### Scenario: Sixth image
- **WHEN** a person adds a sixth image to one message
- **THEN** the box refuses it and shows "At most 5 images"

#### Scenario: Wrong type
- **WHEN** a person drops `notes.pdf` on the message box
- **THEN** the box refuses it and shows "Only PNG, JPEG, WebP or GIF images"

### Requirement: Downscale before the send
The desktop app and the phone app SHALL make each image larger than 2.5 MiB (2,621,440 bytes) smaller before the send, with no question to the person. They SHALL scale the image to a long side of at most 4096 px and encode it as JPEG; they SHALL scale it again by 0.8 until it is at most 2.5 MiB. An input file larger than 50 MiB SHALL be refused with "Image too large". awd SHALL refuse an attachment larger than 2.5 MiB.

#### Scenario: Large photo
- **WHEN** a person attaches a 9 MiB JPEG of 6000 × 4000 px
- **THEN** the app sends a JPEG of at most 2.5 MiB and at most 4096 px on the long side, and shows no dialog

#### Scenario: Small screenshot
- **WHEN** a person attaches a 400 KiB PNG
- **THEN** the app sends the same bytes

### Requirement: Image files
An image of a task SHALL be written to `tasks/<task>/artifacts/<device>/<name>` and an image of an Inbox ask to `tasks/inbox/artifacts/<device>/<name>`, where `<device>` is the device of the person. A name that exists SHALL get the prefix `<n>-`. The event SHALL have the size and the sha256 of the written bytes.

#### Scenario: Two pasted images
- **WHEN** a person pastes 2 images named `image.png` into one message
- **THEN** the files are `artifacts/macbook-pro/image.png` and `artifacts/macbook-pro/2-image.png`

### Requirement: Delivery of the images to the agent
awd SHALL deliver a message, start a session with a first message, or send an Inbox ask only when each attachment file is on the session device with the sha256 of its record. The text SHALL get one line `[AW image <absolute path>]` per image. When a file is still missing 10 min after this device first saw the item, awd SHALL write a comment "Image <name> did not arrive from <device>" and deliver the text with the images that it has.

#### Scenario: Phone image arrives late
- **WHEN** the phone Pixel 9 sends a message with `photo.jpg` and the log syncs to macbook-pro before the image
- **THEN** awd on macbook-pro waits, and delivers the message with `[AW image /<workspace>/tasks/<task>/artifacts/pixel-9/photo.jpg]` after the file arrives

#### Scenario: Image never arrives
- **WHEN** the image of a phone message is still missing after 10 min
- **THEN** the task gets the comment "Image photo.jpg did not arrive from pixel-9", and the agent gets the text

### Requirement: Agent read rule for images
The settings of each task session SHALL allow `Read` of `<workspace>/tasks/<task>/artifacts/**`. The Inbox session SHALL have `<workspace>/tasks/inbox/artifacts` in its read folders. No rule SHALL allow a write there.

#### Scenario: Agent reads the image
- **WHEN** the agent of AW-3 gets a message with an `[AW image …]` line
- **THEN** it reads the file with its Read tool and no permission dialog opens

### Requirement: Thumbnails and the image viewer
The thread of a task and the Inbox chat SHALL show a thumbnail of each image of a message: at most 160 × 120 px on the desktop and at most 96 dp on the phone, with the aspect ratio kept. A click or a tap on a thumbnail SHALL open the image large in the app: on the desktop at most 90 % of the window width and 85 % of its height, on the phone full screen. Esc, a click outside or Back SHALL close it.

#### Scenario: Enlarge on the desktop
- **WHEN** a person clicks the thumbnail of `screen.png` in the thread of AW-3
- **THEN** a dialog shows the image large, and Esc closes it

