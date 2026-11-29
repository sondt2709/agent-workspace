## Context

`CardDialog.tsx` shows an Inbox card in an MUI `Dialog` with `maxWidth="md"` and `fullWidth`. The content is a `Stack` of blocks. The summary (`Typography`) and the `Box` around each message (`MarkdownText`) have `maxWidth: "68ch"`. The suggestion box (`Box2`), the suggested answer and "Ask the agent" have no limit.

## Goals / Non-Goals

**Goals:**
- All text blocks of the card dialog have the same width: the width of the dialog content.

**Non-Goals:**
- No change of `MarkdownText` (other screens use it).
- No change of the Android Inbox. It has no such limit.

## Decisions

- Remove the `maxWidth: "68ch"` of the summary and of the messages. Alternative: give all blocks a 68ch limit. Not chosen: the dialog is at most 840 px wide (`md` of the theme breakpoints), so the lines stay short enough, and the boxes with a border would look narrow.
- `MarkdownText` already scrolls a wide `pre` and `table` with `overflowX: "auto"`, and breaks long words with `overflowWrap: "anywhere"`. So the dialog does not scroll sideways.

## Risks / Trade-offs

- [Long lines on a wide window] → The dialog is at most 840 px wide, so a line has at most about 100 characters.
