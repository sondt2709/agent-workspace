## 1. Test first

- [x] 1.1 Add a test in `desktop/src/renderer/src/components/Inbox.test.tsx`: the summary and the message of an open card have no `max-width`. Run it on the base branch and keep the failure output.

## 2. Fix

- [x] 2.1 Remove `maxWidth: "68ch"` from the summary and the messages in `desktop/src/renderer/src/components/CardDialog.tsx`.
- [x] 2.2 Run the new test: it passes. Break the fix once: it fails. Restore the fix.

## 3. Check

- [x] 3.1 Run `cd desktop && task check`.
- [x] 3.2 Run the desktop app with awd and a synthetic Inbox card. Take screenshots before and after the fix at 1600 × 1000, and after the fix at 400 px width.
- [x] 3.3 Run `task leakcheck`.
