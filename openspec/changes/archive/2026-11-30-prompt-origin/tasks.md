## 1. Failing test

- [x] 1.1 Fake agent: the commands `bg-done <summary>` and `agent-report <text>`, with frames copied from Claude Code 2.1.332
- [x] 1.2 Daemon e2e test: `bg-done` gives `message.human` with the source `system`, the label and the agent actor. Run it on the base code and keep the failure output

## 2. Plugin and schema

- [x] 2.1 `shared/schema`: the sources `system` and `agent`, the fields `label`, `from`, `body`; schema tests; `pnpm schema:generate` and `pnpm api:generate`
- [x] 2.2 `shared/plugin-api`: the fields of the `prompt` hook event
- [x] 2.3 Claude plugin: tag rules in `parseHook` (task notification, agent message frame), moved from `shared/client`
- [x] 2.4 Plugin unit tests with a fixture copied from a real task notification and the moved `agent-message.json`

## 3. awd

- [x] 3.1 `#prompt` records the plugin origin, the label, `from`, `body` and the agent actor; AW prefixes and the first input keep their sources
- [x] 3.2 Daemon e2e tests for `bg-done`, `agent-report` and a typed text pass

## 4. Apps

- [x] 4.1 `contracts/fixtures/activity/cases.json`: cases for the sources `system` and `agent`
- [x] 4.2 Desktop: Activity rule and rows from `label` and `body`; Session shows the label; remove `agentMessage` from `shared/client`
- [x] 4.3 Android `control`: the same rules; remove `AgentMessage.kt`; JVM tests
- [x] 4.4 Android `app`: Session row shows the label

## 5. Evidence and checks

- [x] 5.1 Real awd with the fake agent: desktop screenshots of Activity and Session, before and after
- [x] 5.2 Own Android emulator (Pixel 9): screenshots of Activity and Session, before and after
- [x] 5.3 Real Claude Code runs with a background `sleep`: the transcript line is not in the file at hook time, so the plugin uses the tags only (decision of the person)
- [x] 5.4 `task check` and `task leakcheck` on the last commit: the changed folders pass; the Orca tests, a flaky MCP resume test and one archived file fail on the base commit too
