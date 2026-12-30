## Why

The agent of an Inbox topic can only sort messages into cards, on the one computer that reads the source, with a model that the plugin fixes. People want the agent of a topic to do the work that a message asks for, for example a code review, on a computer that runs all day. The Inbox also does not show the topic of a card, and the agent cannot merge or correct its old cards.

## What Changes

**Session of a topic**
- Each topic gets the session choices of a task: the computer ("Device"), the agent, tmux or Orca, the folder, the permissions and the options of the agent plugin (for example the model).
- **BREAKING** AW fixes no model. With no choice, the agent uses its own default. The Claude Code plugin no longer adds `--model haiku`.
- **BREAKING** The session is a normal agent session, as a task session is: with its shell, its skills, the user settings and the user MCP servers. It runs in the folder that the person selects, or in a folder that AW keeps for the topic.
- "Permissions" starts with "Skip permissions", as in New task. A saved setting applies at once when the agent is idle, and Start opens the session at once.
- AW gives the current instruction of the topic with each batch. A changed instruction applies to the next batch.
- AW does not send a batch again while the agent works on it. The time limit of a batch is a setting of the topic (default 10 minutes).
- awd treats each process of an Inbox session as an agent. Such a process cannot use a person route.
- A tool that needs a permission is refused in an Inbox session, because no person is at the terminal.

**Cards**
- "Run again" on a card sends the card to the agent again.
- A card has its topic. The card and the list show it. The person can filter by topic.
- The agent can read all cards of its topic, merge old cards into a new card and mark a card invalid with a reason. It cannot delete a card, and it cannot read or change a card of another topic.
- The Inbox hides invalid cards. The filter "Invalid" shows them. A person can make a card valid again.
- The Unread filter and each topic show the number of unread cards.
- The desktop Inbox shows "Session stopped" with "Resume session", as the phone does.

## Capabilities

### New Capabilities

### Modified Capabilities
- `inbox-sources`: the device of a topic, and the session settings in the topic dialog.
- `inbox-triage`: the session of a topic, the model, the instruction with each batch, the time limit, the cards of the topic.
- `inbox-cards`: the topic, the invalid state, the unread counts, the topic filter and the stopped session on the desktop.
- `mcp-server`: the tools `inbox_cards`, `inbox_card` and `card_invalid`, and the topic boundary.
- `local-api`: the caller rule for the processes of an Inbox session, and the card state `valid`.
- `session-host-orca`: a folder that is no git repository.
- `aw-cli`: the options of `aw source topic set`, `aw inbox list --topic` and `aw inbox valid`.

## Impact

- `shared/schema/src/inbox.ts`: new optional fields of `topicSession`, `inbox.card_added` and `inbox.card_updated`. New events `inbox.card_invalid` and `inbox.card_valid`. Generated schemas and Kotlin classes.
- `shared/core/src/merge/inbox.ts` and `InboxFold.kt`: the device that can write a card comes from its topic. A device with an older AW version rejects the cards of another device until its update. The events stay in the log, so the update shows them.
- `daemon/src/inbox/`, `daemon/src/mcp/triage-tools.ts`, `daemon/src/api/caller.ts`, `daemon/src/bin/aw-hook.ts`, `plugins/agent-claude/src/claude.ts`.
- The Inbox and Sources pages of the desktop app, and the Inbox of the phone app.
- `docs/decisions/2026-12-30-inbox-topic-agent.md` changes the decision of 2026-11-27.
- Cost: a topic with no model choice uses the default model of the agent, which can cost more than `haiku`.
