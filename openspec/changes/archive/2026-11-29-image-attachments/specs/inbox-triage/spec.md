## ADDED Requirements

### Requirement: Images in an Inbox ask
The ask line to the Inbox session SHALL add ` [AW image <absolute path>]` for each image of the `inbox.ask`, on the same line. The collector SHALL send the ask only when each image file is on its device with the sha256 of its record, or after 10 min with the images that it has.

#### Scenario: Ask with an image
- **WHEN** a person asks "Is this the same error?" with `error.png` on card C-12
- **THEN** the Inbox session gets `[AW inbox ask <id> card C-12] <title>: Is this the same error? [AW image /<workspace>/tasks/inbox/artifacts/macbook-pro/error.png]`
