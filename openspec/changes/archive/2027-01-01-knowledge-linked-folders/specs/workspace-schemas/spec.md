## ADDED Requirements

### Requirement: Linked folders in health
`health.yaml` SHALL have the optional list `linked_folders`. Each item SHALL have `id`, `name`, `state` (`synced`, `syncing`, `missing`, `paused`, `error`, `off`), `ignored_copies` (the count) and `ignored_paths` (at most 20 paths inside the folder). It SHALL have no absolute path. A file of an older awd has no list.

#### Scenario: Older awd
- **WHEN** a `health.yaml` has no `linked_folders`
- **THEN** it is valid, and the apps show no state for this computer
