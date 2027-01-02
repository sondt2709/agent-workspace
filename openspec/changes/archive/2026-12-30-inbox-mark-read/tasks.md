## 1. Failing tests for the bugs

- [x] 1.1 Add `contracts/fixtures/inbox/times.json` and `plain-text.json`. Add tests for the time, the plain text and the padding of the open card. Keep the output of the failures on the base code.

## 2. Shared rules, API and CLI

- [x] 2.1 Add `cardTime`, `fullTime` and `plainText` to `shared/client/src/inbox.ts`.
- [x] 2.2 Add `setCardsRead` to `daemon/src/inbox/service.ts` with tests: changed cards only, an unknown card, one merge.
- [x] 2.3 Add the route, the client method and `contracts/openapi.yaml`. Test the 403 of an agent token.
- [x] 2.4 Accept more than one card in `aw inbox read` and `aw inbox unread`. Show plain titles in the CLI and the push.

## 3. Desktop

- [x] 3.1 Show the card times on one line with the full time in a tooltip, in the list and in the open card.
- [x] 3.2 Align the line under the title with the title. Show the plain titles and quotes.
- [x] 3.3 Add the checkboxes, the selection bar, "Mark read" and "Undo", with tests.

## 4. Phone

- [x] 4.1 Add the time rule and the plain text rule to `android/control` with the shared fixtures, and use them in the Inbox.
- [x] 4.2 Add `setCardsRead` to `PhoneActions.kt` with tests.
- [x] 4.3 Add the selection with a long press, "Select all", "Mark read" and "Undo", with JVM layout tests.

## 5. Documents and checks

- [x] 5.1 Update `docs/design.md` 8.3.3.
- [x] 5.2 Run `task check` and `task leakcheck`.
- [x] 5.3 Check the desktop app at 1000 px and 400 px, and the phone app on an emulator. Take screenshots.
