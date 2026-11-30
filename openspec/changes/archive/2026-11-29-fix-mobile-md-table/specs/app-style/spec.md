## ADDED Requirements

### Requirement: Phone Markdown tables
A Markdown table on the phone SHALL give each column the width of its widest cell, from 48 dp to 240 dp. The text of a cell SHALL wrap to more lines and SHALL NOT end with "…". All cells of a row SHALL have the height of the tallest cell. A table that is wider than its container SHALL scroll horizontally. A table SHALL have its full height in its first frame.

#### Scenario: Short and long columns
- **WHEN** an agent message has a table with the columns "#" and "Note", and a "Note" cell has 60 characters
- **THEN** the "#" column is narrower than the "Note" column

#### Scenario: Long cell text
- **WHEN** a cell has text that is wider than 240 dp
- **THEN** the cell shows all of its text on 2 or more lines, with no "…"

#### Scenario: Wide table
- **WHEN** the columns of a table are wider than the screen together
- **THEN** the person scrolls the table horizontally to see the last column
