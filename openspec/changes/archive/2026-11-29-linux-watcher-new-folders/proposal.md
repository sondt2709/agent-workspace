## Why

The CI job "Node 26 on ubuntu-latest" fails on `main` in each run with `awd.e2e.test.ts` "indexes a gate that another device opened". On Linux, `@parcel/watcher` 2.6.0 does not watch a folder that appears in a new folder before it watches the new folder (parcel-bundler/watcher issue 97, open). awd makes `tasks/<id>/` and `tasks/<id>/log/` in one `mkdir -p`. Under load, the watcher reports `tasks/<id>` and `task.yaml` but never `log/`. So the lines of another device in `tasks/<id>/log/` give no event, and the index does not show them. A sync engine that makes a new task folder gives the same problem. macOS watches each folder tree in one call and does not have it.

## What Changes

- New module `daemon/src/service/tree-watcher.ts`: the recursive watcher of a folder tree. On Linux, after an event that makes a folder, it ends the subscription and subscribes again, so the watcher watches the whole tree again. Then it gives one more change call, so the merge reads the files that arrived in between.
- The tasks watcher of each workspace and the knowledge watcher use it.
- No change of a file format or an API.

## Capabilities

### New Capabilities
None.

### Modified Capabilities
- `awd-service`: the watcher of `<root>/tasks` also sees the files in folders that appear together.

## Impact

- `daemon/src/service/tree-watcher.ts` (new), `workspace.ts`, `knowledge.ts`.
- One new subscription for each batch of events that makes a folder: a new task, a new device folder, a new day of heartbeats. The subscription reads the folder tree once.
- No new dependency.
