## Why

On the phone, a Markdown table gives each column the same 160 dp width, and each cell shows one line that ends with "…". A short column takes as much space as a long column, and the person cannot read the full text of a long cell.

## What Changes

- The phone draws a Markdown table with its own table component in each place that shows Markdown (Activity messages, gate texts, the proposal card, the full screen proposal, the task description), in place of the table of `multiplatform-markdown-renderer`.
- Each column is as wide as its widest cell, from 48 dp to 240 dp.
- The text of a cell wraps to more lines. It never ends with "…".
- A table that is wider than the screen scrolls horizontally.
- The table has its full height in its first frame, so a list does not move when the person scrolls up.

## Capabilities

### New Capabilities

### Modified Capabilities
- `app-style`: add the requirement "Phone Markdown tables" for the column width and the text wrap.

## Impact

- `android/app/src/main/kotlin/com/agentworkspace/android/ui/MarkdownText.kt` and a new `MarkdownTable.kt`.
- No new dependency. No change to the desktop, awd or the contracts.
