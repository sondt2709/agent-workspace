## MODIFIED Requirements

### Requirement: Subtasks
`task_create` SHALL create a task whose parent is the session task, by the agent actor, with the project of the parent by default. `from_parent` SHALL copy the test server, the credential names and the links of the parent; explicit fields win. A new subtask SHALL have no assignee and SHALL show "No agent session" with "Start session…". An assignee in the input of an agent SHALL be ignored. `task_create` and `aw task create` in a session SHALL refuse (403 `refused`) a credential name that the session task does not have. A task with an open dependency SHALL not be claimed; a person start of such a task SHALL wait until the dependency is Done.

#### Scenario: Subtask waits for a person start
- **WHEN** the agent of AW-12 creates a subtask
- **THEN** the subtask has the parent AW-12, no assignee, and no session

#### Scenario: Agent names a credential of its own choice
- **WHEN** the agent of AW-12, which has no credentials, creates a subtask with the credential `prod-db`
- **THEN** awd refuses it with 403 `refused`, and no subtask is created

#### Scenario: Dependency not done
- **WHEN** a person starts a session of AW-14, which depends on AW-13 in Implement
- **THEN** no device claims AW-14 until AW-13 is Done

### Requirement: Parent notice
When a subtask is Done, the owner device of the parent SHALL deliver "Subtask <key> done" to the running parent session once. When the parent session does not run, AW SHALL start no session, and the notice SHALL go to the next session of the parent that a person starts or resumes.

#### Scenario: Parent session ended
- **WHEN** AW-13 is Done and the session of its parent AW-12 ended
- **THEN** no device claims AW-12, and the next session of AW-12 that a person starts gets the notice
