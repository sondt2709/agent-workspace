## 1. Watcher

- [x] 1.1 Test `tree-watcher.test.ts` that fails on Linux under load with the plain watcher: a file in folders made by one `mkdir -p` gives an event
- [x] 1.2 `watchTree()`: subscribe again after an event that makes a folder, then one more change call
- [x] 1.3 The tasks watcher and the knowledge watcher use `watchTree()`

## 2. Evidence and checks

- [x] 2.1 Linux container (Node 26.13.1, a user that is not root, 24 busy processes): `tree-watcher.test.ts` and `awd.e2e.test.ts` pass 5 of 5 runs with the fix, and fail 5 of 5 runs with the plain watcher
- [x] 2.2 `task check` passes on the last commit
