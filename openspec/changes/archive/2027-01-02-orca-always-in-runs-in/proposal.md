## Why

"Runs in" shows Orca only when a person turned on "Use Orca on this device" before. AW keeps that setting for each workspace, and a new workspace starts with it off. So a person with Orca on the computer sees only tmux, with no cause. The selection of Orca in the form is already a clear opt-in.

## What Changes

- "Runs in" always shows tmux and Orca: in New task, Start session, the Inbox card "Create task" and the topic dialog, and on the phone.
- When a person selects Orca, the app checks that the selected device can use it. When it cannot, the app selects tmux again and shows the cause.
- An explicit Orca choice (the task, the checkout or the Inbox topic) runs in Orca, also when `use_orca` is false.
- The health of a device reports Orca when the device can use it. `use_orca` does not change the health.
- `use_orca` is only the default host of a session that names no host. Its label is now "Use Orca by default".
- tmux stays the default host. When Orca stops after the check, the session runs in tmux with one comment, as before.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `agent-sessions`: an explicit Orca choice does not need `use_orca`.
- `agent-plugin-description`: the health reports Orca when the device can use it, and "Runs in" always shows tmux and Orca.
- `desktop-app`: the check of Orca in the section "Agent session".
- `android-app`: the same check on the phone, from the synced health.
- `inbox-triage`: a topic with the host Orca does not need `use_orca`.
- `local-api`: the session-hosts route checks Orca again after 5 s.
- `workspace-schemas`: the meaning of `use_orca`.
- `desktop-devices`: the label "Use Orca by default" on the device card.
- `workspace-setup`: the same label in the Settings page of a project.

## Impact

- Code: `daemon/src/sessions/manager.ts`, `daemon/src/inbox/triage.ts`, the desktop section "Agent session" and topic dialog, `android/control` and `android/app`.
- No change of a file format or of an API route. Only description texts change in `contracts/`.
- It changes the accepted rule of D19 and AGT-19. A new decision document records it.
- A checkout or a topic with the host Orca starts to use Orca on a device where `use_orca` is false.
