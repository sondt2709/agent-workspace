## MODIFIED Requirements

### Requirement: Desktop Inbox
The desktop Inbox SHALL show one list of cards: an unread dot, the category icon in a box of 24 × 24 px (so each title starts at the same place), the title, the project and the conversation, the urgency as 3 bars and the time. The filter bar SHALL have the category chips All, Action, Question and Info with counts, the project filter (with "No project"), Unread, Done and the sort (urgency or newest). The top bar SHALL show the source state ("Mattermost · 1 min ago") and "Run now" (⇧⌘R; ⌘R stays "Sync now"). Previous and Next SHALL keep the order of the list when the open card leaves it (Done, or read with Unread on); Done SHALL go on to the next card. A key that a menu of the dialog handles SHALL not change the card. A card SHALL open in a dialog with the category icon, the title, Previous, Next, Close, the category menu, the urgency, the project, the conversation, the time, the summary, the suggestion box, the messages, "Ask the agent", and Done, Mark unread and "Open in Mattermost" in the footer. The dialog SHALL show the text of each message, each ask and answer, and the suggested answer as Markdown (GitHub Flavored Markdown, no raw HTML), with each new line as a line break, as Mattermost shows them. A link SHALL open in the default browser. The summary, the suggestion box, the messages and "Ask the agent" SHALL use the full width of the dialog; a wide table or code block SHALL scroll in its own box. The keys SHALL be ↑ ↓ j k (previous, next), r (reply), t (ask), d (done), u (unread) and Esc (close). With no source, the Inbox SHALL show "No source yet" with "Add a source".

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
