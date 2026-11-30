## Context

A project has shared settings in `tasks/projects/<project>/project.yaml`. The knowledge store has project rule files in `knowledge/projects/<project>/rules/`. Only a person can change a rule file. The store keeps the history and gives Undo. The SessionStart context (`daemon/src/sessions/context.ts`, at most 10,000 characters) lists each rule file under "Read now" by its path. The agent must open the file itself. The desktop has no editor for knowledge files. The phone has no project settings screen.

## Goals / Non-Goals

**Goals:**
- One free text per project that each agent session of the project gets word for word.
- A person edits it on the desktop and in the CLI.
- History, Undo and sync with no new store.

**Non-Goals:**
- AW does not parse the text or check its items at a step.
- No phone editor in this change (a follow-up task).
- No workspace-wide instructions (the shared rules exist for that).

## Decisions

1. **A knowledge rule file, not a field of `project.yaml`.** The file `projects/<project>/rules/instructions.md` gets history, Undo, the person-only rule and the conflict rule of the knowledge store. A field of `project.yaml` has no history, and a conflict keeps one whole document. The person approved this choice (AW-9).
2. **The text goes in the context, not in the first input.** AW writes `context.md` at each new session and at each resume, so a moved, resumed or compacted session gets the newest text. The first input is sent only once.
3. **Place and size.** The section "## Project instructions" comes after "## Open gates" and before the knowledge list. The existing cut at 10,000 characters shortens the knowledge list at the end and names `aw kb context`. A write of a body over 6,000 characters (the text after the front matter, with no space at the ends, as the context gets it) is refused with `invalid_input`. A file that an editor made longer is cut at 6,000 characters in the context, with a line that names the file. The approved proposal said 8,000. The task fields, the rules and the gates use about 2,100 characters, so 8,000 does not fit below the 10,000 limit of Claude Code. 6,000 fits with room for the gates.
4. **No double listing.** The context builder of `kb-files` leaves the instructions file out of "Read now", so its size does not use the budget.
5. **The edit reuses the knowledge write.** The CLI calls the existing `writeKnowledgeFile` route (`KnowledgeClient.write`). The desktop renderer gets 2 narrow calls, `projectInstructions` and `writeProjectInstructions`, with a project slug and no free path. The main process makes the path and calls the same route. The desktop sends `base` (the hash that it loaded, or null when no file exists), so a newer change of another device gives a conflict error and is not overwritten. After a conflict the form keeps the text of the person and takes the newer hash, so the next "Save instructions" replaces the newer text on purpose. An empty text writes an empty file: the context then has no section.
6. **Front matter.** The context uses the body after the front matter. The desktop shows and saves the whole file, because the renderer has no front matter parser. AW writes no front matter to this file.
7. **The path and the limit are in `@aw/schema`.** `kb-files` and the daemon read them there. The desktop reads them from `@aw/client/instructions`, which has no runtime import of `@aw/schema` (the pattern of `@aw/client/attachments`). A test compares the 2 values.

## Risks / Trade-offs

- [The text uses most of the 10,000 characters] → The knowledge list is cut first, and the cut line names `aw kb context`.
- [A person edits the file in an editor, over the limit] → The context cuts the text and names the file. No session fails.
- [The phone cannot edit] → The person uses the desktop or the CLI. A follow-up task adds the phone editor.
