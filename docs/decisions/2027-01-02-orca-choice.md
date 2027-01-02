# Decision: a person selects Orca for a session with no setting before

| Item | Value |
|---|---|
| Date | 2027-01-02 |
| Status | Accepted by the product owner. It changes item 2 of `2026-11-22-modules.md`, D19 and AGT-19: "Use Orca" is not a condition any more. |
| Principles | 4 and 9 in `../principles.md` |

## Decision
1. **"Runs in" always shows tmux and Orca**, for each device, on the desktop and on the phone.
2. **AW checks a selected Orca.** When the device cannot use Orca, the form selects tmux again and shows the cause. The device of the app gives its state of now. Another device gives its last health.
3. **An explicit Orca choice wins.** A task, a checkout or an Inbox topic that names Orca runs in Orca, also when `use_orca` is false.
4. **`use_orca` is only the default host** of a session that names no host. Its label is "Use Orca by default".
5. **The health of a device reports Orca when a new session can run in it.** `use_orca` does not change the health.
6. tmux stays the default host. Orca stays an optional plugin. When Orca is not available at the start, the session runs in tmux with one comment.

## Reasons
- The setting is stored for each workspace and is off in a new workspace. A person with Orca saw only tmux, with no cause.
- The selection of Orca in the form is already a clear choice of the person.

## Effects
- A checkout or an Inbox topic with the host Orca starts to use Orca on a device where `use_orca` is false.
- A device with an older AW reports no Orca while its `use_orca` is false. The form then says that Orca is not available there.
