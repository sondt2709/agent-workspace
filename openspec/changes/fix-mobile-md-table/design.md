## Context

The phone renders Markdown with `multiplatform-markdown-renderer` 0.46.0, the newest release. Its `MarkdownTable` gives each column `weight(1f)` in a table of `columns * 160 dp`, and each cell has `maxLines = 1` and `TextOverflow.Ellipsis`. The Orca phone app (`mobile/src/components/markdown/blocks/mobile-markdown-table-columns.ts`) sizes each column to its widest cell, from 48 to 220 px, wraps the text, and scrolls a wide table horizontally.

## Goals / Non-Goals

**Goals:**
- A column is as wide as its text needs, within 48 dp to 240 dp.
- A cell shows its full text on more lines.
- A table has its full height in its first frame (docs/design.md 8.19, `ScrollBackTest`).

**Non-Goals:**
- No change to the desktop table.
- No change to the other Markdown elements.

## Decisions

1. Keep the library and replace only the table with `markdownComponents(table = ...)`. A different library changes all Markdown output and needs a full UI check again.
2. Measure the text with the Compose `TextMeasurer` during the layout of a custom `Layout`, not with an estimate as Orca does. The width of a column is the largest max intrinsic width of its cells plus the cell padding, clamped to 48 dp and 240 dp. The height of a row is the tallest cell of the row.
3. Draw each cell with `MarkdownTableBasicText` of the library and `maxLines = Int.MAX_VALUE`, so bold, code and links in a cell keep the library style.
4. When the sum of the column widths is less than the available width, the table keeps its content width. When it is more, the table scrolls horizontally.
5. Keep the column-width rule a pure function, so a JVM test checks it with no layout.

## Risks / Trade-offs

- [A table with many long columns is wide] → The table scrolls horizontally, as on the desktop and in Orca.
- [A future library release changes `MarkdownTableBasicText`] → The JVM tests and the screenshot test fail at the update.
