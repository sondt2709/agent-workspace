## 1. Knowledge store

- [x] 1.1 Add `instructionsPath(project)` and `INSTRUCTIONS_LIMIT` (6,000) to `plugins/kb-files`, with tests
- [x] 1.2 Leave the instructions file out of the context builder ("Read now"), with a test
- [x] 1.3 Refuse a write of an instructions body over the limit in the knowledge service, with a test
- [x] 1.4 Add `KnowledgeService.instructions(project)`: the body, or null for no file or an empty body

## 2. Session context

- [x] 2.1 Add the section "## Project instructions" to `sessionContext`, cut at the limit, with unit tests (section, no section, long text keeps the instructions)
- [x] 2.2 Read the instructions in the session manager when it writes `context.md` (new and resume)
- [x] 2.3 Daemon e2e test with the fake agent: new session, resume after a change, no instructions

## 3. CLI

- [x] 3.1 Add the option `--instructions-file <path>` (`-` reads stdin) to the project edit command, with a test

## 4. Desktop

- [x] 4.1 Add the calls `projectInstructions` and `writeProjectInstructions` to the desktop contract and the main process, with tests
- [x] 4.2 Add the section "Instructions" to `ProjectSettings.tsx`: load, save with the base, conflict error, limit, with tests

## 5. Docs and evidence

- [x] 5.1 Update `docs/phase-1.md` (session context) and `docs/workflow.md`
- [x] 5.2 Run `task check` and record the results
- [x] 5.3 Desktop screenshots before and after, and the real `context.md` of a test session
