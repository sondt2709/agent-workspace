## Context

`source.configured` holds the whole configuration of a source: the conversations with one read level and zero or more projects, the channel mode, and one `triage` block with a model. The collector of the collecting computer reads the selected conversations and sends all the messages to one triage session in `~/.aw/inbox/<workspace>/triage/`. The Kotlin fold of the phone keeps the raw data of `source.configured`, so the TypeScript view must not change old events. An earlier build of this change wrote `projects[]` and `no_project` (one Inbox for each project); a workspace can have such events.

## Goals / Non-Goals

**Goals:**
- One Inbox session for each topic. A topic has zero, one or many projects.
- The person selects a few channels for each topic with no long table.
- The session of a topic can read the checkouts of its projects.
- The app names no model.
- Each older configuration changes to topics, and nothing that was read stops being read.

**Non-Goals:**
- A session on a computer that is not the collecting computer.
- New source kinds.
- A change of the cards, the asks or the replies.

## Decisions

1. **The topics are in `source.configured`.** New optional field `topics[]`: `id` (a slug, the session key and the folder name), `name`, `projects[]`, `channels[]` (`id`, `name`, `kind`, `read`: `all` or `tagged`), `direct`, `mentions` and `session` (`every_min`, `days`, `from`, `to`, `instruction`, `paused`). `paused: true` is "Stopped". The person saves the whole source in one event, as before. Alternative: one event for each topic. Rejected: 2 places for one configuration.
2. **An older form changes when awd or the app reads it, not in the fold.** `inboxPlan(source)` in `@aw/client/inbox-plan` gives the topics. The fold keeps each event as it is, so the phone and the fixtures do not change. The first save writes `topics`. The older fields stay in the event and are not read when `topics` is there.
   - The first form (conversations with projects): one topic for each set of projects of the conversations with a level that is not `off`, named after the projects, with the same levels. The channels with no project go to the topic "Other". The direct messages and the groups with no project go to the topic "Direct messages". "Direct messages and groups" is on in that topic unless a direct message or a group has the level `off`. "Mentions in other channels" is on in the channel mode `all`. Each session copies the schedule, the instruction and the pause of `triage`.
   - The form of an earlier build (`projects[]`, `no_project`): one topic for each project, with the project as its id, its name and its one project, and the topic "Direct messages" with the 2 items of `no_project`. The schedule and the pause stay.
   - The model of an older form is not read.
3. **Routing.** The collector reads each conversation that a started topic needs, with the highest level of these topics. A topic gets a message of a conversation in its list when it passes the level of that row, each message of a direct message or a group when `direct` is on, and each mention or reply to the person in a channel of no topic when `mentions` is on. A stopped topic gets nothing, and its conversations are not read for it.
4. **One card for each topic.** The collector keeps the topic of each card that it adds. A thread goes to the card of the same topic. A card with no known topic, or with a deleted topic, belongs to a topic that reads its conversation with its project, else to a topic with its project, else to a topic that reads its conversation. With 1 project, `card_add` sets that project. With many, the agent gives one of them or none. With none, the card has no project.
5. **The model.** The configuration has no model, and AW gives no model to an Inbox session (only `AW_CLAUDE_MODEL` of a test). The agent plugin selects the model of a session of untrusted input. The Claude Code plugin gives `--model haiku`.
6. **The folder and the read access.** Each session has the folder `~/.aw/inbox/<workspace>/sessions/<topic id>/` with its `CLAUDE.md`: the topic, its projects, the rule for the project of a card. The session can read the knowledge folder and the checkout of each project of the topic in `bindings.yaml` of the collecting computer, with Read, Glob and Grep only.
7. **The token.** Each session has its own token. The triage MCP tools find the session of the token, and read only the item of that session.
8. **A session whose topic is gone.** At each step, the collector stops the session of each key that is not a topic (a deleted topic, the key `_none` of the earlier build), revokes its token, and routes its waiting messages again to the topics of today. The one triage session of the first form stops in the same way.
9. **Asks.** An ask goes to the topic of its card. When that topic is stopped, it goes to the first started topic that reads the conversation of the card. Else it waits.
10. **Health.** The `inbox` part of the health gets `sessions[]`: `topic`, `state`, `waiting` and `last_batch_at`. `triage` and `waiting` stay for older apps.
11. **Run now** stays one action of the source. It sends the waiting messages of each started topic.

## Risks / Trade-offs

- [Many topics give many agent sessions] → A session gets input only when a batch waits for it. The person stops a topic with Stop.
- [A channel in 2 topics gives 2 cards for one thread] → This is the choice of the person. Each session skips a thread that is not about its topic.
- [The names of migrated topics are slugs, for example `billing-api`] → The person renames them in the topic settings.
- [Mentions in other channels read each channel of the account] → A new topic has the item off.
