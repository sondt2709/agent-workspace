## MODIFIED Requirements

### Requirement: Open in the project checkout
`open()` SHALL open the terminal in any folder that Orca knows, also the main folder of a repo. When `terminal create` gives the error `selector_not_found` for `path:<cwd>`, the host SHALL run `repo add --path <cwd>` one time and then `terminal create` again. When Orca answers that the folder is not a git repository, the host SHALL run `repo add --path <cwd> --kind folder`. Another failure of `repo add` SHALL make `open()` fail with the Orca message. The host SHALL never remove the main folder of a repo, and `list()` SHALL keep only the terminals of `aw-` folders. The fake Orca CLI SHALL answer `selector_not_found` for an unknown path, as the real Orca does (capture of 2026-10-28), and SHALL open a terminal in the main folder of a known repo.

#### Scenario: Unknown checkout
- **WHEN** Orca does not know the checkout `/work/billing-api` and AW opens a session there
- **THEN** the host runs `terminal create`, then `repo add --path /work/billing-api`, then `terminal create` again, and the session runs in the main folder

#### Scenario: Folder that is no git repository
- **WHEN** an Inbox topic has the host `orca` and the folder `/work/reviews`, which is no git repository and which Orca does not know
- **THEN** the host adds it with `--kind folder` one time, and the session runs in `/work/reviews`

#### Scenario: Orca refuses the folder
- **WHEN** `repo add` gives another error
- **THEN** `open()` fails with that message
