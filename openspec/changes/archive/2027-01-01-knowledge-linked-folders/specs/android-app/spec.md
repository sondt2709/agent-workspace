## ADDED Requirements

### Requirement: Linked folders on the phone
The Devices screen SHALL show the section "Linked folders" when a computer has one or more in its `health.yaml`. Each folder SHALL have one row with its name, and the state on each computer. A revoked device SHALL NOT count. The phone SHALL NOT get the files of a linked folder.

#### Scenario: Two computers
- **WHEN** `macbook-pro` has `team-notes` with the state `synced`, and `ubuntu-01` has it with `syncing`
- **THEN** the phone shows one row `team-notes` with "macbook-pro: Synced" and "ubuntu-01: Syncing"

#### Scenario: No linked folder
- **WHEN** no computer has a linked folder
- **THEN** the section does not show
