## MODIFIED Requirements

### Requirement: Phone task activity
The Activity tab of the phone SHALL be the Activity of the desktop ("Task activity" of desktop-app): the late answers, the Assign card and a pause first; then the first message once as the description, as Markdown; then the rows in merge order, oldest first, with the same 3 row styles (message, proposal card, task line), the same rule tested against the shared fixture `contracts/fixtures/activity/cases.json`, and the same rows left to Session. Each row SHALL show its time as the desktop does ("32 s ago", "5 min ago", "3 h ago", "2 days ago"), from the rule tested against `contracts/fixtures/time/ago.json`. A task line SHALL be one muted line with no dot in front. The state chip of a message ("Waits for your reply") SHALL show on its author line. A question SHALL be an agent message with its options as buttons while the gate is open; an answer SHALL be a person message. Each message SHALL show as Markdown, as a line with a 2 dp coloured edge; a message longer than 6 lines SHALL show its first 6 lines and "Show more". A `message.human` with the source `agent` SHALL show as on the desktop, from its `label` and `body`; a `message.human` with the source `system` SHALL show only in Session, with its label. The proposal card, its full screen view and the text size SHALL follow "Proposal card", "Proposal in full screen" and "Proposal text size" of desktop-app; the phone SHALL save the size in the file `proposal-text-px` of its files folder, with the rule `ProposalTextSize` tested with `contracts/fixtures/gates/proposal-text-size.json`. "Approve proposal" SHALL have the width of its label, with "To change it, write a message." next to it. The full screen view SHALL have Close in its top bar, and "Approve proposal" and "Discuss" at the bottom, above the system bar. The Session tab SHALL show the raw text.

#### Scenario: Activity of a task with a session
- **WHEN** the thread of AW-1 has `task.created`, `task.claimed`, `session.started`, a `message.human` with source `first`, a `message.agent`, a question gate and its answer
- **THEN** Activity shows the description once, "Created by human@macbook-pro", the agent message, the question as an agent message and the answer as a person message, and no claim, session, input or "… opened" row

#### Scenario: Stopped session on the phone
- **WHEN** the person stops the session of AW-1 on ubuntu-01
- **THEN** the phone Activity shows "Session stopped on ubuntu-01: a person stopped it or ended the agent. AW starts no new session until a person starts one."

#### Scenario: Long agent message
- **WHEN** an agent message has 9 lines
- **THEN** Activity shows its first 6 lines and "Show more", and "Show more" shows the 9 lines

#### Scenario: Subagent report on the phone
- **WHEN** the thread has `message.human` with the source `agent`, the label "Subagent report" and a body
- **THEN** the phone Activity shows "Subagent report · arrived in the terminal" and the report as Markdown

#### Scenario: Turn text on the phone
- **WHEN** the thread has `message.agent` with the source `turn` and `message.agent` "Tests pass" with the source `tool`
- **THEN** the phone Activity shows "Tests pass" only, and the Session view shows both

#### Scenario: Proposal on the phone
- **WHEN** the agent sent proposal v1 and then v2, and the person taps the full screen button and A+
- **THEN** Activity shows "Proposal v1 · replaced by v2" and the v2 card; the full screen view shows v2 at 18 dp, and the card uses 18 dp after Close

#### Scenario: Relative times
- **WHEN** the agent message of AW-2 is 125 s old and the task was created 3 days ago
- **THEN** the message shows "2 min ago" and the line "Created by human@macbook-pro" shows "3 days ago"

#### Scenario: Open question chip
- **WHEN** AW-2 has an open question of claude@macbook-pro
- **THEN** the author line shows "claude@macbook-pro · question · <time>" and the chip "Waits for your reply" on the same line when the width holds it


#### Scenario: Claude Code notice on the phone
- **WHEN** the thread has `message.human` with the source `system` and a label
- **THEN** the phone Activity has no row for it, and the Session tab shows the label and the raw text
