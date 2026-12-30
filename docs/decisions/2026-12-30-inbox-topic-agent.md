# Decision: The agent of an Inbox topic can do the work, on the computer that the person selects

| Item | Value |
|---|---|
| Date | 2026-12-30 |
| Status | Accepted by the product owner (the gate of 2026-12-30) |
| Changes | Items 6 and 7 of `2026-11-27-inbox-and-tasks.md`; `../design.md` 8.3.3 and 8.3.4; `../architecture.md`; `../prd.md` SIG-01 to SIG-11; openspec change `inbox-topic-agent` |

## Request
The agent of a topic could only sort messages into cards. It ran on the collecting computer, with a fixed model and no tools of the person. The person asked for these changes:
- The agent does the work that the instruction of the topic describes, for example a code review.
- The session of a topic runs on the computer that the person selects, with the same choices as a task session.
- The cards show their topic, and the agent keeps the cards of its topic correct.

## Decision
1. **Each topic selects its session.** The choices are the computer, the agent, tmux or Orca, the folder, the permissions, the options of the agent plugin and the time limit of a batch. AW names no model: the default is the default of the agent.
2. **The session of a topic is a normal agent session.** It has its tools, and the skills, the settings and the MCP servers of the user, as a task session has. The instruction says what the agent does. AW has no second setting that limits the agent. With no folder, AW keeps one for the topic.
3. **A message is data.** The messages come from other people, and a message can contain an instruction for the agent. The guide of the agent says that only the instruction of the person gives work. The default permission mode is "Skip permissions", as in New task, because "Default" stops the work that the instruction asks for. The dialog shows a warning.
4. **An Inbox session never waits at a terminal.** AW refuses each permission request and each question of the agent, and tells the agent to write the open point in the card. The person gives more rights with allow rules in the folder, or with "Skip permissions". A saved setting applies at once when the agent is idle.
5. **An Inbox session is not the person.** The local API refuses each person action of a process of an Inbox session, as it does for a task session.
6. **The current instruction comes with each batch.** A batch is the set of new messages that AW sends to the agent at one time. A change of the instruction needs no restart.
7. **AW sends nothing while the agent works.** The turn hooks of the agent give the state. AW sends a batch again at the next schedule when the agent did not end it, and did nothing for the time limit (default 10 minutes).
8. **Each topic has one computer.** Only that computer reads the messages of the topic, runs its session, posts the replies and sends the pushes of its cards.
9. **The topic is the limit of the agent.** The agent reads and changes only the cards of its topic. It can merge cards into a new card, and mark a card invalid with a reason. It cannot delete a card. A person can make a card valid again.
10. **AW has no tool that posts to the source for the agent.** The agent can post with its own tools, for example an MCP server of the user. A reply of the person stays one click of the person.
11. **AW creates no task from a message by itself.** The rule "only a person starts a session" stays (`2026-11-29-agent-session-link.md`). Start of a topic is the person action: it opens the session at once.

## Reasons
- The instruction of a topic is enough to describe the work. A second set of automation rules is not necessary.
- A remote computer does the work while the laptop is closed (principle 2).
- The agent of a topic is the same agent as the agent of a task. An access level that AW adds makes the settings harder, and stops work that the instruction asks for.
- A card that is wrong or old hides the correct one. An invalid card keeps the original words, so the person can check the agent.

## Not in this decision
- Start, Stop and the settings of a topic on the phone.
- An answer from the phone to a permission request of an Inbox session.
- A limit on what the agent can do in the accounts of the user. The permissions of the agent are the limit.
