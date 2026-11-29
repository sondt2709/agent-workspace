## MODIFIED Requirements

### Requirement: Sources page
The desktop app SHALL have the page Sources: the Mattermost box (server, user, credential name, collecting device, the last read and its error, "Run now", "Remove source") and "Topics" with "New topic" and one block for each topic. A topic block SHALL show the name, the session state (Running, Stopped, or No session when it has nothing to read), Start or Stop, the icon button "Settings of <topic>", the projects (or "No project"), and the items and the conversations of the topic as a vertical list. Each conversation row SHALL show the name, the read level (All or Tagged), the other topics that read it, and Remove. An item row SHALL show its name and Remove. The last row SHALL be "Add channels". "Add channels" SHALL open a picker with a search by name, the tabs Suggested, All and Selected, a checkbox for each channel, a header checkbox for the shown channels, the read level of the new channels, and "Add". Start SHALL be disabled when the topic has nothing to read. When the session of a topic stopped by itself (health state `crashed`), the head of its block SHALL show the state Stopped, the line "Session stopped: <cause>", "Resume session" and Stop. "Resume session" SHALL write `inbox.session_requested {source, topic, request, action: "resume"}`. The page SHALL NOT open a stopped session in another way. "New topic" and the topic settings SHALL use one dialog: the name, the projects, the 2 items, the schedule (any interval from 1 minute to 24 hours as text, for example `15m`, `1h`, `1h30m`, the hours and the days) and the instruction, and "Delete topic" for a topic that exists. The page SHALL show no model. A new topic SHALL copy the schedule of the source and be stopped. A change SHALL write `source.configured` with the topics. "Remove source" SHALL ask for a confirm, then write `source.configured` with `removed: true`. The collecting awd SHALL then stop reading the source and stop each topic session. The cards and the credential SHALL stay.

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
