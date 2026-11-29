## ADDED Requirements

### Requirement: Attachments field
`task.created`, `message.sent`, `message.human` and `inbox.ask` SHALL have the optional field `attachments`: at most 5 records `{path, size, sha256, type}`. `path` SHALL be a relative path in the owner folder that starts with `artifacts/`. `size` SHALL be at most `MAX_ATTACHMENT_BYTES` (2,621,440). `type` SHALL be `image/png`, `image/jpeg`, `image/webp` or `image/gif`. An event with no field SHALL parse as before. `message.human` SHALL copy the records of the `message.sent` or `task.created` that it delivers.

#### Scenario: Old event
- **WHEN** a reader parses a `message.sent` with no `attachments`
- **THEN** it parses, and the message has no images

#### Scenario: Path outside artifacts
- **WHEN** a `message.sent` has an attachment with the path `log/macbook-pro.jsonl`
- **THEN** the schema refuses the event
