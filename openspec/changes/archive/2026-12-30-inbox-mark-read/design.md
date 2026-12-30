## Context

`POST .../inbox/cards/{card}/state` writes one event and then merges the workspace. On a Mac with 12 cards, 60 calls took 6.2 s in sequence and 4.9 s in parallel. The merge after each write takes the time.

The desktop list has a time column of 64 px. A date of 10 characters does not fit in all cases. `cardTime` takes the day "today" from the device time, but the date from UTC. The phone shows only `HH:MM` in UTC.

A source gives the first 200 characters of the quoted message. The cut can be inside a Markdown link.

## Goals / Non-Goals

**Goals:**
- Mark many cards read with one request and one merge.
- The same times and the same plain text on the desktop and the phone.

**Non-Goals:**
- Done, category or project for many cards.
- A change of the stored titles and quotes. AW keeps the original words.
- Markdown in the messages, the asks and the answers. They stay as they are.

## Decisions

1. **One route for many cards.** `POST /v1/workspaces/{ws}/inbox/cards/read` takes `{cards, read}` and replies `{changed}`. It checks each card first. An unknown card gives 404, and the route writes nothing. Then it writes one `inbox.card_set` for each card whose read state is different, in one `service.write`, so there is one merge. Alternative: many calls of the current route. It takes about 0.1 s for each card.
2. **The client sends the card ids.** "All" is the list that the person sees, with its filters. A card that arrives later stays unread. Alternative: "mark all" on the server. It could mark a card that the person did not see.
3. **"Undo" uses `changed`.** Only the cards that were unread become unread again.
4. **The checkbox column is always visible.** Each title starts at the same place, and the selection works with a keyboard and a narrow window. While cards are selected, the selection bar replaces the filter bar. The phone has no column: a long press starts the selection.
5. **The row is a container with a checkbox and a button.** A checkbox inside a button is not valid HTML.
6. **One time rule in 2 languages.** `cardTime` gives `Today 10:41`, `Yesterday 10:41`, `28 Dec 10:41`, or `28 Dec 2025 10:41` for another year. `fullTime` gives `Mon 28 Dec 2026, 10:41:05 GMT+7`. Both take the time zone as an argument, so the tests do not depend on the computer. The month names are fixed, because the names of the platforms are different.
7. **A small own rule removes the Markdown marks.** A Markdown parser does not know a link that is cut, so it would show the raw text. The rule removes the marks of links, images, bold, italic, strikethrough, code, headings and quotes. It does not change `snake_case`, `#407` and `~billing`. It runs when the app shows the text, so the old cards are correct too.
8. **Below 840 px the time is under the title.** A date and a time in a column would leave little space for the title.

## Risks / Trade-offs

- [A rule for Markdown can remove a character that is not a mark] → The fixture has cases for text that must not change. The stored text does not change.
- [A device with an older AW version] → It reads `inbox.card_set` as before. No migration.
- [Many cards in one request] → At most 5000 cards.

## Migration Plan

None. To roll back, install the earlier version. The events are the same.
