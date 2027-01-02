# Agent Workspace — Desktop design system

| Item | Value |
|---|---|
| Document | The look and the components of the desktop app and the phone app |
| Version | 0.2 (2026-11-24, owner request: one style, the palette of the prototype, on the desktop and the phone) |
| Readers | People who change a desktop screen, reviewers |
| Source of truth | `principles.md`. This file wins over the look of older screenshots. The prototype wins for the content and the order of each screen. |
| Code | `shared/ui/src/index.ts` (`createAppTheme()`, `tokens`), `desktop/src/renderer/src/components/AppShell.tsx`, `android/app/.../ui/Theme.kt` and `Compact.kt` |
| Status | Built: the tokens, the theme, the fonts, the icons, the window and the look of the sidebar and the top bar (openspec `design-system`); the task view of 8.6 on the desktop (openspec `task-view-focus`) and on the phone (openspec `phone-task-focus`); the pages of 8.16, the loading rows of 8.13.2 and Appearance (openspec `screens-align`); the create flows of 8.17 and the empty states of 8.13.1 (openspec `create-flows`); the session options of 8.18 (openspec `session-options`); the New projects setting of 8.16.8, the New task layout of 8.18.1 and the phone New task bar of 8.18.7 (openspec `permissions-default`); the sidebar and switcher of 8.2, the top bar of 8.3, the project tabs, All tasks, the Inbox list and detail, the List of 8.4, the Board of 8.5, the command menu of 8.9 and the screen keys of 9 (openspec `navigation-prototype`); Tasks, the project filter, Projects, the Inbox of cards and Sources of 8.2 to 8.3.4 (openspec `nav-tasks-needs-you`, `inbox-mattermost` and `inbox-topics`). Changed by `decisions/2026-11-29-agent-session-link.md` (openspec `agent-session-link`): 8.3, 8.3.3, 8.3.4, 8.6, 8.9, 8.17, 8.18 and 9. |

Color reference: the palette of the AW prototype (local only, not in the repository). Its surfaces, text colors and status colors are the tokens of section 2, and its yellow is the one accent. The desktop and the phone use the same values (openspec `polish-prototype-style`).

Layout sources: the public DESIGN.md analyses at https://github.com/voltagent/awesome-design-md/blob/main/design-md%2Flinear.app%2FDESIGN.md (MIT) and https://getdesign.md/linear.app/design-md. AW took ideas, not text. The app shows no name, logo or color set of another product.

## 1. Principles
1. **The content is the interface.** The task list, the gate and the agent text carry each screen. The chrome stays quiet: neutral grays, thin lines, no decoration.
2. **One accent: the prototype yellow.** The primary action of a view, the focus ring, links and the selected item mark use the yellow of the prototype, the same color as "Needs you": the next action of the person is yellow. Other colors are status colors only. No second accent (no indigo, no wallpaper color on the phone).
3. **Color means status.** Amber means "Needs you". Blue means "Running". Green means "Done" or "Allowed". Red means an error or a destructive action. Gray means "Waiting" or "Paused". Never use a status color for decoration.
4. **Depth from surfaces, not shadows.** A raised item gets a lighter surface and a hairline. Only menus, popovers and dialogs get a shadow.
5. **Dense, but readable.** The base text is 13 px. A list row is 36 px high. Each screen shows the most important data without scroll at 1280 × 800 px.
6. **Keyboard first.** Each action has a keyboard path. The focus ring is always visible. Shortcuts show next to their menu items and buttons.
7. **A native Mac window.** The traffic lights sit in the sidebar. The top area moves the window. The app follows the system light or dark setting.
8. **Evidence first** (principle 7). Show the terminal line, the test report or the artifact, not a decorative status.

## 2. Color tokens
The tokens live in `@aw/ui/tokens` (`shared/ui/src/tokens.ts`). Screens use only the MUI palette: the MUI names (`text.secondary`, `warning.main`) or the group `aw` (`aw.canvas`, CSS `--mui-palette-aw-canvas`). Never write a hex value in a component.

### 2.1 Surfaces and lines
| Token | Dark | Light | Use |
|---|---|---|---|
| `canvas` | `#08090A` | `#F7F7F8` | The window, the sidebar, the title area |
| `surface` | `#0F1011` | `#FFFFFF` | The main content area, lists, the task view, inputs |
| `raised` | `#141517` | `#F4F4F5` | Cards, the gate card, code blocks |
| `overlay` | `#1B1C1F` | `#FFFFFF` | Menus, popovers, dialogs |
| `overlayHover` | `#232428` | `#F1F1F3` | A hovered item in a menu or a dialog |
| `hover` | `rgba(255,255,255,.04)` | `rgba(0,0,0,.035)` | Row hover on any surface |
| `selected` | `rgba(255,255,255,.07)` | `rgba(0,0,0,.06)` | The selected row and the active nav item |
| `line` | `rgba(255,255,255,.08)` | `rgba(0,0,0,.08)` | Dividers, card borders |
| `lineStrong` | `rgba(255,255,255,.14)` | `rgba(0,0,0,.15)` | Input borders, the border of a hovered card |
| `scrim` | `rgba(0,0,0,.6)` | `rgba(0,0,0,.24)` | The backdrop of a dialog |

### 2.2 Text
| Token | Dark | Light | Use | Minimum contrast |
|---|---|---|---|---|
| `text` | `#F7F8F8` | `#171717` | Titles, body | 4.5:1 on `surface` and `raised` |
| `text2` | `#C9CDD3` | `#3F3F46` | Secondary body, values in a properties panel | 4.5:1 |
| `text3` | `#8A8F98` | `#5E5E66` | Labels, meta, timestamps, placeholders | 4.5:1 on `surface` |
| `textDisabled` | `#62666D` | `#A1A1AA` | Disabled controls only | none |

### 2.3 Accent and status
| Token | Dark | Light | Use |
|---|---|---|---|
| `accent` | `#F0B429` | `#8F5200` | The fill of the primary button and of the main answer of a gate |
| `onAccent` | `#1A1200` | `#FFFFFF` | Text on `accent` (4.5:1) |
| `accentText` | `#F0B429` | `#8F5200` | Links, the selected tab mark |
| `focus` | `#F0B429` | `#8F5200` | The focus ring (3:1 on `canvas` and `surface`) |
| `run` | `#4EA7FC` | `#1D6FD6` | Running work, stages Discuss to Review |
| `you` | `#F0B429` | `#8F5200` | "Needs you", the gate card, the gate action button |
| `onYou` | `#1A1200` | `#FFFFFF` | Text on a `you` fill |
| `wait` | `#9AA0A9` | `#5E5E66` | Waiting, paused, queued |
| `ok` | `#4CB782` | `#14804F` | Done, allowed, synced |
| `err` | `#EB5757` | `#C93434` | Errors, Deny, Revoke, Stop |
| `term`, `termFg` | `#0A0B0C`, `#C9CDD3` | `#16171A`, `#D5D8DD` | The terminal snapshot (dark in both schemes) |

Each status color has a tint for chips and banners: the color at 12 % to 14 % opacity, and a line at 32 % to 40 %.

## 3. Typography
1. Font: Inter (variable) for all text, Geist Mono (variable) for task keys, paths, commands and the terminal. Both are bundled in the app from maintained npm packages. The app loads no font from the network (CSP `font-src 'self'`).
1a. Fallback font: JetBrains Mono 2.304 (variable, OFL 1.1, `THIRD_PARTY_NOTICES`) is the font after Inter and Geist Mono on the desktop (`desktop/src/renderer/src/fonts/`), and the monospace font of the phone (`res/font/jetbrains_mono.ttf`). It has each box drawing character (U+2500 to U+257F), so a tree or a table of an agent shows with no missing glyph. The npm package of JetBrains Mono has no box drawing range, so the app bundles the release file.
1b. Phone (openspec phone-desktop-parity): Inter 4.1 (`res/font/inter.ttf`, the variable font of the `rsms/inter` release, with `cv11` and `ss01`) for all text except code. The roles of the table below map to `AwType` of `Theme.kt`, with 14 sp `body` and `body-strong`.
2. Turn on the Inter features `cv11` (single-story a) and `ss01` (open digits), and `tnum` for counts and times.
3. Use sentence case for all labels. Do not use uppercase section labels.

| Role | Size / line | Weight | Tracking | Use |
|---|---|---|---|---|
| `title-lg` | 22 / 30 | 590 | -0.015em | The task title in the task view |
| `title` | 18 / 26 | 590 | -0.01em | The page title |
| `title-sm` | 14 / 20 | 590 | 0 | A card title, a section title (a dialog title is 15 px) |
| `body-strong` | 13 / 20 | 510 | 0 | A row title, a button label, a nav item |
| `body` | 13 / 20 | 400 | 0 | Default text, the thread |
| `meta` | 12 / 16 | 400 | 0 | Meta lines, helper text, chips |
| `label` | 12 / 16 | 510 | 0 | Section labels in `text3`, property names |
| `micro` | 11 / 14 | 510 | 0.01em | Counts in badges, key hints |
| `mono` | 12 / 18 | 400 | 0 | Task keys, paths, commands |

## 4. Spacing, density and size
1. The base unit is 4 px. Use 4, 8, 12, 16, 24, 32 and 48 px. MUI `spacing(1)` is 4 px.
2. Heights:

| Item | Height |
|---|---|
| Title area and top bar (macOS) | 44 px |
| Sidebar item | 28 px |
| List row | 36 px (one line) |
| Board card | content height, 10 px padding |
| Button | 28 px (`small` 24 px) |
| Input and select | 32 px |
| Chip | 20 px |
| Tab | 32 px |
| Dialog | width 480, 560 or 720 px; padding 20 px |

3. Page content has a maximum width of 960 px for forms and settings. Lists and the board use the full width.
4. The sidebar is 240 px wide from 1200 px, an 80 px rail from 600 px (the traffic lights of macOS 26 reach x 76), and a drawer below 600 px.

## 5. Radius, borders and elevation
| Token | Value | Use |
|---|---|---|
| `r-xs` | 4 px | Chips, badges, key hints |
| `r-sm` | 6 px | Buttons, inputs, rows, nav items |
| `r-md` | 8 px | Cards, code blocks, the gate card |
| `r-lg` | 12 px | Dialogs, menus, popovers |
| `r-full` | 9999 px | Status dots, avatars |

1. Borders are 1 px `line`. An input uses `lineStrong`. A selected card uses `lineStrong`, not a color.
2. Elevation: level 0 is `surface`, level 1 is `raised` with a `line` border, level 2 is `overlay` with a `line` border and a shadow (dark: `0 8px 24px rgba(0,0,0,.5)`; light: `0 8px 24px rgba(0,0,0,.12)`).
3. Do not use the MUI elevation overlay. Paper has elevation 0 and the `overlay` color in menus and dialogs.

## 6. Motion
1. Durations: 100 ms for hover and press, 150 ms for menus and tabs, 200 ms for dialogs and panels.
2. Easing: ease-out to enter, ease-in to leave. A leave is shorter than an enter.
3. Animate only opacity and transform. Do not animate width or height.
4. With `prefers-reduced-motion: reduce`, use no transition longer than 100 ms and no movement.
5. Turn off the MUI ripple. Show the press state with the `selected` color.

## 7. Icons
1. Use one outline icon set: the `Outlined` variants of `@mui/icons-material`. Do not mix filled and outline icons.
2. Sizes: 16 px in rows, chips and buttons; 18 px in the sidebar.
3. Icons have the `text3` color. An active nav item has the `text` color.
4. An icon-only button has an `aria-label` and a tooltip with the shortcut.
5. Do not use emoji as icons.

## 8. Components
### 8.1 Window and title area (macOS)
1. The window uses the hidden inset title bar (`titleBarStyle: "hiddenInset"`). The traffic lights sit at x 16, y 14, inside the 44 px top row of the sidebar. When the sidebar is a drawer (below 600 px), the top bar starts 80 px from the left.
2. The top 44 px of the sidebar and of the main area move the window (CSS class `aw-drag`). Buttons, links and inputs in that row do not. Menus, dialogs, popovers and the drawer do not move the window: Electron finds drag regions by CSS, not by the element on top, so the theme makes the roots of the MUI overlays `no-drag`.
3. A double-click on the title area zooms the window (the system setting).
4. The window background is the `canvas` of the system scheme at the start (`backgroundColor`), so no white frame shows.
5. AW uses no vibrancy in phase 1: solid colors keep the contrast of the tokens.

### 8.2 Sidebar
1. Order from the top: the workspace switcher; Inbox (the count of the unread open cards); Tasks (the count of the "Needs you" rows in `you`); then, at the bottom above the footer, Projects, Knowledge, Sources, Credentials, Devices & sync and Settings; at the bottom, the device name, the sync state and Sync. The sidebar shows only the current workspace and has no row for each project (decision `2026-11-27-inbox-and-tasks`).
2. A project is a filter of Tasks and the Inbox (8.3.2). The page Projects lists the projects with their repository, devices and counts; a row opens Tasks › All with its filter, and its buttons open the project pages Knowledge, Files and Settings (`ProjectFrame`). The letter tile is neutral: `project.yaml` has no color, and color means status (principle 3).
3. The workspace switcher shows the letter tile and the name, and opens a menu: each workspace with its folder and a check mark on the current one, "Add a project…", "Add a workspace…", "Rename…", "Remove from this device…". "Join with a pairing code" is only on the first-run screen: a device with a workspace already has its identity.
4. Items are 28 px high, with an 18 px icon, a 13 px label (510) and a right-aligned count in `text3`. The active item has the `selected` fill. The Tasks count is the number of "Needs you" rows (tasks in the lane, tasks with an answer notice and files to fix, not open gates) in the `you` color.
5. The rail (600 to 1199 px) has the same items as icons with tooltips, the switcher as the letter tile, a divider above the tools, and Sync with a status dot.
6. The sync state is a dot in the status color and a short text: "Synced 12 s ago" (`ok`), "Syncing" (`run`), "3 changes not synced", "Sync is off", "No other device" (`wait`), "Sync failed" (`err`). Only a connected device that is not in sync makes "Syncing". An offline device with no change to get does not change the state. It opens Devices & sync. It reads the sync status again every 10 s.

### 8.3 Top bar
1. Left: the breadcrumb (workspace › screen; workspace › project › tab; or workspace › project › task key). The earlier parts are links; a project opens Tasks with its filter. Right: the "Needs you" count (it opens Tasks › Needs you), the sync state (from 1200 px), "Sync now" and "New task" with its key hint. The top bar has no "New session" button.
2. "New task" is the only primary (accent) button of the top bar.
3. Below 840 px "Sync now" shows an icon only. Below 600 px the breadcrumb shows its last part only, and each button shows an icon only, with a tooltip.

### 8.3.1 Tasks
1. The tabs "Needs you", "Working" and "All" with their counts, the project filter and, on All, the switch List / Board. The tab, the view, the filter and the selected row are in the route (`?tab=`, `?view=`, `?projects=`, `?item=`).
2. "Needs you" is a list and a detail: one row per task in the lane (the reason in `you`: "Reply to a question", "Approve proposal", "Approve result", …; the title, the key and the project) and per file to fix; then the section "Updates" (the knowledge of today and each device that is offline with changes of this workspace not synced). A task with an answer notice keeps its row until the person closes the notice.
3. The detail of a task has the key, the project, the assignee, "Open task", the title and the Activity row of each open gate (the question message with its buttons and a reply field, the proposal card, or the gate card). From 840 px the first row shows when no row is selected, or when the selected row left the list. Below 840 px the detail replaces the list, with Back.
4. "Working" has the groups "Working now", "Paused" and "Queued", which open the task. "All" has the List and the Board of 8.4 and 8.5.
5. The phone Tasks is the same: the tabs, the rows, the groups and the filter; a tap on a "Needs you" row opens the item as its own screen with "Open task" (`contracts/fixtures/inbox/items.json`).
6. With no project or no active task, "Needs you" shows its empty state (8.13.1) with the "Fix a file" cards and the "Knowledge today" card under it.

### 8.3.2 Project filter
1. A chip "Project" with a folder icon opens a menu: a search field ("Find a project") and one check row per project, by name. The Inbox adds "No project" first. The person selects 0, 1 or many rows.
2. The chip shows "Project", 1 or 2 names, or "<n> projects", and a clear button (×) next to it. The rule is `filterByProjects` of `shared/client` (`contracts/fixtures/filters/projects.json`).

### 8.3.3 Inbox
1. One list of cards (decision `2026-11-27-inbox-and-tasks`). A row: the checkbox, the unread dot (8 px, accent), the category icon in a 24 × 24 px box (Action: a check box in `run`; Question: "?" in `you`; Info: "i" in `text3`), the title (bold when unread), the topic, the project and the conversation, the urgency as 3 bars (high in `err`), and the date and the time in the time zone of the device (`Today 10:41`, `28 Dec 10:41`). Below 840 px the time is under the title. The pointer over a time shows the full time. A title shows no Markdown marks. Each title starts at the same place.
2. The filter bar: the chips All, Action, Question and Info with counts, the topic filter (one check row for each topic with its unread open cards, and "No topic"), the project filter (with "No project"), Unread with the number of unread open cards, Done, Invalid, the sort (Urgency ↓ or Newest ↓), and the source line ("Mattermost · 1 min ago") with Run now (⇧⌘R; ⌘R stays Sync now).
3. A card opens in a dialog (max 900 px wide; full screen below 600 px): the category icon, the title, Previous, Next and Close; the category menu, the urgency, the project, the topic, the conversation and the time; for an invalid card, "Invalid: <reason>" with "Mark valid" and "Open the new card"; the summary; the suggestion box (Action: "Suggested task" with "Create task…" and a form with the title, the required project, the first message and the section "Agent session" of 8.18, with the fixed button "Create task"; Question: "Suggested answer" with "Reply…", Copy, and the reply form "As @<user> · <conversation> · in the thread"); the messages word for word; "Ask the agent" with the asks and the answers; Done, Mark unread, "Run again" (the agent does the work of the card again, with the current instruction and settings) and "Open in Mattermost" in the footer. The messages, the asks and answers, and the suggested answer show as Markdown, with each new line as a line break (as in Mattermost). Keys: ↑ ↓ j k, r, t, d, u, Esc.
4. With no source and no card, the Inbox shows "No source yet" with "Add a source". Each topic whose session stopped by itself has the row "Session stopped: <topic>: <cause>" with "Resume session". An invalid card shows only with the filter Invalid, with its title struck through (openspec `inbox-topic-agent`).
5. The phone Inbox has the same rows, filter and sort; a tap opens the card as its own screen with the same parts. The time is on the second line of a row. A long press starts the selection, and the title row then has "Select all", "Mark read" and "Clear selection".
6. Selection (openspec `inbox-mark-read`): the filter bar starts with the checkbox "Select all". While a card is selected, "<n> selected", "Mark read" and "Clear selection" lie over the filter bar, so no row moves. A notice at the bottom shows the number of changed cards with "Undo".
7. The phone has no Sources screen: the Inbox header shows one row "Session stopped: <topic>: <cause>" with "Resume session" for each topic whose session stopped by itself (openspec `agent-session-link`).

### 8.3.4 Sources
1. The box Mattermost: the server, the token (a credential), the collecting computer, the connection ("Connected as @alex"), the last read and the waiting messages, Save, "Run now" and "Remove source" (`err` text, at the right). "Remove source" opens the confirm dialog "Remove Mattermost?" with Cancel and Remove.
2. "Topics" (openspec `inbox-topics`) with "New topic", then one block for each topic. The head of a block has the name, the state chip (Running, Stopped, No session), the interval, the computer, "Working" with the time of a running turn, Start or Stop (Start is disabled when the topic has nothing to read), and the icon button "Settings of <topic>". A session that stopped by itself shows "Session stopped: <cause>" and "Resume session" (openspec `agent-session-link`): Resume writes `inbox.session_requested {source, topic, request, action: "resume"}`, and awd never opens a stopped session by itself. A session that waits, or that runs in another way than the topic asks, shows its cause. Under it, one chip for each project, or "No project".
3. The items and the conversations of a topic are a vertical list, one row of 44 px each. An item row ("Direct messages and groups", "Mentions in other channels") has an `@` icon, the name and Remove. A conversation row has a `#` icon (an `@` icon for a direct message), the name, "Also in <topics>" (hidden below 600 px), the read level (All, Tagged) and Remove. The last row is "Add channels".
4. "Add channels" opens a dialog: the search, the tabs Suggested, All <n> and Selected <n>, a header checkbox for the shown channels, one row for each channel (checkbox, name, last message, the topics that read it), the read level of the new channels, Cancel and Add. A channel of the topic is checked and disabled. No result shows "No channel matches “<text>”." and "Clear the search".
5. The dialog "New topic" or "Topic · <topic>": the name, the projects (checkboxes), "Also read" (the 2 items), Every as text (for example `15m` or `1h30m`), From, To, the days, the instruction, "Time limit of a batch" (text such as `45m`), the section "Agent session", "Delete topic" (only for a topic that exists), Cancel and Save. "Agent session" (openspec `inbox-topic-agent`) uses the fields of New task (`SessionFields.tsx`): "Agent", "Device", "Runs in" (tmux, Orca), "Folder" with an info icon (empty: AW keeps a folder for the topic), "Permissions" and the options that the agent plugin describes. "Permissions" starts with "Skip permissions", as in New task, and shows a warning about the messages of other people. A topic on the collecting device stores no device, so it follows the collecting device. Save is disabled when the folder is not an absolute path.

### 8.4 Lists
1. A row is one line, 36 px: status icon (the icon of its group), task key (mono, `text3`), title (`body-strong`), then right-aligned chips, the assignee and the age. Below 840 px the assignee hides; below 600 px the chips hide.
2. A group header is 32 px with a collapse arrow, the group name and the count, on the `canvas` color. A click collapses or opens the group. The last group "Archived" holds the archived tasks; it is closed at the start, and each row has "Unarchive" at the right. The Board shows no archived task.
3. Hover uses `hover`. The selected row uses `selected` and a 2 px accent mark at the left.
4. Up and Down arrows move the focus between the rows. Enter opens. Esc closes the detail, except in a text field.
5. Phone (openspec phone-desktop-parity): the same row in two lines, at each width. Line 1 has the status icon of the stage, the key (mono, `text3`) and the title (`body-strong`, one line). Line 2 wraps as whole items: the chips (the reason, "Running", a pause), the queue text "Queued · 1st for claude@ubuntu-01 · starts soon" and "<assignee> · <age>". The list shows no empty stage group. The title line "All tasks <n>" has "New task" at its end, above the project tabs.
6. Phone from 600 dp: the Tasks list is a 320 dp pane, and a tap opens the task page next to it with "Open as page" (decision `2026-11-27-phone-desktop-parity`). "Open as page" shows the task page at the full width; Back returns to the list with the task selected. Home, an Inbox item and a push open the full-width task page.

### 8.5 Board
1. One column per stage with the stage name, the count and a short description (`STAGE_HINT`). The columns share the width with a minimum of 160 px, so all 6 show at 1280 px with the 240 px sidebar; below that the board scrolls sideways.
2. "Needs you" is a row (a swimlane) across the stage columns, so a card keeps its stage. Under it, the row "Everything else". With no task in "Needs you", the board has one row and no row labels. Each column is one region that spans the rows (CSS subgrid), and the row labels stay at the left in a side scroll.
3. A card is `raised`, `r-md`, with the key, the project tile and name, the title (2 lines at most), one state chip (Needs you, Paused, Queued or Moving; the column shows the stage), the assignee and the age. A "Needs you" card has a `you` line at 40 %, not a full amber fill.
4. An empty column shows "No tasks" in `text3` in its last row.

### 8.6 Task view (issue style)
1. A task opens as the task page at each window width, on the desktop and on the phone (decision `2026-11-25-task-page`). Header: Back, the key, the project, the state chips (and "Archived"), "<i> of <n> need you" with Previous and Next in the Inbox order, "Show list" (from 700 px of page width: a 300 px task list on the left, the tasks that need the person first, then the working tasks), then the stage progress (6 segments, with the stage name as text) and the title in `title-lg`. The icon button "Task actions" (⋯) opens a menu (openspec task-actions): "Stop session…" while a session runs on any device, "Archive task…" (`err` text) or "Unarchive task". Stop and Archive open a confirm dialog (8.8) that names the session device; with a running session, Archive says that AW stops the session first ("Stop and archive").
2. Tabs: Activity (default), Session, Terminal, Files. The tab bar scrolls at 400 px.
3. Activity (`decisions/2026-11-26-proposal-and-discussion.md`): first the card "No agent session" with "Start session…" (a task with no session), or the card "Session stopped on <device>: <cause>" with "Resume session" and "Start new session…" (the current session ended with `crashed`, or a pause needs the person; a usage limit adds the line "The limit resets at <time>."); then any other pause; then the first message once as the description (Markdown with its single line breaks, and a "Show raw" switch for the exact text); then the rows in time order, oldest first, with 3 styles only:
   1. **Message**: an agent or a person message, a line with a 2 px edge in the colour of the author and the same text sizes. A question of the agent is an agent message with the question in bold, its details as Markdown and, while open, its options as buttons and the chip "Waits for your reply". An answer is a person message. An input with the source `agent` (a message of another agent of the session) shows with the label of the agent plugin, for example "Subagent report". An input with the source `system` (a text of the agent tool, for example a Claude Code notice) shows only in Session, with its label. A message longer than 6 lines shows 6 lines and "Show more".
   2. **Proposal card**: the newest version only: "Proposal v<n>", the Markdown (240 px and "Show more"), a full screen button, and while open the chip "Waits for your approval", "Approve proposal" and "To change it, write a message." A replaced version leaves the task line "Proposal v1 · replaced by v2"; the approval is the task line "Proposal v2 approved by <who>".
   3. **Task line**: one muted line: created, assigned, stage, pause, done, result, artifact, an answered gate of another kind, a stopped or crashed session.
   An open gate of another kind (Approve result, Approve command, …) shows its gate card at its place in time. The header chip "Needs you: <reason>" scrolls to the row that needs the person. A task with no session and no done stage has the chip "Needs you: start a session". The content of Activity and Session and the message box are at most 840 px wide and centred.
4. The Activity rule is one pure function of the thread rows (`desktop/src/renderer/src/activity-model.ts`, `android/control` `ActivityRule`); both apps test it against `contracts/fixtures/activity/cases.json` (single rows and whole threads). A session input (`message.human`) shows only when the person typed it in the terminal (source `typed` or `phone` with no delivery id). The text of an agent turn (`message.agent` source `turn`), an old nudge notice (`message.sent` kind `nudge`; AW sends no nudge since `decisions/2026-11-29-agent-session-link.md`), the `gate.opened` of a proposal, each `gate.resolved` and each AW note (`comment.added` by `aw@<device>`, for example "Context compacted") show only in Session. A session end shows only when the session stopped or crashed, with its cause and the next step (principle 2, decision 37): "Session stopped on ubuntu-01: a person stopped it or ended the agent. AW starts no new session until a person starts one."
4a. Proposal in full screen: the title, the task key and title, A− and A+ (14 to 24 px, steps of 2 px, 16 px by default; each device keeps the size: `proposal_text_px` in `aw-desktop.json`, the file `proposal-text-px` on the phone), Close (Esc), the Markdown at most 760 px wide, and at the bottom "Approve proposal" and "Discuss" (it closes the view and puts the cursor in the message box). The card uses the same size.
5. Session: the session summary (state, device, host, claim epoch, session id, branch, task id, and the link fields of `agent_ref` and `host_ref` with the labels of `describe().link`, and the pid; "Stop session" is in the header menu), each older session of the task, then each raw event and message of the thread, "Show older" and the original conversation (principle 8). Nothing in Session is hidden.
   Each tab except Activity shows one line "<n> items need you" with "Show in Activity" when a gate, a start, a stopped session or a pause needs the person. A gate never hides behind a tab.
6. Terminal: the snapshot. Above it only the cards that act on the terminal ("Take over terminal", "Sign in"); other open items are one line with "Show in Activity".
7. Files: the read-only folder of the task.
8. Properties (from 1,000 px of the task page's own width without the task list, a 280 px right panel; else a Properties tab):
   1. The group "Agent session" first. With no session: "No session" and "Start session…". With a session: the state (Running, or Stopped with the cause), Agent, Device, Runs in, each link field of the agent and the host plugins with its label (for example "Orca worktree", "Orca terminal", "Orca session", "Claude session", "Name"), Works in, the options, and the actions. A running session has Open terminal (or Open in Orca) and Stop. A stopped session has "Resume session" and "Start new session…".
   2. Then the group "Task": stage, project, proposal versions (latest and approved), test server, credentials, queue, parent and subtasks, dependencies, progress.
   3. Only the actions of "Agent session" change something. The other values are read-only in phase 1.
9. The message box is at the bottom of the Activity and Session tabs, outside the scroll area.
10. Phone (openspec phone-task-focus, task-review-layout, phone-desktop-parity): the same task page, header, width rules, tab colors, relative times and Activity rows as the desktop. The header has Back, the key, the project and "Show list"; then the state chips, the session option chips and the need-you navigation; then the title and the stage bar. Activity gets the height: the header scrolls away and only the tab row stays at the top, with "Open as page" (next to the Tasks list) and the actions menu at its end; the description shows about 3 lines and "Show more"; the message box is one row (a field that grows to 5 lines, and Send) and one line "To <agent> · <hint>". Next to the Tasks list no app bar spans both panes: the list pane has its own bar with the workspace switcher and Sync now. The phone has no Files tab yet (a separate change); Properties has the artifacts. The description is Markdown, with "Show raw" on the desktop. The phone task page has the same group "Agent session" and the same Activity cards, with "Start session…", "Resume session", "Start new session…" and "Stop". The Tasks list ends with the group "Archived". The header scrolls with the list and the tab row stays at the top, so a short window (landscape, the keyboard open) keeps the list. The keyboard never covers the message box; the bottom bar hides while the keyboard is open. A task uses one pane at each width: there is no Session pane.

### 8.7 Gate card
1. `raised` fill, a 1 px `you` line at 40 %, `r-md`, 16 px padding.
2. Header: the gate kind with its icon in `you`, the author and the time on the right.
3. Body: the question as the title; the details or the result text above the options (a long text shows its first 240 px and "Show more"; "Show more" shows the full text in the page, with no scroll box of its own), the decisions (a gate with "Request changes": one radio group for each decision with the recommended option picked; a pick that differs makes the main answer "Send my choices", which sends "Request changes" with the picks), the evidence (artifacts as tiles), the options. An option shows its description under its label. A question or reply gate with no details shows "Context": the agent messages since the last person event before the gate. A gate with several questions, or a multiSelect question, shows each question with its header and its options as choices, and "Send answers". The phone shows the details as Markdown too.
4. Actions: the main answer is an `accent` filled button; other answers are outline buttons; a destructive answer (Deny) uses `err` text. A question or reply gate shows one full-width button per option, stacked, with the label and the description under it: the recommended option (the first label with "(Recommended)", else the first option) is filled, the others are outlined. A question list shows each option as a full-width toggle with a check mark and an `accent` line when picked, then "Send answers".
5. Below the actions: one `meta` line that says what happens after the answer.

### 8.8 Dialogs
1. `overlay` fill, `r-lg`, a `line` border and the level 2 shadow. The backdrop is `scrim`.
2. Title (`title-sm`) and an optional `meta` line under it. A close button at the top right.
3. Fields have their label above the input (not a floating label), and helper text below. A label is fixed text: it has no device name, project name or other value, because a long value breaks the layout. An explanation of a label goes behind an info icon after the label (`InfoLabel`).
4. Footer: a `meta` status text on the left; Cancel (text button) and the primary button on the right. Below 600 px the status text takes its own row above the buttons (`DialogStatus`). ⌘↵ submits. Esc closes.

### 8.9 Command menu
1. ⌘K opens a search field with the actions and the objects: the actions "New task", "Sync now" and "Add a project" (no "New session"); the screens; the projects (their Board); the tasks of the workspace by key and title. Each word of the search must match. When the search text is a task key, that task is the first row. With no search text the menu shows 8 tasks.
2. It is a dialog at the top third of the window, 640 px wide, with 36 px rows grouped by kind and the shortcut of each action. Enter runs the highlighted row. Esc closes the menu.
3. The renderer reads ⌘K and ⌘1 to ⌘4 (Ctrl on other systems); the app menu keeps ⌘N and ⌘R. On macOS, Ctrl+K stays "delete to the end of the line" in a text field. The keys do nothing while another dialog is open.

### 8.10 Chips and badges
1. A state chip is 20 px, `r-xs`, a 12 px label, a 12 px icon, and the status tint as fill. No outline chips.
2. A count badge is `micro`, `r-full`, 16 px high.
3. A key hint is `micro` mono in a 16 px box with a `lineStrong` border.

### 8.11 Buttons
| Kind | Fill | Text | Use |
|---|---|---|---|
| Primary | `accent` | `onAccent` | One per view: New task, Create, Save |
| Gate | `accent` (= `you`) | `onAccent` | The main answer of a gate |
| Secondary | `raised` + `line` border | `text` | Other actions |
| Text | none | `text2` | Cancel, low-priority actions |
| Destructive | `raised` + `line` border | `err` | Revoke, Stop session, Remove |

All buttons have `r-sm`, a 13 px label (510), no uppercase and no elevation.

### 8.12 Inputs
1. 32 px high, `surface` fill (so it stands out on a raised card and on a dialog), `lineStrong` border, `r-sm`, 6 × 10 px padding.
2. Focus: a 2 px `focus` ring outside the border. No color change of the fill.
3. An error shows a red border and the error text under the field.
4. Images (openspec image-attachments): New task, the task message box and the Inbox "Ask the agent" box accept images. Desktop: a drop on the box (an `accent` outline during the drag), a paste, or the icon button "Attach". Phone: the icon button "Attach" opens the photo picker. Each chosen image is a chip with a thumbnail and "Remove image". At most 5 images. The errors are "At most 5 images", "Only PNG, JPEG, WebP or GIF images" and "Image too large".
5. Thumbnails of the images of a message: at most 160 × 120 px on the desktop and 96 dp on the phone, with the aspect ratio kept. A click opens the image in the app: a dialog at most 90 % of the window width and 85 % of its height (Esc or a click outside closes it); on the phone, full screen (Back closes it). An image that is not on the device yet shows "Waiting for the image" on the desktop, and "Download" on the phone.

### 8.13 Empty states and loading
1. An empty screen has one line that says what is missing, and one button for the next step ("Add a project", "New task"). Use `Empty` of `common.tsx` with its `action`. Tasks › Needs you of a workspace with no project shows "No projects yet" and "Add a project"; with a project and no task, "No tasks yet" and "New task". The Board and the List of a project with no task show "No tasks yet" and "New task". An empty Board column shows the line "No tasks" in `text3`.
2. Loading shows skeleton rows of the final size after 300 ms. Do not show a spinner for less than 300 ms.

### 8.14 Banners and notices
1. A banner is a full-width row at the top of the content, 36 px, with the status tint and one action.
2. Do not stack more than 2 banners. Put other notices in the Inbox.

### 8.15 Terminal and code
1. The terminal snapshot uses `term` and `termFg` in both schemes, `mono`, `r-md`.
2. A code block in Markdown uses `raised`, `mono` 12 px and `r-sm`.

### 8.16 Pages: devices, knowledge, files, credentials, settings
1. A page starts with the title (`h2` variant), one `meta` description line and the actions on the right (`PageHeader` in `common.tsx`). The page padding is 24 px (16 px below 600 px).
2. Forms and settings have a maximum width of 960 px. They are titled sections (`Section`: `title-sm`, an optional `meta` line) with a `line` divider between them. Do not put each section in a card.
3. A property row (`PropertyRow`) has the label in `text3` on the left (96 px to 128 px) and the value on the right; below 600 px the value goes under the label. Devices & sync, the knowledge file view and the Sync block use it.
4. Devices & sync: a grid of device cards (`raised`, at least 360 px wide). A card has the device icon with a presence dot (`ok` or `wait`), the name, the role line with the slug, Revoke (destructive), and property rows: presence, the workspace folder (this device only), sync, route, folders, agent, sessions, test slots, session hosts, "Use Orca by default" and the projects with their host.
5. Knowledge: one tree with the groups Rules, Knowledge and Learned; on a project page, a shared file has the tag "shared". From 840 px the first file opens. The file view has the path (mono), the apply chip, the rows "Last change" and "On devices", and the tabs Content and History. "Add folder" is at the top of the tree. Its dialog shows the preview of the picked folder (the files, the largest folders, the key files that stay out, the computers) before "Add". Each of the largest folders has the button "Ignore". The field "Ignored files" has the rules of `.awignore`, and the preview follows each change. A linked folder has a folder icon in the tree. Its view has the path on this computer, the state on each computer, "Edit" (one dialog with each field of "Add folder") and "Unlink", and "Delete copies" when a computer has copies of ignored files (`decisions/2026-12-31-linked-folders.md`).
6. Files: a task row is "<key> · <title>" with the stage as the meta line. A task id shows only in the tooltip of the folder line.
7. A code block of a page (a file, a diff, a suggestion) is `CodeBlock`: `raised`, `mono` 12 px, `r-sm`.
8. Settings has the sections New projects, Appearance (System, Light, Dark), Startup, Notifications, Sync across networks, Workspaces on this computer (the name and the folder of each workspace) and Setup check. New projects has one menu "Default permissions for new projects" for each workspace (with the workspace name when there are 2 or more). It saves at once and shows the `err` alert for "Skip permissions" (openspec permissions-default). Appearance sets `nativeTheme.themeSource`, so the window, the page and the menus follow it.

### 8.17 Create flows
1. From an empty app, the person makes a workspace, a project and a first task in 3 short steps: "Create the Personal workspace", "Add a project", "New task".
2. Before the first workspace, the top bar shows no action: the first-run screen has the next step.
3. A folder field has "Choose…" on its right (`FolderField` of `ProjectCreate.tsx`). It opens the native folder dialog of the main process. The path shows in `mono`.
4. "Add a project" opens from the "+" next to the workspace name in the navigation, the workspace menu, the empty Inbox, and New task with no project. The dialog lives in the dialog provider, so a narrow window does not close it. The workspace dialogs (Add a workspace, Rename, Remove from this device) live there too (npc-11). "Add a workspace" and "Join with a pairing code" have a Location field with "Choose…" (placeholder `~/AW`): the folder that holds the workspace folder. A Location of "Add a workspace" that is a workspace folder that another device synced registers that workspace. When awd uses `<name>-aw1` or registers a folder, "Add a workspace" shows the note and "Open the workspace"; the Join dialog shows the folder under the check code.
5. "Add a project" asks for the checkout folder first. The name and the slug come from the folder name, and the person can change them. A folder inside the workspace folder blocks the add. A folder with no `.git` shows a warning. The add writes the project and the checkout of this device in one step. After the add, the Board of the project opens.
6. New task with no open project shows "Add a project first" and one button. After the add, New task opens with the new project.
7. New task has 2 titled sections and no other explanation text: "Task" (the first message, the title, the project, the parent task, the test server and the credentials) and "Agent session" (8.18). An empty select shows its empty value ("None"). Credentials are chips from the credential list. The main button is always "Create task". "Create task" sends an assignee, a `session_host` and `session_options` only with "Start a session now".
8. The dialog "Start session" opens from "Start session…" and "Start new session…" on the task page, from the Activity card and from the phone task page. It has the section "Agent session" with the last choices of the project, Cancel and "Start session". "Start session" writes a person `task.assigned`. The dialog keeps the workspace of the moment it opened.
9. There is no New session dialog, no Assign card and no "Assign to another device…". "Start session…" and "Start new session…" replace them (`decisions/2026-11-29-agent-session-link.md`).

### 8.18 Agent session
1. New task, the Inbox card "Create task" and Start session have one section "Agent session" (`AgentSessionFields`). The phone has the same section.
   1. New task and the Inbox card start with the radio choice "Start a session now" or "Do not start a session". The other fields show only with "Start a session now".
   2. The fields: Agent, Device, Runs in (tmux or Orca), Work in, then "Permissions" (Project default · <mode>, Default, Accept edits, Skip permissions) for each agent, then the options of the agent plugin (Claude Code: Model and Agent teams).
   3. Agent and the agent options come only from the health of the selected device (`agents`, `describe()`). With no health of that device, they come from the first device of the project that has health. "Runs in" always shows tmux and Orca. A selected Orca that the device cannot use goes back to tmux, with the cause below the choice. The main button waits for this check.
   4. "Work in": Separate worktree, Project checkout, Other folder…. "Separate worktree" is disabled with "This checkout has no commit yet." when the health of the selected device has `has_commit: false` for the checkout; the form then selects "Project checkout". "Project checkout" has the switch "Switch to the task branch" (on by default).
   5. The section sends `session_options` of `task.created` or `task.assigned`. The agent options go in `agent_options` (Claude Code: `model`, `agent_teams`).
2. Explanation text shows only for a complex item (`CLAUDE.md`): "Skip permissions" shows an `err` alert; "Project checkout" shows a `warn` alert "This changes the branch and the files of your checkout." (with "Switch to the task branch" off: "The session works on the branch that is checked out, and changes the files of your checkout. AW makes no branch."); "Other folder…" shows a folder field with "Choose…" (the native dialog of this computer) and blocks the dialog until the folder is an absolute path.
3. Last choices. New task, the Inbox card and Start session start with the last choices that a person made in the project (`lastSessionChoices`, `contracts/fixtures/session-choices/cases.json`):
   1. Start or not, the test server and the credentials come from the newest person `task.created`.
   2. The agent, the device, the host and the session options come from the newest person `task.created` with an assignee or person `task.assigned`.
   3. A value that is not valid any more uses the default: the first device of the project, the first agent of the device, or no test server or credential.
   4. With no person event in the project: "Start a session now", the first agent of the first device of the project, "Skip permissions", Separate worktree and agent teams off.
   5. A change of the project loads the last choices of the new project.
4. Button labels are fixed: "Create task" in New task and the Inbox card, "Start session" in Start session. A label never changes to explain the action.
5. The task header shows a chip "Skips permissions" in `err` (an icon and the label, 8.5) and a chip "Agent teams" when they apply to the running session, else to the next one.
6. The group "Agent session" of Properties shows "Permissions", the agent options and "Works in <folder> · branch aw/<key>" in `mono`, with Copy, and Open when the session runs on this device (main opens the folder that awd names; the renderer sends no path).
7. Project Settings have a "Sessions" section with the default permission mode of the project. A new project gets the mode of Settings → New projects (default "Skip permissions"). With no last choice of a person, New task preselects "Skip permissions" on the desktop and the phone (openspec polish-skip-default); "Project default · <mode>" stays a choice.
8. Phone New task: the form scrolls above a pinned action bar with "Cancel" and "Create task" (a Material 3 surface with tonal elevation 3 dp, above the keyboard). The phone task list header keeps "New task" at its end, outside the scrolling project chips. The phone form has each field of the desktop New task in the same 2 sections: "Task" (first message, title, project, test server, parent task, credentials: chips of the names that the tasks of the workspace use, and a field for another name, because the phone has no `secure/` folder) and "Agent session". Device lists computers only.

### 8.19 Markdown
1. Claude output and person text are Markdown on the desktop and the phone: the gate details, the Context of a gate, each message row in Activity, the proposal versions and the first message. The Session view shows the raw text (principle 8).
2. Desktop: `MarkdownText` of `common.tsx` (`react-markdown` with `remark-gfm`). Phone: `MarkdownText.kt` (`multiplatform-markdown-renderer-m3`). Headings stay at `title-sm` size inside a card.
3. Phone: `MarkdownText.kt` parses the text before the first draw and keeps the parsed texts in a cache. The renderer parses in the background by default: a row then shows with no height and grows, and a list moves when the person scrolls up.
4. No raw HTML, no script, no remote image. A link opens in the system browser only when it starts with `https://`.

### 8.20 Phone sizes
1. The phone uses one visible control height of 36 dp, as on the desktop (`ControlHeight` of `Compact.kt`, openspec phone-desktop-parity): buttons, one-line text fields and select fields. A text field has its label above the field and its placeholder inside. Chips stay 32 dp; a state chip is 24 dp. A question option button and a tappable row are at least 48 dp (`TouchHeight`). The type scale has 14 sp body text (`CompactTypography` and `AwType` of `Theme.kt`).
2. Each control keeps a touch target of at least 48 dp (Material 3 `minimumInteractiveComponentSize`).
3. The screens use the buttons of `Compact.kt`; the detekt rule `ForbiddenImport` refuses the Material 3 buttons.
4. The phone uses the same tokens as the desktop, as a fixed Material 3 color scheme (`DarkScheme`, `LightScheme`), with no dynamic color. `AwTokens.kt` is generated from `@aw/ui/tokens` (`pnpm tokens:generate`); a test of `@aw/scripts` fails when it differs.

### 8.21 App icon
1. The AW mark: a rounded square with a square opening, split on the diagonal into a light half (`text`) and a gray half (`text3`). It is an AW drawing of the logo of the prototype. The one source is `shared/ui/icons/aw-mark.svg`.
2. `pnpm icons:generate` (`scripts/icons.ts`, with `sharp`) makes each icon from it: the macOS app icon (`desktop/resources/icon.png`, a dark tile on the macOS icon grid; electron-builder makes the `.icns`), the menu bar template image (`desktop/src/main/tray-icon.ts`) and the Android adaptive icon (foreground, monochrome and the dark background). Do not edit these files by hand: a test of `@aw/scripts` compares them with the output of the script.

## 9. Keyboard
| Key | Action |
|---|---|
| ⌘N | New task |
| ⌘R | Sync now |
| ⇧⌘R | Run now (Inbox, when a device collects) |
| ⌘K | Command menu |
| ⌘F | Search in the current list |
| ⌘1 … ⌘4 | Inbox, Tasks, Devices & sync, Settings |
| ↑ ↓ | Move the selection in a list |
| Enter | Open the selection |
| Esc | Close the dialog or the detail |
| ⌘↵ | Send the message or submit the dialog |

## 10. Accessibility
1. Text meets 4.5:1 on its surface. A test of `shared/ui` checks the token pairs of 2.2 and 2.3.
2. Each control shows the focus ring on keyboard focus (`:focus-visible`).
3. Do not show state with color alone: each chip has a label and an icon.
4. Each icon-only control has an accessible name.
5. Respect `prefers-reduced-motion` (6.4).

## 11. Copy
1. Use ASD-STE100 (`AGENTS.md`, "Writing") and the terms of `prd.md` section 6.
2. Buttons are verbs: "Approve result", "Start session", "Sync now". A button has a fixed label: it does not change to explain the action (`CLAUDE.md`).
3. An error says what happened and what to do: "awd is not reachable. AW tries again in 5 s."

## 12. Map to the code
1. `tokens.dark` and `tokens.light` in `@aw/ui/tokens` hold section 2. `createAppTheme()` maps them to the MUI palette (`primary` is `accent`; `background.default` and `background.paper` are `surface`; `text.secondary` is `text3`) and to the palette group `aw`. The CSS variable of a token is `--mui-palette-aw-<token>`; the mono stack is `--aw-font-mono`. `awVar()`, `mainVar()` and `tint()` of `@aw/ui` write these values.
2. Type roles and MUI variants: `h1` = `title-lg`, `h2` = `title` (page titles), `subtitle1` = `title-sm`, `subtitle2` and `overline` = `label`, `body1` = `body`, `body2` and `caption` = `meta`. `body-strong` is `body1` with weight 510. The `h2` variant renders an `h1` element: the page title is the first heading of its page. Labels in the sidebar are not headings.
3. `createAppTheme()` sets the typography of section 3, the shape of section 5, the motion of section 6 and the component defaults of section 8 (`MuiButton`, `MuiChip`, `MuiDialog`, `MuiTextField`, `MuiListItemButton`, `MuiTab`, `MuiTooltip`, `MuiMenu`).
4. A Typography `color` prop takes a palette path: `text.secondary`, `warning.main` or `aw.text2`. MUI 9 has no system props, so the theme variants of `createAppTheme()` map these paths (`typographyColors()` lists them). Other components take a color only in `sx`: on a `Box`, `color="text.secondary"` becomes an HTML attribute.
5. Screens do not set their own colors, sizes or radii. They use the palette, the typography variants and the theme spacing (`engineering-rules.md` 5.18).
