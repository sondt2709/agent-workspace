# project-instructions Specification

## Purpose
One free text per project that a person writes once, and that each agent session of the project gets word for word in its SessionStart context (project-instructions).
## Requirements
### Requirement: One instructions text per project
Each project SHALL have at most one instructions text, the knowledge rule file `projects/<project>/rules/instructions.md`. Only a person SHALL change it. AW SHALL refuse a write whose body (the text after the front matter, with no space at the ends) is longer than 6,000 characters, with `invalid_input`.

#### Scenario: A person writes the instructions
- **WHEN** a person runs `aw project edit demo --instructions-file notes.md`
- **THEN** AW writes `projects/demo/rules/instructions.md` with the text of `notes.md`, as the human of this device, with a history entry

#### Scenario: An agent writes the instructions
- **WHEN** an agent session runs `aw kb write projects/demo/rules/instructions.md`
- **THEN** AW refuses it with 403 `refused`, as for each rule file

#### Scenario: The text is too long
- **WHEN** a person writes an instructions body of 6,001 characters
- **THEN** AW refuses it with `invalid_input`, and the message names the limit of 6,000 characters

### Requirement: Each session of the project gets the instructions
AW SHALL put the instructions body word for word in the SessionStart context of each new and each resumed session of a task of the project, in a section "## Project instructions" after the open gates and before the knowledge. A project with no file or an empty body SHALL get no section. The knowledge list SHALL NOT list the instructions file. When the context is longer than 10,000 characters, AW SHALL shorten the knowledge list and keep the instructions.

#### Scenario: A new session
- **WHEN** a person starts a session of a task of a project whose instructions are "Use the test server ubuntu-01"
- **THEN** `context.md` of the session has "## Project instructions" followed by "Use the test server ubuntu-01", and "Read now" does not list `projects/demo/rules/instructions.md`

#### Scenario: A changed text and a resume
- **WHEN** a person changes the instructions and then resumes a session of the project
- **THEN** the new `context.md` has the new text

#### Scenario: No instructions
- **WHEN** a project has no instructions file
- **THEN** the context has no section "Project instructions", and the rest of the context does not change

#### Scenario: A long text
- **WHEN** the instructions have 6,000 characters and the knowledge list is long
- **THEN** the context keeps the full instructions, cuts the knowledge list, and ends with the line that names `aw kb context`

### Requirement: The desktop edits the instructions
The desktop Project settings SHALL show a multi-line field "Instructions" with the current text of the file. "Save instructions" SHALL write the text when it changed, with the hash that the form loaded as the base. A conflict SHALL show the error and SHALL NOT overwrite the newer text.

#### Scenario: Edit and save
- **WHEN** a person types a text in "Instructions" and clicks "Save instructions"
- **THEN** AW writes the file, and the field shows the text when the person opens the project again

#### Scenario: A newer change on another device
- **WHEN** another device changed the file after the form loaded it, and the person clicks "Save instructions"
- **THEN** the desktop shows the conflict error, the file keeps the newer text, and the field keeps the text of the person

