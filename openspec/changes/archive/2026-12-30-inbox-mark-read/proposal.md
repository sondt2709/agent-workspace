## Why

The Inbox is slow to clean up and hard to read. A person can mark only one card read at a time. The date of a card breaks into 2 lines, has no time, and can show the wrong day. A title and a quoted message can show raw Markdown.

## What Changes

**Read state**
- A person selects cards, or all cards of the list, and marks them read in one step. "Undo" makes these cards unread again. The desktop and the phone have it.
- The local API gets a route that sets the read state of many cards with one merge.
- `aw inbox read` and `aw inbox unread` accept more than one card.

**Time**
- Each card time shows the date and the time in the time zone of the device, on one line, in the list and in the card.
- On the desktop, the pointer over a time shows the full date, the seconds and the time zone.

**Text**
- AW removes the Markdown marks from the title of a card, the title of the suggested task and the quoted message. This works for the existing cards too, and for a link that the source cut.
- The line under the title of an open card starts at the same place as the title.

## Capabilities

### New Capabilities

### Modified Capabilities
- `inbox-cards`: the selection, "Mark read" for many cards, "Undo", the card times and the plain titles.
- `local-api`: the route that sets the read state of many cards.
- `aw-cli`: more than one card for `aw inbox read` and `aw inbox unread`.

## Impact

- Desktop: `Inbox.tsx`, `CardDialog.tsx`, the preload channel `setCardsRead`.
- Phone: `InboxScreens.kt`, `AwApp.kt`, `AppViewModel.kt`, `PhoneActions.kt`.
- `daemon/src/inbox/service.ts`, `daemon/src/api/inbox-routes.ts`, `daemon/src/cli/inbox.ts`, `contracts/openapi.yaml`.
- Shared rules in `shared/client/src/inbox.ts` and in `android/control`, with the same fixtures in `contracts/fixtures/inbox/`.
- No change of a file format, an event or a dependency.
