## ADDED Requirements

### Requirement: Read state of many cards
The local API SHALL have the person route `POST /v1/workspaces/{ws}/inbox/cards/read` with the body `{cards, read}`: 1 to 5000 card ids and the read state. It SHALL write one `inbox.card_set` for each card whose read state is different, then merge one time, and SHALL reply `{changed}` with the ids of these cards. An unknown card SHALL give 404 and write no event. An agent token SHALL get 403. `contracts/openapi.yaml` SHALL describe the route.

#### Scenario: Read and unread cards
- **WHEN** a person sends 3 cards with `read: true`, and one of them is read
- **THEN** the log gets 2 events `inbox.card_set`, and `changed` has 2 ids

#### Scenario: Unknown card
- **WHEN** a person sends 2 cards, and one of them does not exist
- **THEN** the reply is 404, and both cards keep their state
