## ADDED Requirements

### Requirement: Inbox artifacts folder
The ownership rules SHALL have `tasks/inbox/artifacts/<device>/<name>` with the writer `<device>` and the format `file`. The files layer SHALL redact a text file there as in a task artifacts folder, and write a binary file as it is.

#### Scenario: Write of another device
- **WHEN** awd on macbook-pro writes `tasks/inbox/artifacts/ubuntu-01/a.png`
- **THEN** the files layer refuses the write
