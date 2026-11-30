## ADDED Requirements

### Requirement: Prompt origin
The Claude adapter SHALL give each UserPromptSubmit prompt an origin from the tags of its text: `system`, `agent` or `person`. It SHALL NOT read the transcript for the origin: the line is not in the file when the hook runs, and a notice during a turn has the `prompt_id` of the person prompt. A text that starts with `<task-notification>` SHALL give `system`. A text with the `<agent-message from="<id>">` frame SHALL give `agent`, with `from`, the body without the frame and the common indent, and the label "Subagent report" for a `[Subagent hand-back]`, else "Agent message". Each other prompt SHALL give `person`. A `system` prompt SHALL have the label `Claude Code notice: <summary>`, from its `<summary>` tag with the HTML escapes decoded, else "Claude Code notice".

#### Scenario: Task notification
- **WHEN** the prompt starts with `<task-notification>` and has `<summary>Background command "pnpm test &gt; test.log" completed (exit code 0)</summary>`
- **THEN** the origin is `system` and the label is `Claude Code notice: Background command "pnpm test > test.log" completed (exit code 0)`

#### Scenario: Subagent report
- **WHEN** the prompt is the hand-back frame of the fixture `agent-message.json`
- **THEN** the origin is `agent`, the label is "Subagent report", and the body is the report with no indent

#### Scenario: Person prompt
- **WHEN** the prompt is "Use cents." or "Why did <task-notification> show up?"
- **THEN** the origin is `person`

### Requirement: Fake notices and agent messages
The fake agent SHALL have the command `bg-done <summary>`: it ends the turn, then writes a transcript line with `promptSource` `system` and `origin.kind` `task-notification`, and sends a `<task-notification>` prompt with that summary to the hook. It SHALL have the command `agent-report <text>`: it sends a subagent hand-back frame with the text to the hook. The frames SHALL copy texts of Claude Code 2.1.332, with the capture date.

#### Scenario: Fake background command
- **WHEN** a test sends `bg-done Background command "sleep 1" completed (exit code 0)` to the fake agent
- **THEN** the hook receives a UserPromptSubmit prompt that starts with `<task-notification>`, and awd records it with the source `system` (`daemon/src/sessions/prompt-origin.e2e.test.ts`)
