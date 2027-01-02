## Context

Three parts read `use_orca` today: the health of the device (`#plugins`), the host choice of a task (`#chooseHost`), and the host choice of a topic (`triage.ts`). The apps build "Runs in" from the health, so a device with `use_orca: false` hides Orca. The session-hosts route already gives the Orca state of this device.

## Goals / Non-Goals

**Goals:**
- A person can always select Orca, and learns at once when the device cannot use it.
- The result of the check agrees with what awd does at the start.

**Non-Goals:**
- A live check of another device. Its health is the last report.
- A change of the default host, or of the last choices of a project.
- One `use_orca` for all workspaces of a device.

## Decisions

1. **The health reports what the device can use.** `#plugins` adds Orca when `orcaState()` gives `available: true`. This includes the check of the Claude Code version, so another device and the phone do not offer a host that awd then refuses. Alternative: a new health field with the cause. Rejected: it changes the schema, and the phone can name the device with no cause.
2. **`use_orca` is only a default.** `#chooseHost` and the topic host read it only when nothing names a host. Alternative: turn on `use_orca` when a person selects Orca. Rejected: it changes a setting without an action of the person.
3. **The check of the form.** For this device, the app reads the session-hosts route again and uses `orca.available` and `orca.reason`. For another device, it uses `hosts` of the health in the same reply. During the check, Orca is selected and the main button waits. When the check fails, the form goes back to tmux and stores the cause. So a later update of the health does not change the selection. A change of the device with Orca selected runs the same check.
4. **A newer action wins.** Each check has a number. The result of an old check is ignored after another selection.
5. **Age of the Orca state.** The route accepts an Orca state of at most 5 s. The start of a session and the health keep 60 s. All share one stored state, so a start after the check uses the newer state. The 2 calls of the Orca CLI take about 40 ms.
6. **The phone checks the synced health.** It has no network call to do, so the check is a pure function of `android/control`.

## Risks / Trade-offs

- [The health of another device is old] → awd checks again at the start, and uses tmux with one comment.
- [A device with an older AW reports no Orca while `use_orca` is false] → the app shows "not available" until that device has the update.
- [A checkout with the host Orca starts to use Orca] → this is the choice of the person. The decision document names it.
