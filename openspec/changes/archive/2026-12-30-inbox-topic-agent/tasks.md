## 1. Contract and merge

- [x] 1.1 Add the fields of `topicSession`, `topic` of `inbox.card_added` and `inbox.card_updated`, the events `inbox.card_invalid` and `inbox.card_valid`, and `device`, `notice`, `working_since` of `healthInboxSession` in `shared/schema/src/inbox.ts`. Generate the schemas, the samples and the Kotlin classes.
- [x] 1.2 Add cases to `contracts/fixtures/merge/`: a topic on another device, a card with a deleted topic, invalid, valid, a merge of 2 cards, a replacing card of another topic. Add cases to `contracts/fixtures/inbox/cards.json`: topic, invalid, the counts. See both languages fail.
- [x] 1.3 Change the fold in `shared/core/src/merge/inbox.ts` and `CardView`.
- [x] 1.4 Change the fold in `InboxFold.kt`.
- [x] 1.5 Add the topic filter, the invalid filter and the unread counts to `shared/client/src/inbox.ts` and `InboxCards.kt`. Add `topicDevice` and the defaults of a session to `shared/client/src/inbox-plan.ts`.

## 2. Session of a topic

- [x] 2.1 Remove `UNTRUSTED_MODEL` from the Claude Code plugin, and pass the agent options to the session.
- [x] 2.2 Start the session with the choices of the topic in `daemon/src/inbox/triage.ts`: the folder check, the host with the Orca fallback, the plugin launch, the guide as context, `purpose` in `launch.json`.
- [x] 2.3 Refuse a permission request and a question tool of an Inbox session in `aw-hook.ts`.
- [x] 2.4 Add the panes of the Inbox sessions to the caller rule. Add the `aw source` and `aw inbox` write commands to the person commands.
- [x] 2.5 Restart a session between 2 items when its settings change.
- [x] 2.6 Remove the closed session and "Agent access": each topic runs a normal agent session.
- [x] 2.7 Open the session at Start. Apply saved settings to an idle session at once. Use "Skip permissions" as the default.

## 3. Collector and tools

- [x] 3.1 Run the topics of this device only: the read, the sessions, the replies, the pushes, the asks, and the write of a missing topic.
- [x] 3.2 Read the turn hooks. Send nothing while a turn runs. Use the time limit of the topic, and give the cause of `waiting`.
- [x] 3.3 Merge the health of the topic devices for the source status.
- [x] 3.4 Add `inbox_cards`, `inbox_card` and `card_invalid`, `replaces` of `card_add`, the instruction and the topic boundary. Write the guide of the agent.
- [x] 3.5 Add the fields to the local API and the CLI. Generate `contracts/openapi.yaml`.
- [x] 3.5a Keep a "Run now" that comes during a turn for the next batch.
- [x] 3.6 Add an e2e test with the fake agent: a topic that works longer than the limit, a refused person route, a merge of cards.

## 4. Apps

- [x] 4.1 Desktop topic dialog and topic block.
- [x] 4.1a Use one set of session fields (`SessionFields.tsx`) in the topic dialog, New task, the Inbox card and Start session.
- [x] 4.1b Use fixed labels in the desktop app and the phone app. Put the explanation of a label behind an info icon (`InfoLabel`).
- [x] 4.2 Desktop Inbox: topic, filters, counts, invalid card, stopped session row.
- [x] 4.2a Add "Run again" to the desktop card.
- [x] 4.3 Phone Inbox: topic, filters, counts, invalid card, "Mark valid", the stopped rows of each topic device.
- [x] 4.4 Check the desktop and the phone screens, and take screenshots.

## 5. Documents and checks

- [x] 5.1 Write `docs/decisions/2026-12-30-inbox-topic-agent.md`. Update the decision of 2026-11-27, `docs/design.md`, `docs/architecture.md` and `README.md`.
- [x] 5.2 Run `task check`, the e2e tests on Linux and macOS, and `task leakcheck`.
- [x] 5.3 Run one real session on a Linux computer with a cheap model and a private test topic. Check that no approval prompt waits.
- [x] 5.4 Add a folder that is no git repository to Orca with `--kind folder` in `plugins/host-orca`, so that a topic can run in Orca in any folder.
