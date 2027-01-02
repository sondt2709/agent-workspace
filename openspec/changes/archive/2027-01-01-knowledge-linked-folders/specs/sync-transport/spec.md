## ADDED Requirements

### Requirement: Engine folders of linked folders
The transport SHALL support the folder kind `linked` with an id of its own: `aw-<workspace>-linked-<id>`. A workspace SHALL have any number of them. The transport SHALL share a linked folder only with computers. It SHALL add a new linked folder paused, write its ignore rules, and only then start it. It SHALL change the rules of a running folder in place. It SHALL remove a linked folder that awd does not name any more, and SHALL keep its files. A linked folder whose path does not exist SHALL stay paused, also after an engine restart, and the transport SHALL NOT make the path.

#### Scenario: Phone
- **WHEN** the workspace has the peers `ubuntu-01` (remote) and `pixel-9` (mobile)
- **THEN** the engine folder of a linked folder has `ubuntu-01` and does not have `pixel-9`

#### Scenario: Rules before the scan
- **WHEN** the transport adds a linked folder that has `a.txt` and `.env`, with a rule for `.env`
- **THEN** the engine index has `a.txt` and never had `.env`

#### Scenario: Restart with a missing path
- **WHEN** the path of a linked folder is gone and the engine starts again
- **THEN** the engine folder is paused, the path does not exist, and a peer gets no delete
