## MODIFIED Requirements

### Requirement: Workspace start
For each registered workspace, awd SHALL remove stale `*.aw-tmp` files, open the index, create the merge engine with the last valid documents of the index, run one merge update and write the index before `/readyz` is ready. awd SHALL watch `<root>/tasks` and run one merge update and one index write for each batch of file events. On Linux, after a batch that makes a folder, awd SHALL subscribe the watcher again, so it watches each folder of the tree, and SHALL run one more merge update. A failed update or index write SHALL be logged and tried again at the next batch. A workspace that does not open SHALL show its error in `aw status` and `/readyz`, and awd SHALL try the open again every 10 s of the clock module until it opens. After each merge, the HLC of the files layer SHALL observe the highest merged HLC, so each new event of this device sorts after each merged event, also after an event of a device whose clock runs ahead.

#### Scenario: Another device writes a log line
- **WHEN** awd runs and a `gate.opened` line appears in `tasks/<task-id>/log/ubuntu-01.jsonl`
- **THEN** the index shows the open gate within 2 s, with no API call

#### Scenario: Log line in a new task folder on Linux
- **WHEN** awd makes `tasks/<task-id>/` and `tasks/<task-id>/log/` in one `mkdir -p` on Linux under load, and later a `gate.opened` line of `ubuntu-01` appears in `tasks/<task-id>/log/ubuntu-01.jsonl`
- **THEN** the index shows the open gate

#### Scenario: Restart
- **WHEN** awd stops and starts again
- **THEN** the index rows equal the rows of a rebuilt index of the same files

#### Scenario: Failed open
- **WHEN** the first merge of a workspace fails at start (for example `EMFILE`), and the clock moves 10 s
- **THEN** the workspace shows the error, then opens, and the error is gone

#### Scenario: Peer clock ahead
- **WHEN** `ubuntu-01`, with a clock 60 s ahead, opens a gate, and a person answers it on `macbook-pro`
- **THEN** the HLC of the answer is after the HLC of the gate, and the answer counts (`reason` null)
