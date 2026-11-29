## Why

The Inbox card dialog of the desktop app limits the summary and each message to a width of 68 characters (`maxWidth: "68ch"`). The suggestion box, the suggested answer and "Ask the agent" use the full width of the dialog. So the text of the messages stops at about two thirds of the dialog, and the card looks broken.

## What Changes

- The summary and the messages of the card dialog use the full width of the dialog, like the other blocks.
- A table or a code block that is wider than the dialog keeps its own horizontal scroll.
- No change of a file format, an API or the Android app.

## Capabilities

### New Capabilities
None.

### Modified Capabilities
- `inbox-cards`: the "Desktop Inbox" requirement says that all text of the card dialog uses the width of the dialog.

## Impact

- `desktop/src/renderer/src/components/CardDialog.tsx`: 2 style values.
- `desktop/src/renderer/src/components/Inbox.test.tsx`: one new test.
- No new dependency.
