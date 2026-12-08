## ADDED Requirements

### Requirement: One renderer package
The renderer, the bridge contract and the call routing SHALL be in the package `@aw/app-ui` in `shared/app-ui`. The desktop app and the phone app SHALL import it. No folder SHALL import from `desktop/`.

#### Scenario: Desktop uses the package
- **WHEN** a person runs `cd desktop && task check`
- **THEN** the format, lint, typecheck and tests pass, and `desktop/src` has no renderer component

#### Scenario: No import across deliverable folders
- **WHEN** a check searches `mobile/` and `shared/app-ui/` for an import path that contains `desktop/`
- **THEN** the search finds nothing

### Requirement: Platform capability interface
Each platform difference SHALL be one field of the `Platform` interface: the title row, the shortcut key, the terminal, the folder picker, file open, the login item, the phrase file, the back gesture and the safe areas. No renderer code SHALL read the user agent. A screen SHALL hide an action that the platform does not have.

#### Scenario: Phone hides the terminal action
- **WHEN** the phone app shows a task page and its `Platform` has no `terminal`
- **THEN** the page shows no "Open the terminal" button

#### Scenario: Desktop keeps the macOS title row
- **WHEN** the desktop app runs on macOS
- **THEN** the title row is 44 px high and the rail leaves 80 px for the traffic lights

### Requirement: Shared call routing
The call routing of the bridge SHALL be one module (`@aw/app-ui/calls`) that each host runs with its own `HostDeps`. It SHALL parse each call with the zod contract and SHALL never throw.

#### Scenario: Invalid call
- **WHEN** a host gets a call that does not match the contract
- **THEN** the result is `{ ok: false, error: { code: "invalid_input" } }`
