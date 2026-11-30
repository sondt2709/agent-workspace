## ADDED Requirements

### Requirement: Attach images on the desktop
New task, the task message box and the Inbox "Ask the agent" box SHALL accept images by a drop on the box, by a paste, and by the icon button "Attach". During a drag over the box, the box SHALL show an outline. Each chosen image SHALL show as a chip with a thumbnail and a remove button. The renderer SHALL send the bytes to main, and main SHALL upload them to awd.

#### Scenario: Drop an image
- **WHEN** a person drops `screen.png` on the message box of AW-3
- **THEN** a chip with the thumbnail of `screen.png` shows above Send

#### Scenario: Attach with the keyboard
- **WHEN** a person moves the focus to "Attach", presses Enter and selects a file
- **THEN** the image shows as a chip

### Requirement: Images and an open question
In the task message box, a send with images SHALL write a message, also while a question gate is open, because a gate answer has no images. "Attach" SHALL be enabled only while a session of the task runs. The images of the first message SHALL show under the Description of the Activity tab.

#### Scenario: Question open
- **WHEN** a question gate of AW-3 is open and a person sends "See this" with one image
- **THEN** AW writes `message.sent` with the image, and the gate stays open
