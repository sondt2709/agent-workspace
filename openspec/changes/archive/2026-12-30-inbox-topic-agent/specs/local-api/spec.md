## ADDED Requirements

### Requirement: Caller in an Inbox session
awd SHALL treat a process of an Inbox session, or of its process tree, as an agent. A request with no token of such a process SHALL get 403 `refused` on a route with the access `person` or `caller`. The token of an Inbox session SHALL open no local API route.

#### Scenario: Full access agent answers a gate
- **WHEN** a child process of the Inbox session of Billing calls `POST /v1/workspaces/-/gates/<gate>/answer` with no token
- **THEN** awd answers 403 `refused`, and the gate has no answer

#### Scenario: Full access agent changes its access
- **WHEN** a child process of the Inbox session of Billing calls `PUT /v1/workspaces/-/sources/mattermost` with no token
- **THEN** awd answers 403 `refused`, and the log has no new `source.configured`

### Requirement: Invalid and topic fields of the Inbox routes
`GET .../inbox/cards` SHALL have the query `topic` and the state `invalid`. The states `open`, `done` and `all` SHALL NOT include an invalid card. `POST .../inbox/cards/{card}/state` SHALL accept `valid: true` and write `inbox.card_valid`. `GET .../sources/{source}/status` SHALL give the session of each topic from the health of the device of the topic.

#### Scenario: List the invalid cards
- **WHEN** a person calls `GET .../inbox/cards?state=invalid&topic=billing`
- **THEN** the reply has only the invalid cards of Billing

#### Scenario: Status of 2 devices
- **WHEN** Billing runs on macbook-pro and Reviews runs on ubuntu-01
- **THEN** the status has the session of Billing with the device `macbook-pro`, and the session of Reviews with the device `ubuntu-01`
