## MODIFIED Requirements

### Requirement: Session hosts route
`GET /v1/workspaces/{ws}/session-hosts` SHALL return this device and, for each computer with bindings (no phone, no revoked device), `may_run`, `use_orca`, the `session_host` of each checkout by project (no checkout path), and `orca`. `orca` SHALL be the Orca state of this device (`available`, `version`, `reason`; `available` false when the Orca host is missing, the sessions are off or not ready, or AW does not cover the agent version) and null for another device. The state SHALL be at most 5 s old. It SHALL be a person route.

#### Scenario: Another computer
- **WHEN** the bindings of `ubuntu-01` have `use_orca: true` and a checkout of `billing-api` with `session_host: orca`
- **THEN** the entry of `ubuntu-01` has `use_orca: true`, the checkout `billing-api` with `orca`, no path, and `orca: null`

#### Scenario: Orca starts
- **WHEN** the route gave `available: false`, Orca starts, and a client calls the route again after 5 s
- **THEN** `orca` has `available: true`

#### Scenario: Session caller
- **WHEN** the agent of a session calls `GET /v1/workspaces/{ws}/session-hosts`
- **THEN** the reply is 403 `refused`
