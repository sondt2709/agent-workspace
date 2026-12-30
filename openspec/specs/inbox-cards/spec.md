# inbox-cards Specification

## Purpose
The cards of the Inbox: one card per thread of incoming messages, with a category (action, question or info), the read and done state, an optional project, the ask chat with the triage agent, the replies, and a task from a card.
## Requirements
### Requirement: Cards
A card SHALL have an id, the source, the conversation (id, name, kind), the thread, a project or none, a category (`action`, `question`, `info`), an urgency (`high`, `normal`, `low`), a title, a summary, the original messages word for word (author, time, text, link, quoted text), and a suggestion: a task (title, project, first message) for an action, an answer (text and its source) for a question. One thread SHALL be one card: the triage session SHALL update the card of a thread with `card_update`. A new message in the card SHALL mark it unread and not done. The merge in TypeScript and in Kotlin SHALL give the same cards for the cases of `contracts/fixtures/inbox/cards.json`.

#### Scenario: New message in a done thread
- **WHEN** the card "Invoice CSV export fails" is done and read, and a new message comes in its thread
- **THEN** the card has the new message, is unread and is not done

#### Scenario: Person event from an agent
- **WHEN** a line `inbox.card_set` has `by: claude@ubuntu-01`
- **THEN** the merge does not apply it (`not_human`)

#### Scenario: Card of a computer that does not collect
- **WHEN** the source names ubuntu-01 as the collecting device, and `inbox.card_updated` comes from mac-mini-lab
- **THEN** the merge does not apply it (`not_collector`)

#### Scenario: The person decides the category
- **WHEN** the person changes a card from Question to Action, and later the triage agent updates the card with category Info
- **THEN** the card stays Action, and the other fields of the update apply

### Requirement: Card actions
A person SHALL mark a card read or unread and done or not done, change its category and its project, create its suggested task, send a reply and ask the agent, on the desktop and the phone. Opening a card SHALL mark it read. A project change SHALL write `inbox.card_project` (also for no project); a read, a done or a category SHALL write `inbox.card_set` with no project. Each action SHALL write one person event; the card SHALL show "Not synced" until the collecting device has it, for a reply and an ask.

#### Scenario: Read on the phone keeps the project
- **WHEN** the desktop sets the project Billing API, and the phone marks the card read before it has that event
- **THEN** each device shows the card read, with the project Billing API

#### Scenario: Change the category
- **WHEN** the person changes the card from Info to Action
- **THEN** the card shows the Action icon on each device, and the suggestion box shows "Create task…" with the title of the card

### Requirement: Create a task from a card
"Create task…" SHALL open a form with the title, the project, the assignee and the first message of the suggestion. The project SHALL be required: a card with no project SHALL show "Choose a project" and SHALL NOT create the task without one. The task SHALL have the link `inbox:<card id>` and the first message SHALL quote the source messages. The card SHALL show "<key> created" and "Open task". A card SHALL give one task: a second "Create task" SHALL be refused ("This card already has a task").

#### Scenario: Card with no project
- **WHEN** the person opens "Create task…" on a card with no project and selects Create task with no project
- **THEN** the form shows "Choose a project" and creates no task

### Requirement: Reply to the source
"Reply…" on a question card SHALL show the suggested answer in a text field, the author `@<username>`, the conversation and "in the thread". "Send" SHALL write `inbox.reply_requested`. The collecting awd SHALL post it once, with the reply id as `pending_post_id`, and SHALL write `inbox.reply_result` with the post link, or with the error. A retry after an error or a restart SHALL post nothing when the post exists. A second reply of a card SHALL be refused while the first one is not sent.

#### Scenario: Reply sent
- **WHEN** the person sends "Staging runs Node 26." on the card of `Lan, Minh, Alex`
- **THEN** Mattermost has one post with that text in the thread, and the card shows "Sent 10:47"

#### Scenario: Retry after a restart
- **WHEN** awd stops after the post and before `inbox.reply_result`, and starts again
- **THEN** awd finds the post by its `pending_post_id`, writes `inbox.reply_result` with it, and Mattermost still has one post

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

### Requirement: Push of high urgency cards
The collecting awd SHALL send a push for a new card with urgency `high`, and for an update that raises a card to `high`, with the title "Inbox · <category>" and the card title. Other cards SHALL send no push.

#### Scenario: Normal card
- **WHEN** the triage session adds a card with urgency `normal`
- **THEN** no push is sent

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

