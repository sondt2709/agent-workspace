# inbox-sources Specification

## Purpose
The sources of the Inbox: the Mattermost plugin, the one collecting computer, the topics with their conversations, read levels, items and projects, and the Sources page.
## Requirements
### Requirement: Source plugin
AW SHALL read messages only through a source plugin that implements `Source` of `shared/plugin-api` (`me`, `conversations`, `collect`, `post`, `findPending`). The plugin `source-mattermost` SHALL use the Mattermost REST API v4 through `@mattermost/client` with a personal access token. The token SHALL be an AW credential; awd SHALL read its value only on the collecting device and SHALL never write it to an event, a log line or a screen.

#### Scenario: Connect
- **WHEN** the person saves the server `https://chat.example.com` and the credential `mattermost-alex`
- **THEN** awd calls `GET /api/v4/users/me` with the token and the Sources page shows "connected as @alex"

#### Scenario: Bad token
- **WHEN** the server answers 401
- **THEN** the Sources page shows "The token is not valid. Replace the credential mattermost-alex." and the collector reads nothing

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

### Requirement: Collect with read levels
The collecting awd SHALL read the source every `read_every_s` seconds (default 60). The Inbox SHALL have topics. A topic SHALL have a name, zero or more projects, zero or more conversations each with the read level `all` (each message) or `tagged` (a message that mentions the person, a reply in a thread whose root the person wrote, and each message of a direct message or a group), and 2 items: "Direct messages and groups" (each message of a direct message or a group) and "Mentions in other channels" (the `tagged` messages of each channel of no topic). A conversation SHALL be able to be in many topics, each with its own level. The collector SHALL read only the conversations that a started topic needs, and SHALL send each message to each started topic whose level or item it passes. The collector SHALL skip the person's own posts, system posts and deleted posts. It SHALL keep a cursor per conversation in its state folder, so a restart reads no message twice. When the level of a topic changes for a conversation, the collector SHALL read the last day of that conversation again and skip each message that a card or the waiting list of that topic already has. A configuration with no `topics` SHALL change to topics, so that each conversation that was read is still read: one topic for each set of projects, "Other" for the channels with no project, and "Direct messages" for the direct messages and the groups with no project and for the 2 items. The form of an earlier build (`projects[]`, `no_project`) SHALL change to one topic for each project and "Direct messages".

#### Scenario: Mention in a channel
- **WHEN** `~api-team` has the level `tagged` in the topic Billing and gets "standup at 10" and "@alex can you review #42?"
- **THEN** only "@alex can you review #42?" goes to the next batch of Billing

#### Scenario: A channel in 2 topics
- **WHEN** `~api-team` is in Billing with the level `all` and in API platform with the level `tagged`, and gets "standup at 10"
- **THEN** "standup at 10" goes only to the batch of Billing

#### Scenario: Only the selected channels
- **WHEN** Billing has only `~billing` and no topic reads the 2 items, and Sam sends a direct message
- **THEN** the collector reads `~billing`, and does not read `~random` or the direct message of Sam

#### Scenario: Direct messages
- **WHEN** the topic Direct messages reads "Direct messages and groups" and Sam sends a direct message
- **THEN** the message goes to the batch of Direct messages

#### Scenario: Mention in a channel of no topic
- **WHEN** a topic reads "Mentions in other channels", `~random` is in no topic, and gets "@alex lunch?"
- **THEN** "@alex lunch?" goes to the batch of that topic

#### Scenario: Stopped topic
- **WHEN** the topic Mobile releases is stopped and `~mobile-releases` is only in Mobile releases
- **THEN** the collector does not read `~mobile-releases`

#### Scenario: A new read level
- **WHEN** `~billing` had the level `tagged` in Billing, its post "Export CSV fails" was skipped, and the person sets the level `all`
- **THEN** the next read gets "Export CSV fails" from the last day, and no message is added twice to Billing

#### Scenario: First form
- **WHEN** the newest `source.configured` has no `topics` and no `projects`, `~billing` has the level `all` and the project `billing-api`, `~api-team` has the projects `billing-api` and `web`, and `@sam.lee` has the level `all`
- **THEN** the topics are `billing-api` with `~billing`, `billing-api, web` with `~api-team`, and Direct messages with `@sam.lee` and "Direct messages and groups"

#### Scenario: First form with direct messages off
- **WHEN** the newest `source.configured` has no `topics`, and `@lan.pham` has the level `off`
- **THEN** the topic Direct messages does not read "Direct messages and groups"

#### Scenario: Form of an earlier build
- **WHEN** the newest `source.configured` has `projects` with `billing-api` (stopped, every 30 min) and `no_project` with the mentions on
- **THEN** the topics are `billing-api` (stopped, every 30 min, the project `billing-api`) and Direct messages with "Mentions in other channels"

#### Scenario: Restart
- **WHEN** awd restarts after it read 3 posts
- **THEN** the next read gets only the posts after them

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

