## ADDED Requirements

### Requirement: Prompt origin fields
`message.human` SHALL have the sources `system` (a text that the agent tool made, for example a task notification of Claude Code) and `agent` (a message of another agent of the session). It SHALL have the optional fields `label` (a string or null), `from` (a string or null) and `body` (a string or null), each with the default `null`. `text` SHALL stay the raw prompt. `pnpm schema:generate` SHALL write the JSON Schemas, the samples and the Kotlin classes.

#### Scenario: System prompt
- **WHEN** the schema parses `message.human` with the source `system` and the label `Claude Code notice: Background command "x" completed (exit code 0)`
- **THEN** the event is valid, and `from` and `body` are `null`

#### Scenario: Old typed message
- **WHEN** the schema parses `message.human` with the source `typed` and no label
- **THEN** the event is valid and `label` is `null`
