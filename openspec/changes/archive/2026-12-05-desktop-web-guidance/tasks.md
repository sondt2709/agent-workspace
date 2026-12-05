## 1. Trusted Types in the CSP

- [x] 1.1 Add a test in `desktop/src/main/protocol.test.ts` that expects `require-trusted-types-for 'script'` and `trusted-types 'none'` in the CSP. See it fail.
- [x] 1.2 Add the 2 directives to `cspFor()` in `desktop/src/main/protocol.ts`. See the test pass.

## 2. ES2023 array methods

- [x] 2.1 Use `toSorted()` in `Devices.tsx` and in the 2 places of `Sources.tsx`.
- [x] 2.2 Use `toReversed()` in `Knowledge.tsx`.
- [x] 2.3 Use `findLast()` in `resultArtifacts()` of `model.ts`.

## 3. Check

- [x] 3.1 Run `cd desktop && task check`.
- [x] 3.2 Run `legacy-scan` of Modern Web Guidance on `desktop/src`. Expect 0 results.
- [x] 3.3 Build the app, start awd with the fake agent, and open each screen. Expect no Trusted Types error in the console. Check that `innerHTML = "<b>x</b>"` throws.
