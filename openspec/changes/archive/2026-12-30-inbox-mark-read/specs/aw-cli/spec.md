## ADDED Requirements

### Requirement: Read state of many cards in the CLI
`aw inbox read <card...>` and `aw inbox unread <card...>` SHALL accept one or more cards, by the id or its last 8 characters, and SHALL print the number of the changed cards. With `--json`, they SHALL print the reply of the route.

#### Scenario: Two cards
- **WHEN** the person runs `aw inbox read 00000011 00000013` and both cards are unread
- **THEN** both cards are read, and the command prints `2 cards marked read`
