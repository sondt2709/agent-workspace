## ADDED Requirements

### Requirement: Mark many cards read
A person SHALL be able to select one or more cards of the list, or all cards of the list, and mark them read in one step, on the desktop and the phone. "All" SHALL be the cards that the list shows with the current filters. AW SHALL write one `inbox.card_set` for each selected card that is unread, and no event for a card that is read. After the step, AW SHALL clear the selection and show the number of the changed cards with "Undo". "Undo" SHALL make only these cards unread again.

On the desktop, each row SHALL have a checkbox, and the filter bar SHALL have the checkbox "Select all". While a card is selected, a bar with "Select all", the number of selected cards, "Mark read" and "Clear selection" SHALL replace the filter bar. On the phone, a long press on a row SHALL start the selection, and a tap SHALL then select or clear a row. "Mark read" SHALL be disabled when no selected card is unread. A card that leaves the list SHALL leave the selection.

#### Scenario: Mark the selected cards read
- **WHEN** the list has 9 unread cards, and the person selects 2 of them and selects "Mark read"
- **THEN** these 2 cards are read, the filter shows "Unread 7", and no card is selected

#### Scenario: Mark all cards of a filter read
- **WHEN** the person selects the filter Question, "Select all" and "Mark read"
- **THEN** each Question card of the list is read, and the unread Action cards stay unread

#### Scenario: Undo
- **WHEN** the person selects 1 read card and 2 unread cards, selects "Mark read" and then "Undo"
- **THEN** the 2 cards are unread again, and the first card stays read

#### Scenario: Card that arrives later
- **WHEN** the person selects all cards, and a new card arrives before the person selects "Mark read"
- **THEN** the new card stays unread

#### Scenario: Select on the phone
- **WHEN** the person presses long on a row on the Pixel 9, taps a second row and taps "Mark read"
- **THEN** both cards are read, and no card opened

### Requirement: Card times
The time of a card and of a message SHALL show the date and the time in the time zone of the device, on one line: `Today 10:41`, `Yesterday 10:41`, `28 Dec 10:41`, or `28 Dec 2025 10:41` for another year. The list and the open card SHALL use the same rule on the desktop and the phone, tested with `contracts/fixtures/inbox/times.json`. On the desktop, the pointer over a time SHALL show the full time, for example `Mon 28 Dec 2026, 10:41:05 GMT+7`.

#### Scenario: Message after midnight in the device time zone
- **WHEN** the last message is from `2026-12-02T17:30:00Z` and the device is in the time zone GMT+7
- **THEN** the card shows `3 Dec 00:30`

#### Scenario: One line
- **WHEN** the desktop window is 1000 px or 400 px wide
- **THEN** each time shows on one line

#### Scenario: Full time
- **WHEN** the person holds the pointer over the time of a card in the list
- **THEN** a tooltip shows the date, the seconds and the time zone

### Requirement: Plain card titles
The apps, the CLI and the push SHALL show the title of a card with no Markdown marks. The title of the suggested task and the quoted message SHALL use the same rule, tested with `contracts/fixtures/inbox/plain-text.json`. AW SHALL remove the marks when it shows the text, and SHALL keep the stored text. A link SHALL show only its text, also when the source cut the link. A character that is no Markdown mark SHALL stay.

#### Scenario: Title with Markdown
- **WHEN** the agent adds a card with the title "**Review** [ACME-12](https://example.com/12) in `main`"
- **THEN** the list and the card show "Review ACME-12 in main"

#### Scenario: Quoted message with a cut link
- **WHEN** the quoted message ends with "restart ([ACME-6764](https://linear.exa"
- **THEN** the card shows "restart (ACME-6764"

#### Scenario: Text that is no Markdown
- **WHEN** the title is "#407 renames user_id_map in ~billing"
- **THEN** the title does not change

## MODIFIED Requirements

### Requirement: Reply to the source
"Reply…" on a question card SHALL show the suggested answer in a text field, the author `@<username>`, the conversation and "in the thread". "Send" SHALL write `inbox.reply_requested`. The collecting awd SHALL post it once, with the reply id as `pending_post_id`, and SHALL write `inbox.reply_result` with the post link, or with the error. A retry after an error or a restart SHALL post nothing when the post exists. A second reply of a card SHALL be refused while the first one is not sent.

#### Scenario: Reply sent
- **WHEN** the person sends "Staging runs Node 26." on the card of `Lan, Minh, Alex`
- **THEN** Mattermost has one post with that text in the thread, and the card shows "Sent: Today 10:47"

#### Scenario: Retry after a restart
- **WHEN** awd stops after the post and before `inbox.reply_result`, and starts again
- **THEN** awd finds the post by its `pending_post_id`, writes `inbox.reply_result` with it, and Mattermost still has one post
