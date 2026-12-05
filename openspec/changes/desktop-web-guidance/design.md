## Context

`cspFor()` in `desktop/src/main/protocol.ts` builds the CSP of each `app://aw` page load. No renderer code writes to an HTML sink. React renders Markdown without raw HTML, and Emotion writes styles to `<style>` elements, which are not Trusted Types sinks. Electron 45 (Chromium) supports Trusted Types.

## Goals / Non-Goals

**Goals:**
- Block a string write to a DOM sink in the renderer.
- Use the ES2023 array methods where the scan found a copy before `sort()`, `reverse()` or `reverse().find()`.

**Non-Goals:**
- Container queries for the Knowledge and TaskDetail layouts.
- Changes to the dev server page (the Vite dev server serves it without this CSP).
- Android.

## Decisions

- Use `trusted-types 'none'`. The app has no sink to feed, so it needs no policy. A future sink then needs a named policy and a CSP change, which a reviewer sees. Alternative: a `default` policy with DOMPurify. Rejected: it adds a dependency for code that does not exist.
- Enforce at once, not report-only first. The app has no report endpoint, and the manual check of each screen shows the console errors.
- `toSorted()`, `toReversed()` and `findLast()` keep the same order and result. The renderer `tsconfig.json` has `lib: ES2023`.

## Risks / Trade-offs

- A library writes a string to a sink at runtime → that screen breaks. Mitigation: open each screen in the built app and read the console before the PR.
