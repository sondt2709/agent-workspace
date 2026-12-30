## ADDED Requirements

### Requirement: Topic of a card
A new card SHALL have the id of its topic (`topic`). The apps SHALL show the name of the topic, or its id when the topic is deleted. A card of an earlier version has no topic. The device that knows its topic SHALL write it once with `inbox.card_updated`. The topic filter SHALL select one or many topics, and SHALL show the number of unread open cards of each topic.

#### Scenario: Filter by topic
- **WHEN** the person selects Billing in the topic filter
- **THEN** the list shows only the cards of Billing

#### Scenario: Card of an earlier version
- **WHEN** ubuntu-01 updates AW and has the topic `billing` for an older card in its state
- **THEN** the card gets the topic `billing` on each device

### Requirement: Invalid cards
The agent SHALL be able to mark a card invalid (`inbox.card_invalid` with a reason and the optional id of the card that replaces it). A person SHALL be able to make it valid again (`inbox.card_valid`). An invalid card SHALL keep all its data. The lists, the counts and the badges SHALL NOT include an invalid card, except the list with the filter Invalid. An open invalid card SHALL show "Invalid: <reason>", a link to the card that replaces it, and "Mark valid". The new card SHALL get the messages and the task links of each card that it replaces. The merge SHALL reject `inbox.card_invalid` from a person, `inbox.card_valid` from an agent, and a replacing card of another topic.

#### Scenario: Hidden by default
- **WHEN** the agent marks an unread card of Billing invalid
- **THEN** the card leaves the list, and the unread count of the Inbox is 1 lower

#### Scenario: Show the invalid cards
- **WHEN** the person selects the filter Invalid
- **THEN** the list also shows the invalid cards

#### Scenario: Mark valid
- **WHEN** the person clicks "Mark valid" on an invalid card
- **THEN** the card is in the list again, and its category, read and done values are as before

### Requirement: Unread counts
Each unread count SHALL be the number of cards that are unread, not done and valid. The sidebar, the phone badge, the filter Unread and each topic of the topic filter SHALL use this rule. A count of 0 SHALL NOT show.

#### Scenario: Counts
- **WHEN** Billing has 2 unread open cards, 1 unread done card and 1 unread invalid card
- **THEN** the filter shows "Unread 2", and Billing shows 2 in the topic filter

## MODIFIED Requirements

### Requirement: Desktop Inbox
The desktop Inbox SHALL show one list of cards: an unread dot, the category icon in a box of 24 × 24 px (so each title starts at the same place), the title, the topic, the project and the conversation, the urgency as 3 bars and the time. The filter bar SHALL have the category chips All, Action, Question and Info with counts, the topic filter, the project filter (with "No project"), Unread with the number of unread open cards, Done, Invalid and the sort (urgency or newest). The top bar SHALL show the source state ("Mattermost · 1 min ago") and "Run now" (⇧⌘R; ⌘R stays "Sync now"). Previous and Next SHALL keep the order of the list when the open card leaves it (Done, or read with Unread on); Done SHALL go on to the next card. A key that a menu of the dialog handles SHALL not change the card. A card SHALL open in a dialog with the category icon, the title, Previous, Next, Close, the category menu, the urgency, the topic, the project, the conversation, the time, the summary, the suggestion box, the messages, "Ask the agent", and Done, Mark unread, "Run again" and "Open in Mattermost" in the footer. "Run again" SHALL write an `inbox.ask` that tells the agent to do the work of the current instruction for the card again. It SHALL be disabled while an ask of the card has no answer, and an invalid card SHALL not have it. The dialog SHALL show the text of each message, each ask and answer, and the suggested answer as Markdown (GitHub Flavored Markdown, no raw HTML), with each new line as a line break, as Mattermost shows them. A link SHALL open in the default browser. The summary, the suggestion box, the messages and "Ask the agent" SHALL use the full width of the dialog; a wide table or code block SHALL scroll in its own box. The keys SHALL be ↑ ↓ j k (previous, next), r (reply), t (ask), d (done), u (unread) and Esc (close). With no source, the Inbox SHALL show "No source yet" with "Add a source". For each topic whose session stopped by itself, the Inbox SHALL show the row "Session stopped: <topic>: <cause>" with "Resume session".

#### Scenario: Run a card again
- **WHEN** the agent could not do the work of a card, the person changes the permissions of the topic, and selects "Run again" on the card
- **THEN** the session of the topic gets an ask for this card, the agent does the work and updates the card, and "Run again" is disabled until the answer

#### Scenario: Open and move
- **WHEN** the person opens the first card and presses j
- **THEN** the dialog shows the second card, and both cards are read

#### Scenario: No source
- **WHEN** the workspace has no source
- **THEN** the Inbox shows "No source yet" and "Add a source", which opens Sources

#### Scenario: Message text uses the dialog width
- **WHEN** a card has a message with a paragraph longer than the dialog
- **THEN** the text of the message fills the width of the dialog, the same width as the suggestion box

#### Scenario: Markdown message
- **WHEN** a card has the message "Deploy **today**" with a new line and "See [the runbook](https://example.com/runbook)"
- **THEN** the dialog shows "today" in bold, the 2 lines on 2 lines, and "the runbook" as a link

#### Scenario: Stopped topic session
- **WHEN** the session of Billing stopped by itself with the cause "The agent process of the session exited", and the person clicks "Resume session" in the Inbox
- **THEN** the log has `inbox.session_requested {topic: billing, action: resume}`, and the row goes away when the health shows Running

### Requirement: Phone Inbox
The phone Inbox SHALL show the same rows, filter and sort as the desktop, from the rule `cardRows` tested against `contracts/fixtures/inbox/cards.json`. The filter SHALL have the topics and Invalid too. A tap SHALL open the card as its own screen with the same parts and actions as the desktop dialog. The bottom bar badge SHALL show the number of unread open cards. The phone has no Sources screen, so the Inbox header SHALL show one row "Session stopped: <topic>: <cause>" with "Resume session" for each topic whose session stopped by itself (health state `crashed` of the device of the topic). "Resume session" SHALL write the person event `inbox.session_requested {source, topic, request, action: "resume"}` to the phone's own log. The phone SHALL have no Start or Stop of a topic.

#### Scenario: Reply from the phone
- **WHEN** the person taps "Reply…" and "Send" on a question card on the Pixel 9 while the laptop is closed and ubuntu-01 collects
- **THEN** ubuntu-01 posts the reply, and the phone shows "Sent" after the next sync

#### Scenario: Resume a topic session from the phone
- **WHEN** the session of Billing on ubuntu-01 stopped by itself with the cause "The agent process of the session exited", and the person taps "Resume session" in the Inbox header on the Pixel 9
- **THEN** the phone log has `inbox.session_requested {topic: billing, action: resume}`, ubuntu-01 opens the session once, and the row goes away when the health of ubuntu-01 shows Running

#### Scenario: Valid again from the phone
- **WHEN** the person opens an invalid card on the Pixel 9 and taps "Mark valid"
- **THEN** the phone log has `inbox.card_valid`, and the card is in the list again
