## ADDED Requirements

### Requirement: Attach images on the phone
New task, the task message box and the Inbox "Ask the agent" box SHALL have the icon button "Attach". It SHALL open the Android photo picker for images, with at most 5 items. The app SHALL write each image to its own artifacts folder of the task or of the Inbox, then write the event with the records. The images of another device that are not on the phone SHALL show a placeholder with "Download". A tap on a local image SHALL open a full-screen viewer in the app.

#### Scenario: Pick a photo
- **WHEN** a person taps "Attach" in the message box of AW-3, picks one photo and taps Send
- **THEN** the phone writes `tasks/<AW-3 id>/artifacts/pixel-9/<name>.jpg` and a `message.sent` with its record

#### Scenario: Image of the desktop
- **WHEN** the thread of AW-3 has an image of macbook-pro that the phone does not have
- **THEN** the thumbnail place shows "Download", and a tap requests the file
