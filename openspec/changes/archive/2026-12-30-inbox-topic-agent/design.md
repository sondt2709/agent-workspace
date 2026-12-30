## Context

One computer (`source.collector`) reads a source and runs one session for each started topic. The session reads text of other people, so it starts with no user settings and only read tools. The Claude Code plugin gives it `--model haiku`. The instruction of the topic is in the `CLAUDE.md` of the session folder, which AW writes only when it opens the session. After 10 minutes with no `inbox_done`, AW sends the same batch again, also when the agent still works.

The topic of a card is only in the state file of the collecting computer (`card_sessions`), so no other device knows it. The caller rule of the local API knows the processes of task sessions only.

## Goals / Non-Goals

**Goals:**
- The agent of a topic can do the work of a message with its own tools, on the computer that the person selects.
- The session of a topic is the same kind of session as a task session, with the same choices.
- The person sees the topic of each card, and the agent keeps the cards of its topic correct.

**Non-Goals:**
- A task that AW creates by itself from a message. The agent of the topic does the work.
- An AW tool that posts to the source for the agent. The agent uses its own tools.
- A Sources page on the phone. Start, Stop and the settings of a topic stay on the desktop and in the CLI.
- An answer from the phone to a permission request of an Inbox session.

## Decisions

1. **The choices are optional fields of `topics[].session`.** `device`, `agent`, `host` (`tmux` or `orca`), `folder`, `permission_mode`, `agent_options` and `batch_limit_min`. No field has a default in the schema, so an older event keeps its form in both folds. A missing `device` is the collecting device, a missing `host` is tmux, a missing `folder` is a folder that AW keeps for the topic, a missing `permission_mode` is `skip`, as in New task, a missing `batch_limit_min` is 10.
2. **Each device reads the source for its own topics.** The device of a topic is `session.device`, else `source.collector`. awd reads the source when one topic or more has its device. Alternative: the collecting device sends the messages to the other device through a synced file. Rejected: it needs both computers on, and it copies chat text into more files.
   - The merge accepts a card event from the device of the topic of the card. For a card with no topic, or with a deleted topic, it accepts the collecting device and the device of each topic.
   - One device posts a reply of a person: the device of the topic of the card, else the collecting device. A device that gets a topic looks for each open reply in the source before it posts.
   - One device sends the push of a high card, with the same rule.
   - A topic that moves to another device starts as a new collecting device does: it reads the last day and skips the messages that a card has. The topic dialog warns when messages wait on the old device.
3. **The session is a normal session with the AW plugin.** The plugin gives the AW MCP server, the AW guard and the turn hooks. The session has the token of an Inbox session, so the AW tools are the Inbox tools. The agent runs in the folder of the person, or in `~/.aw/worktrees/inbox/<workspace>/<topic id>/`, where the AW guard lets a session work. AW writes no file there. The guide of the session is the SessionStart context. Alternative: a setting "Agent access" with a closed session (read tools only) as the default. Rejected by the product owner: it controls the agent in too much detail, and the permissions of the agent are already the limit.
4. **AW refuses a permission request in an Inbox session.** The hook reads `purpose: "inbox"` in `launch.json`. It denies a permission request and a question tool with a text that tells the agent to go on and to write the open point in the card. So no dialog waits at a terminal that nobody sees. The person gives more rights with allow rules in the folder, or with the mode "Skip permissions".
5. **The caller rule covers Inbox sessions.** The process of each open Inbox pane is a root of the peer check. A request of a process in its tree is refused for the access `person` and `caller`. Without this rule, the agent could answer a gate or change its permissions as the person.
6. **AW knows that the agent works from the turn hooks.** The collector reads the hook files of the session at each step: a prompt starts a turn, a stop ends it. AW sends nothing while a turn runs. A "Run now" during a turn stays with the session until its next batch. The time limit counts from the newest of the send and the last hook event. Events of another agent session id (a child agent) do not count.
7. **The instruction comes with `inbox_batch` and `inbox_cards`.** Both read the plan at the call, so the text is always the current one. The guide holds the fixed rules only.
8. **A changed setting restarts the session when it is idle.** AW keeps the settings of the last open, and the choices that the person saved. When the saved choices change, AW applies them at once, or at the end of the turn and the item. A changed default of a new AW version changes no saved choice, so it applies at the next item only. A new agent, folder or device gives a new conversation. A new host, permission mode or agent option opens the same conversation with `--resume`. The save of the person is the person action. An update restarts nothing. A session of an earlier AW version was a closed session, so it starts a new conversation at its next item.
9. **Orca runs a topic in any folder.** The folder can be no git repository: AW adds it to Orca with `--kind folder`. When Orca is off or missing on the device, AW uses tmux and writes the cause in the health of the topic.
10. **The topic is in the card.** `inbox.card_added` and `inbox.card_updated` get `topic`. The device that has an older card in its `card_sessions` writes the topic once with `inbox.card_updated`.
11. **`card_add` has `replaces`.** The agent gives the ids of the old cards. AW adds the new card, then writes `inbox.card_invalid {card, reason, replaced_by}` for each old card. The fold copies the messages and the task links of the old card to the new card, so the original words stay (principle 8) and a second task is refused. `card_invalid` alone is for a card that needs no new card. Alternative: only `card_invalid` with a link. Rejected: the agent must make many calls, and a stop between them leaves 2 cards.
12. **A person event makes a card valid.** `inbox.card_valid {card}` is its own event, as `inbox.card_project` is. The messages that the new card got stay there.
13. **A thread of an invalid card** goes to the card that replaced it. With no such card, the batch gives the thread with no card.
14. **Status of all topics.** The source status merges the sessions of the health of each topic device, with the `device` in each item.
15. **Start opens the session at once.** The first input is a notice when no message waits. AW sends the next item after the first turn event, because a terminal that starts can lose input.
16. **"Run again" is an ask.** The button of a card writes `inbox.ask` with a fixed text. So it needs no new event, and an older device shows it as an ask.

## Risks / Trade-offs

- [A message can contain an instruction for the agent (prompt injection), and the agent can run commands] → The dialog shows a warning for "Skip permissions", which is the default. With "Default", AW refuses each command that needs an approval. The guide says that a message is data, and that only the instruction of the person gives work. The guard and the caller rule protect the AW state and the person actions. AW cannot protect the other files and accounts of the user.
- [The default model can cost more than `haiku`] → The person selects a model for each topic. The release note says it.
- [A device with an older AW version does not show the cards of another device] → The events stay in the log. The update shows them.
- [A lost Stop hook leaves the turn open] → The block of the topic shows "Working" with the time, and Stop then Start opens it again. The end of the pane also ends the turn.
- [Orca shows no screen to AW] → The hooks give the turn state. AW sends the text with the Orca submit command.
- [Two devices read one account] → Each reads only the conversations of its topics.

## Migration Plan

1. Update each device. The old topics keep their settings. Their sessions get the tools of the user at the next item.
2. To go back, install the earlier version. It ignores the new fields and the new events, and the collecting device then runs all topics again.
