## MODIFIED Requirements

### Requirement: One collecting device
The source configuration SHALL name one collecting device: a computer (role `local` or `remote`). A topic SHALL be able to name another computer (`session.device`); a topic with no device SHALL use the collecting device. Only the awd of the device of a topic SHALL read the source for that topic and run its session. The phone SHALL never read the source. The merge SHALL accept a card, an answer or a reply result only from the device of the topic of the card. For a card with no topic or with a deleted topic, it SHALL accept the collecting device and the device of each topic. One device SHALL post a reply and send the push of a card: the device of its topic, else the collecting device. When the person selects another device, the old device SHALL stop at its next merge, and the new device SHALL start from 1 day before now and skip each message that a card already has.

#### Scenario: Move to the remote device
- **WHEN** MacBook Pro collects and the person selects `ubuntu-01` as the collecting device
- **THEN** MacBook Pro stops its collector and triage session, ubuntu-01 starts them, and no card is added twice

#### Scenario: Phone is not a choice
- **WHEN** the person opens the list of collecting devices
- **THEN** the list has only the computers of the workspace

#### Scenario: Two topics on 2 computers
- **WHEN** MacBook Pro collects, Billing has no device, and Reviews has the device ubuntu-01
- **THEN** MacBook Pro runs the session of Billing, ubuntu-01 runs the session of Reviews, and each device shows the cards of both

#### Scenario: Reply on a card of a remote topic
- **WHEN** the person replies on a card of Reviews
- **THEN** only ubuntu-01 posts the reply

### Requirement: Sources page
The desktop app SHALL have the page Sources: the Mattermost box (server, user, credential name, collecting device, the last read and its error, "Run now", "Remove source") and "Topics" with "New topic" and one block for each topic. A topic block SHALL show the name, the session state (Running, Stopped, or No session when it has nothing to read), Start or Stop, the icon button "Settings of <topic>", the projects (or "No project"), and the items and the conversations of the topic as a vertical list. Each conversation row SHALL show the name, the read level (All or Tagged), the other topics that read it, and Remove. An item row SHALL show its name and Remove. The last row SHALL be "Add channels". "Add channels" SHALL open a picker with a search by name, the tabs Suggested, All and Selected, a checkbox for each channel, a header checkbox for the shown channels, the read level of the new channels, and "Add". Start SHALL be disabled when the topic has nothing to read. When the session of a topic stopped by itself (health state `crashed`), the head of its block SHALL show the state Stopped, the line "Session stopped: <cause>", "Resume session" and Stop. "Resume session" SHALL write `inbox.session_requested {source, topic, request, action: "resume"}`. The page SHALL NOT open a stopped session in another way. "New topic" and the topic settings SHALL use one dialog: the name, the projects, the 2 items, the schedule (any interval from 1 minute to 24 hours as text, for example `15m`, `1h`, `1h30m`, the hours and the days) the time limit of a batch, the instruction and the section "Agent session", and "Delete topic" for a topic that exists. "Agent session" SHALL use the fields, the labels and the order of "Agent session" of New task: "Agent", "Device" (the computers of the workspace), and the options that the agent plugin of the selected device describes. It SHALL also have "Agent access" (Sort only or Full access) after "Device". With Full access, it SHALL have "Runs in" (tmux or Orca), "Folder on <device>", "Permissions" and a warning about the messages of other people. When the person selects the collecting device, the topic SHALL store no device and follow the collecting device. "Save" SHALL be disabled when Full access has no absolute folder. The app SHALL name no model of its own. When the person changes "Device" and messages wait on the old device, the dialog SHALL show their number. A block SHALL show the device of its topic, "Full access" when it is on, "Working" with the time of a running turn, and the cause or the notice of its session. A new topic SHALL copy the schedule of the source and be stopped. A change SHALL write `source.configured` with the topics. "Remove source" SHALL ask for a confirm, then write `source.configured` with `removed: true`. The collecting awd SHALL then stop reading the source and stop each topic session. The cards and the credential SHALL stay.

#### Scenario: Add 2 channels
- **WHEN** the person opens "Add channels" of Billing, types "bill", checks the header checkbox and clicks "Add"
- **THEN** `source.configured` gives Billing each found channel with the level All, and the block lists them one per row

#### Scenario: Search with no result
- **WHEN** the person types "zzz" in the search of the picker
- **THEN** the picker shows "No channel matches “zzz”." and "Clear the search"

#### Scenario: New topic with 2 projects
- **WHEN** the person clicks "New topic", types "Releases", checks the projects Billing API and Web, and saves
- **THEN** `source.configured` has the topic `releases` with the projects `billing-api` and `web`, and the block shows Stopped

#### Scenario: Start a topic
- **WHEN** Billing has the channel `~billing` and the person clicks Start
- **THEN** `source.configured` has `session.paused` false for Billing, and the block shows Running

#### Scenario: Session stopped by itself
- **WHEN** the health of the collecting device has the state `crashed` for Billing with the cause "The agent process of the session exited"
- **THEN** the block of Billing shows Stopped, "Session stopped: The agent process of the session exited", "Resume session" and Stop

#### Scenario: Resume a topic session
- **WHEN** the session of Billing stopped by itself and the person clicks "Resume session"
- **THEN** the app writes `inbox.session_requested {topic: billing, action: resume}` with a new request id, and the block shows Running when the health of the collecting device says so

#### Scenario: Remove the last item
- **WHEN** the person removes the only item of Direct messages
- **THEN** the block shows No session, and Start is disabled

#### Scenario: Any interval
- **WHEN** the person types `1h30m` in "Every" of the settings of Billing and saves
- **THEN** `source.configured` has `session.every_min` 90 for Billing, and the state of Billing stays

#### Scenario: Delete a topic
- **WHEN** the person clicks "Delete topic" in the settings of API platform
- **THEN** `source.configured` has no topic API platform, its session stops, and its cards stay

#### Scenario: Remove a source
- **WHEN** the person clicks "Remove source" and confirms "Remove Mattermost?"
- **THEN** `source.configured` has `removed: true`, the collecting awd stops the topic sessions, the cards stay, and the page shows the Connect form

#### Scenario: Save the server
- **WHEN** the person changes the server and saves
- **THEN** the page shows one Mattermost box, and the topics stay

#### Scenario: Topic on a remote computer with full access
- **WHEN** the person opens the settings of Reviews, selects ubuntu-01, "Full access" and the folder `/work/reviews`, and saves
- **THEN** `source.configured` has `session.device` `ubuntu-01`, `session.access` `full` and `session.folder` `/work/reviews` for Reviews, and the block shows "ubuntu-01" and "Full access"

#### Scenario: Default model
- **WHEN** the person opens the settings of a topic with no agent options
- **THEN** "Model" shows "Default", and a save writes no other model

#### Scenario: Time limit of a batch
- **WHEN** the person types `45m` in "Time limit of a batch" and saves
- **THEN** `source.configured` has `session.batch_limit_min` 45 for the topic
