## MODIFIED Requirements

### Requirement: Task activity
The Activity tab SHALL show the Assign card and a pause first; then the first message once as the description, as Markdown with raw HTML off, with a "Show raw" switch that shows the exact text; then the activity rows in merge order, oldest first. The header chip "Needs you: <reason>" SHALL scroll to the row that needs the person. One table SHALL decide for each event the row style and the text, with an entry for each type of the contract. The table and the rule SHALL agree with the shared fixture `contracts/fixtures/activity/cases.json`, which the phone tests too. Activity SHALL have 3 row styles:
- **Message**: an agent message (`message.agent` with the source `tool` or no source, `message.human` with the source `agent`), a person message (`message.human` with the source `typed` or `phone` and no `delivery_id`, `message.sent` that is not a nudge, `comment.added` by a person), a question (`gate.opened` of the kind `question` or `reply`: an agent message with the gate text and, while the gate is open, its options as buttons and the chip "Waits for your reply"), and an answer (`gate.answered` of a question or reply: a person message with the answer and the comment).
- **Proposal card**: the `proposal.proposed` of the newest version ("Proposal card").
- **Task line**: `task.created` (as "Created by <by>", without the text), `task.assigned`, `task.rekeyed`, `task.edited`, `task.stage_changed`, `task.paused`, `task.resumed`, `task.done`, `task.archived`, `task.learned`, `result.posted`, `artifact.added`, a `proposal.proposed` that a newer version replaced ("Proposal v<n> · replaced by v<m>"), the approval of a proposal ("Proposal v<n> approved by <by>"), an answered gate of another kind ("<gate> answered: <answer>"), and a `session.ended` with the reason `stopped` or `crashed` as a line with the cause and the next step (principle 2): "Session stopped on <device>: a person stopped it or ended the agent. AW starts no new session until a person starts one." or "Session crashed on <device>: the agent process ended and AW did not restart it. AW starts no new session until a person starts one."

An open gate of another kind (Approve result, Approve command, Fix a file, a custom gate, …) SHALL show its gate card at its place in time. Activity SHALL NOT show the `gate.opened` of a proposal, a `gate.resolved`, a `comment.added` by `aw@<device>` (for example "Context compacted"), a `message.agent` with the source `turn`, a `message.human` with the source `system`, a nudge notice, a `message.human` that repeats a message, a notice or the first message, a `session.ended` with another reason, or an unknown type: these show in the Session tab.

Each message SHALL show as Markdown with raw HTML off, as a line with a 2 px edge in the colour of its author (agent or person) and the same text sizes for each author. A message longer than 6 lines SHALL show its first 6 lines and "Show more". A `message.human` with the source `agent` SHALL show as an agent message with its `body` and the line "<label> · arrived in the terminal", for example "Subagent report · arrived in the terminal". The apps SHALL NOT parse the frame of an agent tool: the agent plugin gives the label and the body. The Session tab SHALL show the raw text of each event; a `message.human` with a `label` SHALL show the label above the raw text.

#### Scenario: First message once
- **WHEN** the person opens a task whose thread has `task.created`, `task.claimed`, `session.started` and a `message.human` with source `first`
- **THEN** Activity shows the first message once as the description, the line "Created by human@macbook-pro", and no claim, session or input row

#### Scenario: Question as a message
- **WHEN** the agent of AW-12 asks "Where do the counters live?" with the options "Redis" and "In memory"
- **THEN** Activity shows an agent message with the question, the buttons "Redis" and "In memory" and the chip "Waits for your reply", and no "… opened" line

#### Scenario: Answer as a message
- **WHEN** the person selects "Redis"
- **THEN** the question has no buttons, and a person message "Redis" follows it

#### Scenario: One proposal
- **WHEN** the agent sent proposal v1 and then v2
- **THEN** Activity shows the line "Proposal v1 · replaced by v2" at the place of v1, and one proposal card for v2

#### Scenario: AW note
- **WHEN** the thread has `comment.added` "Context compacted at 10:51 UTC." by `aw@macbook-pro`
- **THEN** Activity has no row for it, and the Session tab shows it

#### Scenario: Message from the terminal
- **WHEN** the person types "Use cents." in the terminal of the session
- **THEN** Activity shows a person message "Use cents." with "typed in the terminal"

#### Scenario: Subagent report
- **WHEN** the thread has `message.human` with the source `agent`, the label "Subagent report" and a body
- **THEN** Activity shows "Subagent report · arrived in the terminal" and the report as Markdown

#### Scenario: Stopped session
- **WHEN** the session of AW-12 on ubuntu-01 ended with `stopped`
- **THEN** Activity shows the task line "Session stopped on ubuntu-01: a person stopped it or ended the agent. AW starts no new session until a person starts one."

#### Scenario: Turn text stays in Session
- **WHEN** the thread has a `message.agent` with the source `turn`
- **THEN** Activity has no row for it, and the Session tab shows it with "turn text"

#### Scenario: Nudge notice
- **WHEN** the thread has a `message.sent` with `kind: nudge`
- **THEN** Activity has no row for it, and the Session tab shows it


#### Scenario: Claude Code notice only in Session
- **WHEN** the thread has `message.human` with the source `system` and the label `Claude Code notice: Background command "pnpm test" completed (exit code 0)`
- **THEN** Activity has no row for it, and the Session tab shows the label and the raw text
