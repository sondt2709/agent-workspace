## 1. Test that fails first

- [x] 1.1 Add the step "relay restart" to `e2e/src/relay.docker.test.ts`. Run it with no fix, and keep the output of the failure.

## 2. Computers

- [x] 2.1 Set `relayReconnectIntervalM` in the config step of `transport.ts`, with a test on the real engine in `engine.test.ts`.

## 3. Phone

- [x] 3.1 Set `relayReconnectIntervalM` in `EngineSetup.wantedOptions()`, with a JVM test.

## 4. Documents

- [x] 4.1 Update the reconnect interval in `docs/phase-1.md` 6.2 and `docs/architecture.md` 4.4.

## 5. Verification

- [ ] 5.1 Run the relay test 20 times with the fix. Each run passes.
- [ ] 5.2 Run the checks of all folders, `task android:check` and the full Docker suite.
