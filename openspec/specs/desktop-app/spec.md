# desktop-app Specification

## Purpose
The macOS desktop app: the one awd connection of the Electron main process, the typed preload bridge, the renderer security, the server state in TanStack Query, and the task and gate screens.
## Requirements
### Requirement: One awd connection in the main process
The Electron main process SHALL own the only awd client of the app, on `~/.aw/run/awd.sock` (or `$AW_HOME/run/awd.sock`), with `@aw/client`. It SHALL open the event stream, forward each event message to the window, and reconnect after a close or a failure with an exponential backoff (start 500 ms, at most 30 s, with jitter). After each reconnect it SHALL send `resync` to the window. A stream that closes within 5 s, and an error that the retry library does not retry, SHALL count as a failed attempt with the same backoff; the loop SHALL end only at `stop()`. It SHALL never open a TCP connection to awd.

#### Scenario: awd restarts
- **WHEN** the event stream closes and awd answers again on the next attempt
- **THEN** the window gets the connection state `offline`, then `online`, then one `resync`

#### Scenario: Backoff grows
- **WHEN** 3 attempts in a row fail
- **THEN** the waits before the attempts grow from 500 ms and never pass 30 s

### Requirement: Typed preload bridge
The preload script SHALL expose only `window.aw`, made from the contract in `desktop/src/shared/`: `channels.ts` (the channel names and the type of each call, imported by main, the preload and the renderer) and `contract.ts` (a zod schema for the arguments of each allowed call, used by main). `window.aw.call(method, args)` SHALL send each call on the one `call` channel. Each `on*()` function SHALL return a function that removes the listener. Main SHALL refuse a call from a frame whose URL is not `app://` (or the development server URL in a development build), and a call whose payload does not match the contract.

#### Scenario: Unknown call
- **WHEN** a frame sends `aw:call` with a method that is not in the contract
- **THEN** main replies with the error code `invalid_input` and calls no awd route

#### Scenario: Unsubscribe
- **WHEN** the renderer calls the function that `onEvent()` returned
- **THEN** the listener gets no later event

### Requirement: Renderer security
The window SHALL use `sandbox: true`, `contextIsolation: true` and `nodeIntegration: false`. The production build SHALL serve the UI from `app://` with a `Content-Security-Policy` header with `script-src 'self'`, `style-src-elem 'self' 'nonce-<n>'`, `require-trusted-types-for 'script'` and `trusted-types 'none'`, a new nonce for each page load, and the same nonce in the Emotion cache. Navigation away from the app and new windows SHALL be refused; an `https:` link SHALL open in the default browser.
The packaged app SHALL ignore `ELECTRON_RENDERER_URL`. A dev build SHALL use it only for an `http:` URL on `localhost`, `127.0.0.1` or `[::1]`.

#### Scenario: Page load
- **WHEN** the window loads `app://aw/index.html`
- **THEN** the reply has the CSP header with a nonce, and the page has a `csp-nonce` meta tag with the same nonce

#### Scenario: String write to a DOM sink
- **WHEN** renderer code sets `innerHTML` of an element to a string
- **THEN** the write throws a `TypeError`, and the element does not change

#### Scenario: Path outside the build folder
- **WHEN** a request asks for `app://aw/..%2Fmain/index.js`, or for a file that is not in `out/renderer/`
- **THEN** the reply is 404

#### Scenario: Dev server URL in the packaged app
- **WHEN** the packaged app starts with `ELECTRON_RENDERER_URL=https://example.com`
- **THEN** the window loads `app://aw/index.html`, and a call from any other origin gets `refused`

### Requirement: Server state and events in the renderer
The renderer SHALL keep awd data only in TanStack Query (`staleTime: Infinity`, no refetch on focus, retry 0), with each `queryFn` on the bridge. A `changed` event SHALL invalidate the queries of the listed tasks and their threads, the threads of their subtasks that show them as ancestors, the task lists and the gates of the workspace, and the projects when `documents_changed` is true; a `full` or `workspace_changed` event, or a `resync`, SHALL invalidate all queries of the workspace or of the app. The selection and the filters SHALL be in the route.

#### Scenario: A gate opens on another device
- **WHEN** awd sends `changed` for task `AW-3`
- **THEN** the queries of `AW-3`, of its thread and of the task and gate lists refetch, and the Inbox shows the new gate

### Requirement: Navigation and layout
The window SHALL have a sidebar as "Sidebar counts and sync state" of desktop-navigation says, and no row for each project. A project SHALL be a filter of Tasks and of the Inbox (capability `tasks-view`). The project pages SHALL show a header with the project name and the tabs Knowledge, Files and Settings. The URLs `/w/<ws>/p/<project>`, `/board` and `/list` SHALL open Tasks › All with the filter of that project and the view Board or List. The layout SHALL work from a 400 × 480 window to a wide screen: a temporary drawer below 600 px, an icon rail up to 1200 px, a 240 px drawer above. A task SHALL open as the task page (the task route) at each window width: from the Board, the List, Tasks › Needs you and the command menu. Back on the task page SHALL return to the screen that opened it, with its search parameters. Below 840 px a selected "Needs you" row, knowledge file, device or task folder SHALL replace the list; from 840 px list and detail show side by side.

#### Scenario: Narrow window
- **WHEN** the window is 400 px wide and the person selects a task in the List
- **THEN** the task page replaces the list, and Back returns to the list

#### Scenario: A task opens as a page on a wide window
- **WHEN** the window is 1440 px wide and the person clicks the card of AW-1 on the Board of Tasks › All
- **THEN** the task page of AW-1 fills the content area with no board next to it, and Back returns to the Board with the same filter

#### Scenario: Knowledge in a narrow window
- **WHEN** the window is 400 px wide and the person selects a knowledge file
- **THEN** the file view replaces the tree, and Back returns to the tree

#### Scenario: Old project URL
- **WHEN** the person opens `/w/<ws>/p/billing-api/list`
- **THEN** the app shows Tasks › All as a List with the filter `billing-api`

### Requirement: Board and List
The Board SHALL show the columns Backlog, Discuss, Ready, Implement, Review and Done, each with its count and a short description. The tasks with a "Needs you" reason SHALL show in the "Needs you" row across the columns, in the column of their stage; the other tasks SHALL show in the "Everything else" row. A task SHALL show in one place only. A card SHALL show the key, the project, the title, one state chip, the assignee and the age. A paused task SHALL show a Paused chip with its cause. A queued task SHALL show the chip "Queued · 2nd for claude@ubuntu-01" and its cause. The List SHALL show the same tasks in groups: Needs you, Running, Paused, Queued, Backlog, Done, with one row of one line for each task, and a group header that collapses the group. In the List, Up and Down SHALL move the focus between the rows, and Enter SHALL open the task page. A click on a card or a row SHALL open the task page ("Navigation and layout"); the Board and the List SHALL NOT show a task detail next to them. The renderer SHALL read the queues route again every 10 s. Archived tasks SHALL not show. A project with no task SHALL show "No tasks yet" with the button "New task" on the Board and the List. An empty Board column SHALL show the line "No tasks".

#### Scenario: Paused task
- **WHEN** a task in Implement has `paused.cause: device_offline`
- **THEN** its card is in the Implement column with the chip "Paused · device offline"

#### Scenario: Needs you keeps the stage
- **WHEN** `AW-3` is in Discuss and has an open "Approve proposal" gate
- **THEN** its card is in the "Needs you" row of the Discuss column, and the Discuss count includes it

#### Scenario: Queued task
- **WHEN** AW-4 is second in the queue of `claude@ubuntu-01` with the cause "2 sessions working"
- **THEN** the List shows AW-4 in the group Queued with "Queued · 2nd for claude@ubuntu-01" and "2 sessions working", and the task detail shows the same text

#### Scenario: Keyboard in the List
- **WHEN** the focus is on the row of `AW-3` and the person presses Down, then Enter
- **THEN** the focus moves to the next row, and the task page of that task opens

#### Scenario: New project board
- **WHEN** the person opens the Board of the new project `billing-api`
- **THEN** the Board shows "No tasks yet" and "New task", and a click opens New task with `billing-api` selected

### Requirement: Task detail
The task page SHALL show a header with Back, the key, the project, the state chips, the need-you navigation, "Show list", the actions menu, the title, and a stage progress bar of 6 segments with the stage name. The need-you navigation SHALL show "<i> of <n> need you" with the buttons Previous and Next when the task is one of the <n> tasks of the Inbox, in the Inbox order; "<n> need you" with Next to the first of them when the task is not; and nothing when no task needs the person. "Show list" SHALL show a task list of 300 px on the left of the task page, with the tasks that need the person first, in the Inbox order, then the working tasks; a click on a row SHALL open that task on the page. "Show list" SHALL show only when the task page is 700 px or wider.

It SHALL have the tabs Activity (default), Session, Terminal and Files. When the task page without the task list is narrower than 1,000 px, it SHALL also have the tab Properties; from 1,000 px the properties SHALL show in a right panel of 280 px next to the tabs. The width SHALL be the width of the task page, not of the window. The content of the Activity and Session tabs and the message box SHALL have a maximum width of 840 px and SHALL be centred. Each task SHALL open on the Activity tab, also when the person opens another task from a task. Esc on the task page SHALL go back, except in a text field.

The properties SHALL be read-only except the actions of the group "Agent session": the group "Agent session" first, then the group "Task" with the stage, the project, the proposal versions (latest and approved), the test server, the credential names, the queue, the parent, the subtasks and the dependencies, and the progress. The properties SHALL NOT show the first message or the task id.

The Session tab SHALL show the session summary (the state, the device, the host, the claim epoch, the session id, the branch, the task id, and the link fields), then the raw thread: each event of the thread window with its text, each message with its raw text, "Show older", and the original conversation of the ancestors. The Session tab SHALL show a row for each event type, also for an unknown type (principle 8). The Files tab SHALL show the read-only folder of the task and the text of a selected file. The tabs Session, Files and Properties SHALL show the line "<n> items need you" with the button "Show in Activity" when an open gate, a start, a stopped session or a pause needs the person, so that a gate never hides behind a tab.

#### Scenario: Properties of a running session
- **WHEN** the task page of AW-2 is 1,200 px wide and its session runs in tmux
- **THEN** the right panel starts with "Agent session" and the rows State, Agent, Device, Runs in, the link rows, Works in and Options, then the group "Task"

### Requirement: Learning step in the thread
The thread of the task detail SHALL show `task.learned` as one line: "Nothing new learned by <by>" for `nothing_new: true`, and "Learned by <by>: <path>" for a learned item, with "waits for approval" for an item with a suggestion. A line with a change id SHALL have an Undo button that calls the knowledge Undo of that change and shows its result.

#### Scenario: Nothing new
- **WHEN** the thread has `task.learned` `{nothing_new: true}` by `claude@macbook-pro`
- **THEN** the line is "Nothing new learned by claude@macbook-pro"

#### Scenario: Learned item with Undo
- **WHEN** the thread has `task.learned` with `path: projects/billing-api/learned/2026-11-23-use-cents.md` and a change id
- **THEN** the line names the path and has an Undo button for that change

### Requirement: Pause of an offline device
The renderer SHALL merge the presence `offline_tasks` into the pause of each task: cause, since, the device and its name, `needs_human` true only for `device_revoked`. A `device_offline` row SHALL apply only to a task that has no pause of its own; a `device_revoked` row SHALL replace the own pause. A pause that needs the human SHALL add the "Needs you" reason `paused` with its cause, so the task shows in the "Needs you" lane of the Board, the group "Needs you" of the List, the Inbox and the Tray count. The Board chip, the List group, the Inbox, the task detail and the Assign dialog SHALL show "Paused · <device name> offline" or "Paused · <device name> was revoked". The task detail SHALL offer "Assign to another device…" for an offline device and "Change assignee…" for a revoked device. The presence SHALL be read again every 10 s. An offline pause SHALL show no notification.

#### Scenario: Owner device offline
- **WHEN** the presence lists AW-21 in `offline_tasks` with the device `macbook-pro` named "MacBook Pro", and AW-21 has no pause event
- **THEN** the List shows AW-21 in Paused with "Paused · MacBook Pro offline", and the task detail shows "Assign to another device…"

#### Scenario: Own pause wins
- **WHEN** a task has the pause `usage_limit` and is also in `offline_tasks` with `device_offline`
- **THEN** the chip shows the usage limit

#### Scenario: Device revoked
- **WHEN** the presence lists AW-21 with the cause `device_revoked` and the device `ubuntu-01`
- **THEN** the List shows AW-21 in "Needs you", the Inbox has its card with "Paused · ubuntu-01 was revoked." and "Change assignee…", and the button opens the Assign dialog

### Requirement: Queue in the task detail
The task detail of a queued task SHALL show its label and its cause, for example "Queued · 2nd for claude@ubuntu-01 · 2 sessions working".

#### Scenario: Task with open dependencies
- **WHEN** AW-6 waits for AW-3
- **THEN** the task detail shows "Queued for claude@ubuntu-01 · waits for AW-3"

### Requirement: Terminal tab
The task detail SHALL have a Terminal tab. It SHALL show the newest snapshot from the terminal route in a monospace block with its device and capture time, read again every 10 s, the empty text "No terminal snapshot yet" and the Orca note. It SHALL have the button "Open the terminal" while the task has a session. Above the snapshot, the tab SHALL show only the cards that act on the terminal: an open "Take over terminal" gate and a `login_expired` pause with "Sign in". When other items need the person, the tab SHALL show one line "<n> items need you" with the button "Show in Activity", which opens the Activity tab.

#### Scenario: Snapshot shown
- **WHEN** the person opens the Terminal tab of AW-12 and ubuntu-01 wrote a snapshot
- **THEN** the tab shows the screen with `[redacted:<name>]` in place of the value, "ubuntu-01" and the capture time

#### Scenario: Other gates as one line
- **WHEN** AW-12 has an open Answer question gate and the person opens the Terminal tab
- **THEN** the tab shows "1 item needs you" with "Show in Activity" and no gate card

### Requirement: Open the terminal and Sign in
The main process SHALL have the call `openTerminal {ws, task, action: "attach" | "sign_in"}`. It SHALL read the terminal route and use the target of the action. For a local `terminal` target it SHALL open Terminal.app through `/usr/bin/osascript` with the argv as separate arguments after the script (`on run argv`, `quoted form of` each argument), so no argument goes into the script text. For a local `orca` target it SHALL run `<orca> worktree activate --worktree path:<worktree> --json`. Each program SHALL start with `execFile` and no shell, through one adapter module. For a `copy` target it SHALL start nothing and return the command. The "Take over terminal" card SHALL have the button "Open the terminal" (action `attach`), and a `login_expired` pause SHALL have the button "Sign in" (action `sign_in`). The card SHALL show "Opened in Terminal", or "Run this command on <device>:" with the command and a Copy button.

#### Scenario: Local tmux session
- **WHEN** the person selects "Open the terminal" for a session in tmux on this Mac
- **THEN** the app runs `/usr/bin/osascript` with the script and the arguments `<tmux> -L aw attach -t aw:aw-<task>`, and shows "Opened in Terminal"

#### Scenario: Remote device
- **WHEN** the session runs on ubuntu-01
- **THEN** the app starts no program and shows `ssh -t ubuntu-01 tmux -L aw attach -t aw:aw-<task>` with a Copy button

#### Scenario: Local Orca session
- **WHEN** the session runs in Orca on this Mac
- **THEN** the app runs `<orca> worktree activate --worktree path:<worktree> --json`

#### Scenario: Sign in
- **WHEN** a task shows "Paused · login expired" for this Mac and the person selects "Sign in"
- **THEN** the app opens Terminal.app with `<claude> auth login`

### Requirement: Gate cards with the full context
A gate card SHALL NOT show decisions: `data.decisions` of a gate from before openspec proposal-and-discussion SHALL show only in the Session tab, and the card SHALL show the gate text as written. The card SHALL read `gate.opened` from the work events of the task (`types=gate.opened,proposal.proposed,result.posted,artifact.added&newest=true`), not from the thread window. An "Approve result" card SHALL list the artifacts of its `result.posted` with name and size, each with "Open".

#### Scenario: Old gate with decisions
- **WHEN** an open custom gate from before the rename has 2 decisions
- **THEN** the card shows its text and its options, and no decision picker and no "Send my choices"

#### Scenario: Result artifacts
- **WHEN** the result of AW-12 names `artifacts/ubuntu-01/shot.png` and `artifacts/ubuntu-01/report.xml`
- **THEN** the "Approve result" card lists both with their sizes and an "Open" button

### Requirement: Open a task artifact
The main call `openTaskArtifact {ws, task, path}` SHALL accept only a path that starts with `artifacts/`, is a file of the task files route, and whose real path stays in the task folder. It SHALL open the types `png jpg jpeg gif webp pdf txt md log json xml csv` in the default app, and SHALL show any other type in Finder. It SHALL never open another file.

#### Scenario: Image
- **WHEN** the person selects "Open" on `artifacts/ubuntu-01/shot.png`
- **THEN** main opens the file in the default app

#### Scenario: Program
- **WHEN** an artifact is `artifacts/ubuntu-01/run.command`
- **THEN** main shows it in Finder and does not open it

#### Scenario: Path outside the artifacts
- **WHEN** the renderer sends `log/ubuntu-01.jsonl` or `artifacts/../log/ubuntu-01.jsonl`
- **THEN** main refuses and opens nothing

### Requirement: Answer notices
After an answer, the card SHALL show: for the error `gate_not_open`, "Another answer resolved this gate first: “<answer>”. AW did not send your answer.", or "AW closed this gate first: “<answer>”. AW did not send your answer." when the details have `answer_event: null`; for `applied: false`, "AW did not use your answer: <reason>."; for an answer that the reply marks `use: comment`, "Your answer came after another answer. It is a comment now.", or "Your answer came after AW closed this gate: “<answer>”. It is a comment now." when the gate has no answer event. The notice SHALL show also when the gate closes before the reply arrives. In the Inbox, the card of the task SHALL stay until the person closes the notice.

#### Scenario: Gate resolved first
- **WHEN** the person answers a gate that this device knows as resolved with "Approve"
- **THEN** the card shows "Another answer resolved this gate first: “Approve”. AW did not send your answer."

#### Scenario: Refused answer in the Inbox
- **WHEN** the person answers "Approve" in the Inbox, awd refuses with `gate_not_open`, and the task leaves the "Needs you" lane
- **THEN** the Inbox keeps the card of the task with the notice until the person closes it

#### Scenario: Gate that AW closed
- **WHEN** the person answers "Allow once" to a gate that the owner device closed with "Session ended"
- **THEN** the card shows "AW closed this gate first: “Session ended”. AW did not send your answer."

### Requirement: Thread window
The thread SHALL show the newest 500 events of the task. "Show older" SHALL add the 500 events before them. The window SHALL stay one list in merge order after each refresh.

#### Scenario: Long thread
- **WHEN** a task has 1,100 events
- **THEN** the thread shows the newest event and "Show older"; after "Show older" it shows 1,000 events

### Requirement: Design system
The desktop app SHALL follow `docs/design.md`. The color tokens SHALL live in `@aw/ui/tokens` for the dark and the light scheme, and `createAppTheme()` SHALL take each color, type size, radius and component default from them. A Typography `color` prop with a palette path (`text.secondary`, `warning.main`, `aw.text2`) SHALL show the color of that path. Each text token and each status color SHALL have a contrast of at least 4.5:1 on the surfaces of `docs/design.md` 2.2 and 2.3, and `onAccent` on `accent` and `onYou` on `you` SHALL too. The app SHALL bundle its fonts (Inter Variable, Geist Mono Variable) and load no font from the network. Keyboard focus SHALL show a 2 px ring in the `focus` color on `:focus-visible`, and no ripple. Dialogs, menus and popovers SHALL use the `overlay` surface with no elevation gradient. The window SHALL have the `canvas` color of the system scheme as its background; on macOS it SHALL use the hidden inset title bar, with the traffic lights in a 44 px row of the sidebar and the top rows as drag regions.

#### Scenario: Token contrast
- **WHEN** the test computes the WCAG contrast of `text3` on `surface` in the light scheme
- **THEN** the value is at least 4.5

#### Scenario: Secondary text
- **WHEN** a screen shows a meta line as a Typography with `color="text.secondary"`
- **THEN** the line has the `text3` color, not the `text` color

#### Scenario: Keyboard focus
- **WHEN** the person moves the focus to a sidebar item with Tab
- **THEN** the item shows a 2 px ring in the `focus` color, and its fill does not change to the accent

#### Scenario: Fonts offline
- **WHEN** the app starts with no network
- **THEN** the page text uses "Inter Variable", loaded from an `app://` file

#### Scenario: macOS window
- **WHEN** the app opens its window on macOS in the dark scheme
- **THEN** the window options have `titleBarStyle: "hiddenInset"` and the background `#08090A`, and the sidebar starts with a 44 px drag row

### Requirement: Task activity
The Activity tab SHALL show the Assign card and a pause first; then the first message once as the description, as Markdown with raw HTML off, with a "Show raw" switch that shows the exact text; then the activity rows in merge order, oldest first. The header chip "Needs you: <reason>" SHALL scroll to the row that needs the person. One table SHALL decide for each event the row style and the text, with an entry for each type of the contract. The table and the rule SHALL agree with the shared fixture `contracts/fixtures/activity/cases.json`, which the phone tests too. Activity SHALL have 3 row styles:
- **Message**: an agent message (`message.agent` with the source `tool` or no source, `message.human` with the source `agent`), a person message (`message.human` with the source `typed` or `phone` and no `delivery_id`, `message.sent` that is not a nudge, `comment.added` by a person), a question (`gate.opened` of the kind `question` or `reply`: an agent message with the gate text and, while the gate is open, its options as buttons and the chip "Waits for your reply"), and an answer (`gate.answered` of a question or reply: a person message with the answer and the comment).
- **Proposal card**: the `proposal.proposed` of the newest version ("Proposal card").
- **Task line**: `task.created` (as "Created by <by>", without the text), `task.assigned`, `task.rekeyed`, `task.edited`, `task.stage_changed`, `task.paused`, `task.resumed`, `task.done`, `task.archived`, `task.learned`, `result.posted`, `artifact.added`, a `proposal.proposed` that a newer version replaced ("Proposal v<n> · replaced by v<m>"), the approval of a proposal ("Proposal v<n> approved by <by>"), an answered gate of another kind ("<gate> answered: <answer>"), and a `session.ended` with the reason `stopped` or `crashed` as a line with the cause and the next step (principle 2): "Session stopped on <device>: a person stopped it or ended the agent. AW starts no new session until a person starts one." or "Session crashed on <device>: the agent process ended and AW did not restart it. AW starts no new session until a person starts one."

An open gate of another kind (Approve result, Approve command, Fix a file, a custom gate, …) SHALL show its gate card at its place in time. Activity SHALL NOT show the `gate.opened` of a proposal, a `gate.resolved`, a `comment.added` by `aw@<device>` (for example "Context compacted"), a `message.agent` with the source `turn`, a `message.human` with the source `system`, a nudge notice, a `message.human` that repeats a message, a notice or the first message, a `session.ended` with another reason, or an unknown type: these show in the Session tab.

Each message SHALL show as Markdown with raw HTML off, as a line with a 2 px edge in the colour of its author (agent or person) and the same text sizes for each author. A message longer than 6 lines SHALL show its first 6 lines and "Show more". A `message.human` with the source `agent` SHALL show as an agent message with its `body` and the line "<label> · arrived in the terminal", for example "Subagent report · arrived in the terminal". The apps SHALL NOT parse the frame of an agent tool: the agent plugin gives the label and the body. The Session tab SHALL show the raw text of each event; a `message.human` with a `label` SHALL show the label above the raw text.

#### Scenario: First message once
- **WHEN** the person opens a task whose thread has `task.created`, `task.claimed`, `session.started` and a `message.human` with source `first`
- **THEN** Activity shows the first message once as the description, the line "Created by human@macbook-pro", and no claim, session or input row

#### Scenario: Question as a message
- **WHEN** the agent of AW-12 asks "Where do the counters live?" with the options "Redis" and "In memory"
- **THEN** Activity shows an agent message with the question, the buttons "Redis" and "In memory" and the chip "Waits for your reply", and no "… opened" line

#### Scenario: Answer as a message
- **WHEN** the person selects "Redis"
- **THEN** the question has no buttons, and a person message "Redis" follows it

#### Scenario: One proposal
- **WHEN** the agent sent proposal v1 and then v2
- **THEN** Activity shows the line "Proposal v1 · replaced by v2" at the place of v1, and one proposal card for v2

#### Scenario: AW note
- **WHEN** the thread has `comment.added` "Context compacted at 10:51 UTC." by `aw@macbook-pro`
- **THEN** Activity has no row for it, and the Session tab shows it

#### Scenario: Message from the terminal
- **WHEN** the person types "Use cents." in the terminal of the session
- **THEN** Activity shows a person message "Use cents." with "typed in the terminal"

#### Scenario: Subagent report
- **WHEN** the thread has `message.human` with the source `agent`, the label "Subagent report" and a body
- **THEN** Activity shows "Subagent report · arrived in the terminal" and the report as Markdown

#### Scenario: Stopped session
- **WHEN** the session of AW-12 on ubuntu-01 ended with `stopped`
- **THEN** Activity shows the task line "Session stopped on ubuntu-01: a person stopped it or ended the agent. AW starts no new session until a person starts one."

#### Scenario: Turn text stays in Session
- **WHEN** the thread has a `message.agent` with the source `turn`
- **THEN** Activity has no row for it, and the Session tab shows it with "turn text"

#### Scenario: Nudge notice
- **WHEN** the thread has a `message.sent` with `kind: nudge`
- **THEN** Activity has no row for it, and the Session tab shows it

#### Scenario: Claude Code notice only in Session
- **WHEN** the thread has `message.human` with the source `system` and the label `Claude Code notice: Background command "pnpm test" completed (exit code 0)`
- **THEN** Activity has no row for it, and the Session tab shows the label and the raw text

### Requirement: Appearance
Settings SHALL have "Appearance" with System, Light and Dark. The choice SHALL be stored as `appearance` in `<userData>/aw-desktop.json` (default `system`; an unknown value counts as `system`). The main process SHALL set `nativeTheme.themeSource` to the choice at the start, before the first window, and after each change, so the renderer, the window background and the menus use that scheme.

#### Scenario: Choose Light
- **WHEN** the system scheme is dark and the person selects Light in Settings
- **THEN** the app sends `setAppearance` with `light`, `aw-desktop.json` has `"appearance": "light"`, and the page uses the light tokens

#### Scenario: Restart keeps the choice
- **WHEN** `aw-desktop.json` has `"appearance": "light"` and the app starts
- **THEN** the first window has the light `canvas` background and the page uses the light tokens

### Requirement: Loading rows
While the data of a screen loads, the screen SHALL show nothing for 300 ms, then skeleton rows of the size of its content, not a "Loading …" text line. This applies to Devices & sync, Knowledge, Files, the task detail, the Board and List, and the Inbox.

#### Scenario: Slow load
- **WHEN** the devices route has not replied after 300 ms
- **THEN** the Devices page shows skeleton rows and no text "Loading"

### Requirement: Settings sections
The Settings page SHALL show titled sections: Appearance, Startup ("Open at login"), Notifications, Sync across networks, Workspaces on this computer and Setup check. "Workspaces on this computer" SHALL list each workspace of this device with its name and its folder, from the workspaces route. The recovery phrase reminder SHALL stay above them.

#### Scenario: Open at login has a title
- **WHEN** the person opens Settings
- **THEN** the "Open at login" switch is in a section with the title "Startup"

#### Scenario: Workspace folders
- **WHEN** this device has the workspaces Personal at `~/AW/Personal` and demo at `/srv/work/demo-aw1`
- **THEN** "Workspaces on this computer" shows both names with these folders

### Requirement: Native folder picker
The bridge SHALL have the call `chooseFolder` with `purpose` (`checkout` or `workspace`) and an optional absolute `default_path`. Main SHALL show the native folder dialog (open a folder, create a folder) and SHALL return the chosen absolute path, the folder name, and `git: true` when the folder has a `.git` folder or file; on cancel it SHALL return `path: null`. Main SHALL refuse a relative `default_path`. The renderer SHALL get a checkout path only from this call or from a path that the person typed in Project settings.

#### Scenario: Pick a checkout
- **WHEN** the person picks the folder `/Users/example/dev/example-org/billing-api`, which has a `.git` folder
- **THEN** `chooseFolder` returns `path: /Users/example/dev/example-org/billing-api`, `name: billing-api` and `git: true`

#### Scenario: Cancel
- **WHEN** the person cancels the folder dialog
- **THEN** `chooseFolder` returns `path: null`, and the field keeps its value

### Requirement: Top bar with no workspace
The top bar SHALL show Sync and New task only when a workspace exists. The top bar SHALL have no "New session" button.

#### Scenario: First run
- **WHEN** the app starts and awd has no workspace
- **THEN** the top bar shows no Sync or New task button

#### Scenario: Workspace
- **WHEN** a workspace exists
- **THEN** the top bar shows Sync now and New task, and no New session

### Requirement: Question details and context on gate cards
A question message in Activity and in the Inbox detail SHALL show the gate title in bold and the gate text as Markdown when the gate has a body (the trimmed text is not empty and not the trimmed title). A body longer than 12 lines SHALL show its start and "Show more". A `question` or `reply` gate with no body SHALL show "Context": the `message.agent` texts after the last event by `human@…` before its `gate.opened`, oldest first, at most 5, each longer than 6 lines clamped with "Show more". With no such message, the question SHALL show no Context. An option with a description SHALL show the description under its label.

#### Scenario: Details
- **WHEN** the agent asks "Which queue library?" with details
- **THEN** the message shows the question in bold, the details as Markdown, and then the option buttons

#### Scenario: Analysis before the question
- **WHEN** the agent writes its analysis with `aw message` and then asks "Which option? (see the gate message above)" in the same turn
- **THEN** the question message shows the analysis under "Context" above the buttons a, b, c and d

### Requirement: Gate cards with questions
When `gate.opened` has `questions`, the card SHALL show each option description under its label. A gate with one single-choice question SHALL keep one button per option. A gate with 2 or more questions, or a multiSelect question, SHALL show each question with its header and its options as choices (one pick, or any picks for multiSelect), and "Send answers", which sends one answer: `"<question>"="<answer>"` for each question joined by `, `, multiSelect labels joined by `, `, and `(no option selected)` for a question with no pick.

#### Scenario: Two questions
- **WHEN** the person picks "Library B" for "Which queue library do we use?" and "Unit tests" and "Leak check" for "Which checks must run before the release?", and selects "Send answers"
- **THEN** the answer is `"Which queue library do we use?"="Library B", "Which checks must run before the release?"="Unit tests, Leak check"`

### Requirement: Session link in the summary
The session summary of the Session tab SHALL show the full session id (the Claude session id), the session name, the terminal (`tmux window <window> · pane <pane>` or `Orca terminal <pane>`) and the pid, when `session.started` has them. The merge SHALL copy `name`, `terminal` and the pane pid into the session view. A `session.resumed` of the same session SHALL keep the name, and SHALL replace the terminal and the pid when it has them.

#### Scenario: Link of a tmux session
- **WHEN** `session.started` of AW-7 has the name `AW-7`, the window `aw-01a2`, the pane `%12` and the pid 4242
- **THEN** the session summary shows the full session id, "AW-7", "tmux window aw-01a2 · pane %12" and "pid 4242"

### Requirement: Proposal versions in the task detail
The Proposal field SHALL list each version. A version SHALL open to the full text of the file of its `proposal.proposed` event (`proposal/v<n>.md`, or `approach/v<n>.md` from before the rename). The chip SHALL be "Approved" for the approved version, "Waits for you" for the latest version when no version is approved or the latest version is newer than the approved one, and "Replaced" for each other version.

#### Scenario: New version after an approved one
- **WHEN** v1 of AW-12 is approved and the agent proposes v2
- **THEN** v1 shows "Approved" and v2 shows "Waits for you"

#### Scenario: Full text
- **WHEN** the person opens v2
- **THEN** the field shows the full Markdown of `proposal/v2.md`

#### Scenario: Version from before the rename
- **WHEN** the task has `approach.proposed {version: 3, file: approach/v3.md}`
- **THEN** the field lists v3 and opens `approach/v3.md`

### Requirement: Proposal card
The proposal card SHALL show "Proposal v<n>", the author and the time, the proposal as Markdown (the first 240 px and "Show more", with no scroll box of its own), and a full screen button. While its gate is open, it SHALL show the chip "Waits for your approval", the button "Approve proposal" and the line "To change it, write a message." After the approval it SHALL show "Approved by <by>" and no button. The card SHALL use the text size of the device ("Proposal text size"). "Approve proposal" SHALL send the answer "Approve" with the gate version. A message that the person sends while the gate is open SHALL go to the session, and the card SHALL stay open.

#### Scenario: Approve
- **WHEN** the person selects "Approve proposal" on proposal v2 of AW-12
- **THEN** the app sends `answerGate` with "Approve", and after the resolution the card shows "Approved by human@macbook-pro"

#### Scenario: Discuss
- **WHEN** the person writes "Also send Retry-After" in the message box while proposal v2 waits
- **THEN** the message goes to the session, and the card still shows "Approve proposal"

### Requirement: Proposal in full screen
The full screen button of the proposal card SHALL open the proposal over the whole window: the title "Proposal v<n>", the task key and title, the text size control, Close, the proposal as Markdown with a maximum width of 760 px, and at the bottom "Approve proposal" (while the gate is open) and "Discuss". Esc and Close SHALL close the view. "Discuss" SHALL close the view and put the cursor in the message box.

#### Scenario: Open and close
- **WHEN** the person selects the full screen button of proposal v2, then presses Esc
- **THEN** the view shows the full proposal, and Esc shows the task page again

#### Scenario: Discuss from full screen
- **WHEN** the person selects "Discuss" in the full screen view
- **THEN** the view closes and the message box has the focus

### Requirement: Proposal text size
The text size control SHALL have A− and A+ and show the size. The size SHALL be 14 to 24 px in steps of 2 px, 16 px by default. The app SHALL save the size as `proposal_text_px` in `aw-desktop.json` and SHALL use it for each proposal, in the card and in the full screen view, also after a restart. The rule SHALL be `proposalTextSize` of `shared/client`, tested with the cases of `contracts/fixtures/gates/proposal-text-size.json`.

#### Scenario: Larger text is kept
- **WHEN** the person selects A+ twice in the full screen view and starts the app again
- **THEN** the proposal text is 20 px in the card and in the full screen view

#### Scenario: Limits
- **WHEN** the size is 24 px and the person selects A+
- **THEN** the size stays 24 px and A+ is disabled

### Requirement: New task with an agent session section
The New task dialog SHALL have 2 titled sections and no other explanation text:
- "Task": the first message (required), the title (made from the first line of the first message when empty), the project, the parent task, the test server and the credentials (chips from the credential list).
- "Agent session": the radio choice "Start a session now" or "Do not start a session". With "Start a session now", it SHALL show the fields of `AgentSessionFields`: Agent, Device, Runs in, Work in, then the options of the agent plugin (Permissions for each agent; for Claude Code: Model and Agent teams).

The fields SHALL start with the last choices of the project. The main button SHALL always be "Create task". "Create task" SHALL call `createTask` with the assignee `<agent>@<device>`, the `session_host` and the `session_options` only for "Start a session now". An empty select SHALL show "None". With no open project, the dialog SHALL show "Add a project first" with the button "Add a project" and no form. A workspace dialog SHALL keep the workspace of the moment it opened. While it is open, the app SHALL ignore the commands of the app menu and the Tray that open a dialog.

#### Scenario: Start a session now
- **WHEN** the project billing-api has no task of a person, and the person writes a first message and selects "Create task"
- **THEN** `createTask` gets the assignee `claude@macbook-pro`, `session_host: tmux` and `permission_mode: skip`

#### Scenario: Do not start a session
- **WHEN** the person selects "Do not start a session" and "Create task"
- **THEN** `createTask` gets no assignee, and the button label stayed "Create task"

#### Scenario: Both hosts for each device
- **WHEN** the health of macbook-pro has the hosts tmux and orca, and the health of ubuntu-01 has only tmux
- **THEN** Runs in shows tmux and Orca for each of the 2 devices

### Requirement: Start session dialog
The task page, the phone task page and the Activity card SHALL open "Start session" with `AgentSessionFields` and the last choices of the project, and the buttons Cancel and "Start session". "Start session" SHALL write a person `task.assigned` with the assignee, the `session_host` and the `session_options`. "Start new session…" SHALL open the same dialog. The dialog SHALL keep the workspace of the moment it opened.

#### Scenario: Start a session of a task with none
- **WHEN** AW-1 has no session and the person selects "Start session…", then "Start session"
- **THEN** the app sends `startSession` with the chosen `claude@<device>`, and the device of the agent claims AW-1

### Requirement: Agent session on the task page
The properties SHALL start with the group "Agent session":
- with no session: "No session" and "Start session…";
- with a session: the state (Running, or Stopped with the cause), Agent, Device, Runs in, each link field of the agent and the host plugins with its label, Works in, the options, and the actions. A running session has Open terminal (or Open in Orca) and Stop. A stopped session has "Resume session" and "Start new session…".

Activity SHALL start with the card "No agent session" with "Start session…" when the task has no session, and with the card "Session stopped on <device>: <cause>" with "Resume session" and "Start new session…" when the current session ended with `crashed`, or the task has a pause that needs the person. A usage limit SHALL add the line "The limit resets at <time>." The header SHALL show the chip "Needs you: start a session" for a task with no session and no done stage.

#### Scenario: Crashed session
- **WHEN** the session of AW-2 ended with `crashed` on macbook-pro
- **THEN** Activity shows "Session stopped on macbook-pro: the agent exited" with "Resume session", and "Resume session" sends `resumeSession` with the session id

#### Scenario: Link of an Orca session
- **WHEN** the session of AW-2 runs in Orca with `host_ref {worktree, terminal, orca_session}` and `agent_ref {session_id, name}`
- **THEN** the group shows the rows "Orca worktree", "Orca terminal", "Orca session", "Claude session" and "Name"

### Requirement: Attach images on the desktop
New task, the task message box and the Inbox "Ask the agent" box SHALL accept images by a drop on the box, by a paste, and by the icon button "Attach". During a drag over the box, the box SHALL show an outline. Each chosen image SHALL show as a chip with a thumbnail and a remove button. The renderer SHALL send the bytes to main, and main SHALL upload them to awd.

#### Scenario: Drop an image
- **WHEN** a person drops `screen.png` on the message box of AW-3
- **THEN** a chip with the thumbnail of `screen.png` shows above Send

#### Scenario: Attach with the keyboard
- **WHEN** a person moves the focus to "Attach", presses Enter and selects a file
- **THEN** the image shows as a chip

### Requirement: Images and an open question
In the task message box, a send with images SHALL write a message, also while a question gate is open, because a gate answer has no images. "Attach" SHALL be enabled only while a session of the task runs. The images of the first message SHALL show under the Description of the Activity tab.

#### Scenario: Question open
- **WHEN** a question gate of AW-3 is open and a person sends "See this" with one image
- **THEN** AW writes `message.sent` with the image, and the gate stays open

### Requirement: Check of a selected Orca
"Runs in" of `AgentSessionFields` and of the topic dialog SHALL always show tmux and Orca. When the person selects Orca, or selects another device while Orca is selected, the app SHALL read the session-hosts route again. For this device, Orca is available when `orca.available` is true. For another device, Orca is available when the `hosts` of its health have Orca. When Orca is available, it SHALL stay selected. When it is not, or when the read fails, the app SHALL select tmux and show "Orca is not available on <device>" with the reason when awd gives one. The main button SHALL wait for the check. A later change of the health SHALL NOT change the selection. A newer selection SHALL cancel the result of an older check.

#### Scenario: Orca available with the default off
- **WHEN** the bindings of this device have `use_orca: false`, Orca is available, and the person selects Orca and "Create task"
- **THEN** Orca stays selected, and `createTask` gets `session_host: orca`

#### Scenario: Orca does not run
- **WHEN** the Orca runtime of this device does not run and the person selects Orca
- **THEN** tmux is selected again, and the form shows "Orca is not available on macbook-pro" with the reason

#### Scenario: Another device with no Orca
- **WHEN** Orca is selected and the person selects the device ubuntu-01, whose health has only tmux
- **THEN** tmux is selected, and the form shows "Orca is not available on ubuntu-01."

#### Scenario: Another selection during the check
- **WHEN** the person selects Orca and then tmux before the check ends
- **THEN** tmux stays selected and the form shows no cause

