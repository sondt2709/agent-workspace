## 1. Failing test

- [x] 1.1 Add `MarkdownTableTest` (Robolectric): the short column is narrower than the long column, and the long cell shows its full text on 2 or more lines. Run it on the base code and keep the failure output.

## 2. Table component

- [x] 2.1 Add the column-width rule as a pure function with a JVM test (48 dp to 240 dp, plus padding).
- [x] 2.2 Add `MarkdownTable.kt`: a custom `Layout` with the measured column widths, wrapped cells, equal row heights, borders and the horizontal scroll.
- [x] 2.3 Use the table component in `MarkdownText` with `markdownComponents(table = ...)`.
- [x] 2.4 Add a test that a table has its full height in its first frame.
- [x] 2.5 Check that each phone place with Markdown uses `MarkdownText`: the Activity message (`ClampedText`), the gate text and the proposal card (`GateText`), the full screen proposal (`ProposalView`) and the task description. Add a test that renders a table in each place.

## 3. Verify

- [x] 3.1 Record the Roborazzi screenshots (`task android:screenshots:record`) and compare before and after.
- [ ] 3.2 Check the table on an emulator of my own (Pixel 9, awd with the fake agent): screenshot, row heights, scroll up in small steps.
- [ ] 3.3 Run `task android:check` and `task leakcheck`.
