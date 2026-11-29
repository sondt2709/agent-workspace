## 1. Topics

- [x] 1.1 Add `topics[]` (`topicInbox`, `topicSession` with no model) to `source.configured` in `shared/schema/src/inbox.ts`, optional with no default. Keep `projects[]` and `no_project` of the earlier build for reading. Run `pnpm schema:generate`.
- [x] 1.2 Add tests for `inboxPlan` in `shared/client/src/inbox-plan.test.ts`: the topic form, the first form (sets of projects, Other, Direct messages, the direct messages off, the channel mode, the pause, no model), the form of the earlier build, `topicId`. See them fail.
- [x] 1.3 Write `inboxPlan`, `topicOn`, `topicHasItems`, `topicId` and `sessionOf` in `shared/client/src/inbox-plan.ts` (`@aw/client/inbox-plan`).
- [x] 1.4 Write `topics` in `sourceBody`, `sourceView` and `sourceInputOf` of `shared/client/src/inbox-api.ts`, and `sessions[].topic` in the health. Run `pnpm api:generate`.

## 2. Collector

- [x] 2.1 Change the collector tests: routing to topics (a channel in 2 topics, the 2 items, a stopped topic), one card for each topic, the topic of an older card, a new level of one topic, the old triage session, the session of a gone topic. See them fail.
- [x] 2.2 Keep the state of each topic session in `daemon/src/inbox/collector.ts`. Stop the old triage pane and each session of a gone topic, and route their waiting messages again.
- [x] 2.3 Route each read message to the topics with `inboxPlan`. Read only the conversations of the started topics.
- [x] 2.4 Send the batches and the asks of each topic. Give the health `sessions[]`.

## 3. Sessions, tools, model

- [x] 3.1 Give `TriageSession` the topic, its projects and their checkouts from `bindings.yaml`, and no model. Add a test.
- [x] 3.2 Let the Claude Code plugin select `--model haiku` for a session of untrusted input with no model. Add a test.
- [x] 3.3 Change the triage MCP tools: the token gives the topic; `inbox_batch` gives the projects of the topic; `card_add` sets the project with the rule of the topic.
- [x] 3.4 Update the e2e test `daemon/src/inbox/inbox.e2e.test.ts` and the `aw source` commands (`topic add|set|remove`, `read --topic`, `start|stop`).

## 4. Sources page

- [x] 4.1 Add tests to `Sources.test.tsx`: the topic blocks, the projects, the vertical list, the items, the read level, Remove, Start and Stop, New topic, the settings, Delete topic, the picker, the older forms, no model. See them fail.
- [x] 4.2 Rewrite `Sources.tsx` like the prototype (version 3).
- [x] 4.3 Update `docs/design.md` 8.3.4.

## 5. Remove a source

- [x] 5.1 Add "Remove source" with a confirm dialog to the Mattermost box, and `aw source remove`. Return the written view from `configureSource`, also for a removed source.
- [x] 5.2 Add tests: the page (cancel, remove, the Connect form), the collector (the sessions stop), the e2e (the CLI, the card stays). See them fail.

## 6. Markdown

- [x] 6.1 Add a test to `Inbox.test.tsx`: bold, a link, code and a line break in a message, Markdown in an answer and in the suggested answer. See it fail.
- [x] 6.2 Show the texts of the card dialog with `MarkdownText` and `remark-breaks` (`breaks`).

## 7. Check

- [x] 7.1 Run `task check` in `shared`, `daemon`, `desktop` and `plugins`. Run the inbox e2e test.
- [x] 7.2 Build and install awd and the desktop app. Check the page with the real source of the earlier build.
