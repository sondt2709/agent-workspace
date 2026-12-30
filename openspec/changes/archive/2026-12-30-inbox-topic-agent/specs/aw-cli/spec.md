## MODIFIED Requirements

### Requirement: Inbox and source commands
The `aw` CLI SHALL have `aw inbox list [--unread] [--all] [--invalid] [--topic <topic>]`, `aw inbox show <card>`, `aw inbox read|unread|done|undone|valid <card>`, `aw inbox reply <card> <text>`, `aw inbox ask <card> <text>`, `aw inbox run`, `aw source show`, `aw source set mattermost --url <url> --credential <name> --collector <device>`, `aw source conversations`, `aw source remove [source]`, `aw source topic add <name> [--project <slug>...]`, `aw source topic set <topic> [--name <name>] [--project <slug>...] [--no-projects] [--direct on|off] [--mentions on|off] [--device <device>|--no-device] [--agent <name>] [--access sort|full] [--host tmux|orca] [--folder <path>] [--permissions default|accept_edits|skip] [--option <key>=<value>...] [--limit <minutes>] [--instruction-file <file>]`, `aw source topic remove <topic>`, `aw source read <conversation> all|tagged|off --topic <topic>`, `aw source start|stop <topic>` and `aw source resume <topic> [--source <source>]`. `aw source resume` SHALL write `inbox.session_requested {source, topic, request, action: "resume"}` for a topic whose session stopped by itself. `aw source read` with `off` SHALL remove the conversation from the topic. Each command SHALL call the same service as the local API route. The commands of `aw source` that write, and the commands of `aw inbox` that write, SHALL be commands of a person.

#### Scenario: List unread cards
- **WHEN** the person runs `aw inbox list --unread`
- **THEN** the CLI prints one line per unread open card: the short id, the category, the urgency, the project and the title

#### Scenario: Add a topic with a channel
- **WHEN** the person runs `aw source topic add Billing --project billing-api`, `aw source read ~billing all --topic billing`, then `aw source start billing`
- **THEN** `aw source show` prints `billing: Billing · started` with `projects billing-api` and the line `all ~billing (channel)`

#### Scenario: Resume a topic session
- **WHEN** the session of Billing stopped by itself and the person runs `aw source resume billing`
- **THEN** the CLI prints `Requested: resume the session of Billing (request <id>)`, and the collecting awd opens the session once

#### Scenario: Topic on a remote computer
- **WHEN** the person runs `aw source topic set reviews --device ubuntu-01 --access full --folder /work/reviews --option model=sonnet`
- **THEN** `aw source show` prints `ubuntu-01`, `full access`, `/work/reviews` and `model=sonnet` for the topic Reviews
