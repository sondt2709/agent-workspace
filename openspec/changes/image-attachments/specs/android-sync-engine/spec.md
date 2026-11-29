## ADDED Requirements

### Requirement: The phone sends its own artifacts
The ignore list of the `tasks` folder on the phone SHALL have `!/*/artifacts/<phone>` and `!/inbox/artifacts/<phone>` before `/*/artifacts`. The download requests SHALL also accept `inbox/artifacts/<device>/<name>`.

#### Scenario: Ignore list of Pixel 9
- **WHEN** the engine of pixel-9 starts with no download request
- **THEN** the ignore list has `!/*/artifacts/pixel-9`, `!/inbox/artifacts/pixel-9` and then `/*/artifacts`
