## MODIFIED Requirements

### Requirement: Thread from hooks
awd SHALL write `message.human` with the raw prompt for each UserPromptSubmit, with the source `first`, `answer`, `phone`, `typed`, `notice`, `system` or `agent` and the delivery id of a delivered text, and `message.agent` with `last_assistant_message` and the source `turn` for each Stop. A prompt that starts with `[AW resume]` SHALL be written as `session.resumed` with the text. awd SHALL take the origin of each other prompt from the agent adapter: an origin `system` SHALL give the source `system`, an origin `agent` the source `agent`, both with the `label` of the adapter, the `from` and `body` of an agent message, and the agent of the session as the actor. The AW prefixes (`[AW answer …]`, `[AW message …]`, `[AW notice …]`) and the first input SHALL keep their sources. A Stop text that ends with a question mark SHALL open the gate `reply`, unless a gate `question`, `approve_proposal` or `reply` of the session that opened after its last `message.human` is open.

#### Scenario: Agent ends with a question
- **WHEN** the agent ends its turn with "Do you want the 1000/min limit?" and no gate is open
- **THEN** the task has an open gate of kind `reply` with that text

#### Scenario: Old gates do not stop a Reply gate
- **WHEN** a gate "Approve command" of the session is open after its timeout, or a reply gate is open and the human sent a message instead, and the agent ends a later turn with a question
- **THEN** the task gets a new open gate of kind `reply`

#### Scenario: Turn text has the source turn
- **WHEN** the agent ends a turn with a text of 3,000 characters
- **THEN** the thread has `message.agent` with that text word for word and the source `turn`


#### Scenario: Task notification is not typed
- **WHEN** a background command of the agent ends and Claude Code sends `<task-notification>` with the summary `Background command "pnpm test" completed (exit code 0)` to the hook
- **THEN** the thread has `message.human` with the raw text, the source `system`, the label `Claude Code notice: Background command "pnpm test" completed (exit code 0)` and the actor `claude@<device>`

#### Scenario: Subagent report has the source agent
- **WHEN** Claude Code sends a subagent report `<agent-message from="a5190c65704fae25a">` to the hook
- **THEN** the thread has `message.human` with the raw text, the source `agent`, the label "Subagent report", `from` `a5190c65704fae25a`, the body without the frame and the actor `claude@<device>`

#### Scenario: Typed text stays typed
- **WHEN** the person types "Use cents." in the terminal
- **THEN** the thread has `message.human` "Use cents." with the source `typed` and the actor `human@<device>`
