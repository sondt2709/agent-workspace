## Why

One triage session reads all the selected conversations of a source. The Sources page shows a table of each conversation (380 rows for one account), and the person cannot easily select a few channels. The Inbox also needs no project: a subject can be about no project, one project or many projects. The app names Claude models, but each vendor must be a plugin (principle 9).

## What Changes

- **BREAKING** The Inbox has topics. A topic has a name, its channels with a read level (All or Tagged), zero or more projects, and one session with Start and Stop.
- A topic can also read 2 items: "Direct messages and groups" and "Mentions in other channels" (the mentions in the channels of no topic).
- The project of a card: the one project of its topic; with many projects, the agent selects one of them or none; with no project, none. The person can change it.
- A channel can be in many topics. Each of their sessions gets the thread, so a thread gets at most one card for each topic.
- Each topic session has its own schedule and instruction. A new topic copies the schedule of the source and waits for Start.
- A topic session can read the checkouts of the projects of the topic on the collecting computer (read only).
- The app and the configuration name no model. The agent plugin selects the model of an Inbox session (the Claude Code plugin: `haiku`).
- The Sources page shows one block for each topic: the name, the projects, the state, Start or Stop, the settings, and the channels as a vertical list. "New topic" and the topic settings use one dialog. "Add channels" opens a picker with a search, the tabs Suggested, All and Selected, and a header checkbox.
- **BREAKING** The conversations table, the channel mode and the triage box go away. awd and the app change each older configuration to topics. Nothing that was read stops being read.
- `aw source` gets `topic add|set|remove`, `read --topic` and `start|stop <topic>`.
- The card dialog shows the messages, the asks and answers, and the suggested answer as Markdown, with each new line as a line break, as Mattermost shows them.
- "Remove source" on the Sources page and `aw source remove`: AW stops reading the source and stops its topic sessions. The cards and the credential stay.

## Capabilities

### New Capabilities

### Modified Capabilities
- `inbox-sources`: the topics, their read levels and items, the migration of older configurations, and the Sources page.
- `inbox-triage`: one session for each started topic, the project of a card, the folders, the read access and the model.
- `aw-cli`: the topic commands of `aw source`.
- `inbox-cards`: the card dialog shows the texts as Markdown.

## Impact

- `shared/schema/src/inbox.ts`: `source.configured` gets `topics[]`. The older fields stay for older events.
- `shared/client/src/inbox-plan.ts` (`@aw/client/inbox-plan`): `inboxPlan`, the topics of a source, and the migration.
- `daemon/src/inbox/`: the collector routes each message to the topic sessions. `TriageSession` gets the topic and its projects. The triage MCP tools find the session of the token.
- `plugins/agent-claude/src/claude.ts`: the model of a session of untrusted input.
- `daemon/src/continuity/health.ts`: the `inbox` health gets a state for each topic.
- `desktop/src/renderer/src/components/Sources.tsx` and its tests. `docs/design.md` 8.3.4. The generated schemas and the OpenAPI file.
- Cost: one agent session for each started topic with something to read. A session gets input only when a batch for it waits.
