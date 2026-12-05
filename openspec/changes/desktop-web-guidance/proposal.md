## Why

A Modern Web Guidance scan of the desktop renderer found 2 gaps. The renderer CSP does not enforce Trusted Types, so a future write of a string to an HTML sink (for example `innerHTML`) is not blocked. 5 places copy an array only to sort, reverse or search it from the end.

## What Changes

- The renderer CSP adds `require-trusted-types-for 'script'` and `trusted-types 'none'`. A write of a string to a DOM sink then fails, and no code can create a Trusted Types policy.
- 5 places use `toSorted()`, `toReversed()` and `findLast()` in place of a copy and `sort()`, `reverse()` or `reverse().find()`. The result does not change.

## Capabilities

### New Capabilities

### Modified Capabilities
- `desktop-app`: the requirement "Renderer security" adds Trusted Types enforcement to the CSP.

## Impact

- `desktop/src/main/protocol.ts` (`cspFor`) and its test.
- `desktop/src/renderer/src/components/Devices.tsx`, `Knowledge.tsx`, `Sources.tsx`, `desktop/src/renderer/src/model.ts`.
- No new dependency. No change to the API, the file formats or Android.
