## Why

A person writes the same information in many tasks of a project: test servers, rules, links, steps. Each new task needs it again. AW must keep this text per project and give it to each agent of the project.

## What Changes

- Each project gets one free Markdown text, "Project instructions". It is the knowledge rule file `knowledge/projects/<project>/rules/instructions.md`.
- AW puts the text word for word in the SessionStart context of each session of a task of the project, in the section "Project instructions". AW does not read or interpret the text.
- "Read now" does not list the file again.
- A write of the file refuses a text over 6,000 characters.
- The desktop Project settings gets the section "Instructions" with a multi-line field and the button "Save instructions". It writes the file with the hash that the form loaded.
- `aw project edit <slug> --instructions-file <path>` writes the file (`-` reads stdin).
- Only a person changes the file (the existing rule of rule files). History, Undo and sync come from the knowledge store.
- The phone does not edit the text in this change.

## Capabilities

### New Capabilities
- `project-instructions`: the text of each project, its edit on the desktop and in the CLI, its limit, and its place in the session context.

### Modified Capabilities
None. The knowledge store, the session context and the project settings keep their requirements. The new capability adds to them.

## Impact

- `shared/schema`: the path and the limit of the instructions file.
- `plugins/kb-files`: the context builder leaves the file out of "Read now".
- `daemon`: the knowledge service reads and checks the file; the session manager adds the section to `context.md`; the CLI option of `aw project edit`.
- `desktop`: the calls `projectInstructions` and `writeProjectInstructions` in the main process; the section in `ProjectSettings.tsx`.
- `docs/phase-1.md`, `docs/workflow.md`: the new section of the session context.
- No schema change, no new API route, no new dependency.
