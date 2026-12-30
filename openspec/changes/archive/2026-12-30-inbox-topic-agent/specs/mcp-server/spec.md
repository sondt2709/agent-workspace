## MODIFIED Requirements

### Requirement: Triage token and tools
awd SHALL mint one MCP token for each Inbox session (kind `triage`). A request with this token SHALL see only the tools `inbox_batch`, `inbox_cards`, `inbox_card`, `card_add`, `card_update`, `card_invalid`, `inbox_answer` and `inbox_done`. `inbox_cards` SHALL list the cards of the topic of the token (by state, in pages) with the current instruction. `inbox_card` SHALL give one card with its original messages in a fence. A request with a task session token SHALL NOT see them. `card_add`, `card_update` and `card_invalid` SHALL refuse a card of another workspace or topic, a project that does not exist and a message id that the batch did not give. The tools SHALL call the same inbox service code as the local API.

#### Scenario: Task token
- **WHEN** a task session calls `card_add`
- **THEN** the MCP server answers that the tool does not exist

#### Scenario: Unknown project
- **WHEN** the triage session calls `card_add` with the project `nope`
- **THEN** the result is an error `invalid_input` with "No project nope", and no event is written

#### Scenario: Cards of the topic only
- **WHEN** the session of Billing calls `inbox_cards`
- **THEN** the reply has the open, done and invalid cards of Billing, and no card of another topic
