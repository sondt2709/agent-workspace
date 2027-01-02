## 1. awd

- [x] 1.1 Write the tests that fail on `main`: an Orca task with `use_orca: false` runs in Orca, and the health has Orca with `use_orca: false`. Keep the output.
- [x] 1.2 Change `#chooseHost` and `#plugins` in `manager.ts`.
- [x] 1.3 Use an Orca state of at most 5 s in the session-hosts route.
- [x] 1.4 Change the host choice of an Inbox topic in `triage.ts`, with its tests.
- [x] 1.5 Change the texts of `aw binding` and of the API descriptions. Generate `contracts/openapi.yaml`.
- [x] 1.6 Give the test daemons an Orca CLI that AW cannot use, so that no test finds the Orca app of the person.

## 2. Desktop

- [x] 2.1 Always show tmux and Orca in "Runs in" of the section "Agent session" and of the topic dialog.
- [x] 2.2 Check Orca after a selection and after a change of the device. Go back to tmux with the cause.
- [x] 2.3 Change the label to "Use Orca by default" in the project settings and on the device card.

## 3. Phone

- [x] 3.1 Add the host choices and the check to `android/control`, with JVM tests.
- [x] 3.2 Use them in `AgentSessionFields`, and show the cause.

## 4. Documents and checks

- [x] 4.1 Write `docs/decisions/2027-01-02-orca-choice.md`. Update the documents that describe the old rule.
- [x] 4.2 Break the code once for each new test group, and see the test fail.
- [x] 4.3 Check the desktop with the real Orca: available and not available. Take screenshots before and after.
- [x] 4.4 Start one session in the real Orca with the fake agent, then remove it.
- [x] 4.5 Check the phone form on an emulator, and take screenshots.
- [x] 4.6 Run `task check` and `task leakcheck`.
