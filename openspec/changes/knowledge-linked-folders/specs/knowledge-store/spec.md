## MODIFIED Requirements

### Requirement: Session context
`buildContext` SHALL select the shared files and the files of the task's project. "Read now" SHALL have the rules, the `always` files, the `manual` files that the title or the first message names, and the `files` files with a glob that matches a task path. The task paths SHALL be the given paths and the paths named in the title and the first message (`namedPaths`: a token with a `/` or a file extension, with no URL, at most 200). "Read when relevant" SHALL list the `auto` files with their description, and "Read before you change matching files" SHALL list the other `files` files with their globs. When the size of "Read now" is over the load limit (default 40,000 characters), it SHALL drop files in the reverse priority order and give a warning for each dropped file. "Read when relevant" SHALL list the items of people first, by path, then the learned items, the newest first. The line of a linked folder SHALL have the description, the path on this computer, the start file, and the state when the folder is not complete or not available. When the context has a linked folder, it SHALL say how to name one of its files for another computer: `<name>/<file>`. The text SHALL be at most 9,000 characters; a list that does not fit SHALL end with a warning line and the count of the files that are not listed.

#### Scenario: Over the budget
- **WHEN** the "Read now" files are 52,000 characters and the limit is 40,000
- **THEN** the context drops the files of the lowest priority until the sum fits, and each dropped file has a warning with its size and the limit

#### Scenario: Files mode
- **WHEN** a file has `apply: files` and `globs: ["src/api/**"]`, and the task path is `src/api/invoice.ts`
- **THEN** the file is in "Read now"

#### Scenario: Path named in the first message
- **WHEN** a file has `apply: files` and `globs: ["src/api/**"]`, no path is given, and the first message is "Fix the rounding in `src/api/invoice.ts`."
- **THEN** the file is in "Read now" with the reason "a task path matches src/api/**"

#### Scenario: URL is not a path
- **WHEN** the first message names only `https://example.com/src/api/x.ts`
- **THEN** no task path matches `src/api/**`

#### Scenario: Many learned items
- **WHEN** a project has 120 learned items and one shared guide, and the list does not fit
- **THEN** the guide and the newest learned item are in the text, and the oldest learned items are not listed

#### Scenario: Linked folder on a remote computer
- **WHEN** a session starts on `ubuntu-01`, and the workspace has the linked folder `team-notes` with the start file `README.md`
- **THEN** the line has the path on `ubuntu-01` and "Start with README.md", and not the path on `macbook-pro`

#### Scenario: First sync
- **WHEN** the linked folder still syncs on this computer
- **THEN** its line says "still syncing, some files are missing"

### Requirement: Search
`search(q, {scope, limit})` SHALL return the files whose path or text has each term of the query (any letter case), with a score and the first matching line, sorted by score. It SHALL also search the linked folders of the scope that exist on this computer: each text file of at most 1 MiB that the ignore rules do not ignore. Such a result SHALL have the path `<name>/<file>` and the absolute path on this computer. A linked folder SHALL NOT delay the other knowledge operations.

#### Scenario: Two terms
- **WHEN** a person searches "invoice reset"
- **THEN** each result has both words, and the result with more matches is first

#### Scenario: Text in a linked folder
- **WHEN** `docs/plan.md` in the linked folder `team-notes` has the word "invoice", and an agent runs `aw kb search invoice`
- **THEN** the result has `team-notes/docs/plan.md`, the line and the absolute path of the file

#### Scenario: Ignored file
- **WHEN** an ignored file in the linked folder has the word "invoice"
- **THEN** the search does not return it
