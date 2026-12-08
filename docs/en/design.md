# Design — xangi-tasks

## Recommended UI typography and density

At desktop widths of 901px and above, the detail title label uses 12px, while the title, target date and deadline inputs use 14px to match the editing text. Preserve control height, date input behavior and the existing mobile/tablet typography.

The description and notes editors use 14px on desktop and 16px on mobile. Keep ordinary mobile inputs at 16px and touch targets around 44px.

Use the host file browser as the default density reference, so lists and controls stay consistent across screens. Follow the host extension guide for names and icons without renaming existing IDs. These are recommended defaults for new and maintained UI; user preferences and task-specific presentation take priority. No exception approval or mandatory SDK is required.

- List text, buttons, navigation and ordinary labels: 13px (`--xangi-font-ui`).
- Supporting descriptions and dates: 12px (`--xangi-font-caption`); short counts and badges: 11px (`--xangi-font-micro`). Keep primary information readable.
- Screen title: 18px (`--xangi-font-heading`); section heading: 16px (`--xangi-font-section`). Keep large promotional headings out of work areas.
- Reading content, including articles, mail, Markdown and conversations: 16px with 1.6–1.75 line height (`--xangi-font-reading`). Content headings can use 24/18/16px.
- Code and file editors: 13px monospace (`--xangi-font-code`); prominent chart values: 24px (`--xangi-font-metric`).

Use the device’s system font for the management UI and let the browser choose fallback fonts. Reading content and multiline editors retain their font stack. Preserve browser text enlargement. Each extension owns the same named CSS variables and works standalone; the parent iframe must not force fonts onto every descendant. Preserve imported report HTML and external preview typography.

Keep existing layout, functions and reading order. Use 4px spacing increments, quiet neutral surfaces, blue actions, thin borders and 6–8px radii where appropriate. Mobile inputs stay at 16px and touch targets around 44px independently of text size. Screen titles normally stay 18px on desktop and mobile; do not shrink long-form text solely for narrow screens.

Check computed styles, long labels, scrolling, focus, input and back navigation at desktop/mobile widths in light/dark themes, both embedded and standalone. Report device conditions that remain unverified.

## Ownership and flow

xangi-tasks owns tasks, collections and settings. xangi runs the requested work. An AI response finishing does not close a task: it remains Open until the user closes it.

The browser and bundled skill call xangi-tasks. Delegation creates or reuses an xangi session, then sends via `/api/chat` or the platform continuation endpoint. The extension ID/capability pair is `xangi-tasks` / `xangi-tasks.manage`; mail reads use `xangi-mail` / `xangi-mail.read`.

xangi starts the application as a managed extension on an automatically allocated loopback port. The process owns API handling, JSON storage and polling. Users access it through the xangi port.

## Description and notes editing

Descriptions and notes use independent Tiptap instances. Saving serializes Markdown strings into the existing `description` and `notes` fields without changing the API or storage format. Loading does not save, and failed saves, polling, and IME composition must not replace drafts. Documents containing HTML tags or comments use a source textarea to preserve that content.

`scripts/build-editor.js` generates a locally served bundle and dependency license texts from the lockfile. Both fields share the bundle. Standalone pages load it as a module, while the extension HTML renderer embeds it in the existing page.

## Lifecycle and execution

API, storage and UI use the same lifecycle:

- `status: inbox`: an unaccepted proposal; never executes.
- `status: open`: accepted, unfinished work. Manual creation starts here.
- `status: closed`: completed or dismissed work.

`executionStatus` is separate. Inbox and Closed require `idle`. Open supports `idle` (not started), `working` (manually started), `delegating`, `running`, `review` (awaiting human review or uncertain delivery), `completing` (waiting for required conversation closure), and `failed`.

`closedReason` is `completed` or `dismissed` for Closed and null otherwise. Dismissed items appear in Closed and All. Deletion uses `deletedAt` and hides the task without changing its conversation. All is a view, never a stored status.

```text
Inbox --open--> Open --close--> Closed (completed)
Inbox --close---------------> Closed (completed)
Inbox --dismiss-------------> Closed (dismissed)
Closed --open--> Open

Within Open:
idle --execution/start--> working
idle / working / review / failed --delegate--> delegating → running → review / failed
working / review / failed --execution/reset--> idle
```

The browser and server share definitions and validation in `public/task-state.js`. The `taskPhase` helper is a transition/presentation key, not a persisted status. Invalid combinations and old-format data fail startup/import rather than silently losing records.

## API

- `GET /api/health`: service and xangi connection health.
- `GET /api/tasks`: all nondeleted tasks, including status, executionStatus and closedReason.
- `POST /api/tasks`: create Open / idle.
- `GET /api/inbox`: list Inbox items.
- `POST /api/inbox`: create an evidence-backed Inbox item.
- `GET /api/inbox/capabilities`: sourceKeys:true and statusModel:2.
- `GET /api/tasks/:id?history=0`: retrieve a task without requesting chat history.
- `PUT /api/tasks/:id`: edit title, description, notes, goal, external deadline, management date, repeat and category. Lifecycle changes use dedicated operations.
- `POST /api/tasks/:id/open`: accept Inbox or reopen Closed as Open / idle.
- `POST /api/tasks/:id/dismiss`: dismiss Inbox as Closed / idle with dismissed reason.
- `POST /api/tasks/:id/close`: complete as Closed / idle with completed reason, including directly from Inbox.
- `POST /api/tasks/:id/execution/start`: manually start Open as working.
- `POST /api/tasks/:id/execution/reset`: reset Open execution to idle; does not reopen Closed.
- `POST /api/tasks/:id/delegate`: dispatch to an agent or Project.
- `POST /api/tasks/:id/sync`: refresh execution state.
- `DELETE /api/tasks/:id`: soft delete. The extension bridge also accepts POST to `/delete`.

## Conversations and concurrency

A Project controls its agent and destination; otherwise the selected agent is used. Open conversations are reused; closed conversations are replaced. Destination changes require closing the existing conversation.

Native Project/agent dispatch persists the conversation ID before returning HTTP 202; the UI opens that conversation in a new tab (or window, depending on browser settings), keeping the task page open. A blank tab is reserved during submission and navigated after acceptance. Failed requests or responses without a conversation URL close the reserved tab. If the popup is blocked or the tab is closed, delegation continues and the UI directs the user to the conversation link in task details. Acceptance does not guarantee delivery or completion. Completing these tasks does not close their xangi conversation.

A per-task lock covers sending, preventing premature polling and duplicate delegation. Late responses/errors cannot reopen Closed tasks. Restart resumes polling without resending the request. For recorded conversation modes requiring closure confirmation, completing and completionOriginPhase are persisted; a busy conversation returns 202 with completionPending:true. Polling retries closure before marking the task Closed. Pending completion blocks deletion, redelegation and manual execution changes.

## Persistence, recurrence and transfer

Writes are queued and persisted by atomic rename, with memory rollback on failure. Collections and settings use `.collections.json` and `.settings.json` sidecars. Multiple writers to the same data are unsupported.

Recurrence uses repeat={unit,interval,daysOfWeek}, JST dates, Monday-based weeks and month-end/leap-year clamping. Completion and creation of the next Open / idle task share one write. nextTaskId prevents duplicate successors after repeated completion, reopening, or deletion of the next occurrence.

Export uses format xangi-tasks-backup, version 2. It includes Inbox, dismissed and completed tasks, excluding deleted records and credentials. Import requires a preview token bound to both the file and current data; concurrent edits and active tasks prevent replacement. Imported active tasks become Open / review without resending work.

A pre-import backup is saved, and `.import.json` commits the three-file replacement. Startup finishes an interrupted import.

## UI and integrations

Inbox is a separate sidebar destination; category tabs are Open / Closed / All. Details show lifecycle and progress in a small read-only label, with no status or progress selector. Completion and reopening are available through list checks; Inbox acceptance uses the detail action. Category selection, folder expansion, view and sort order persist in the same browser. Missing categories fall back to all categories. Desktop uses sidebar/list/details; mobile opens panels as needed. Direct edits and drag operations use the same APIs and reload persisted state on failure. Themes are light/dark/system.

The bundled skill reviews important xangi-mail messages, owner conversations and selected Google calendars, then creates Inbox items. sourceKey prevents duplicates after acceptance, dismissal and deletion. Failed reads and deferred decisions remain reviewable. Collection never accepts or executes a task.

Notion uses PUT /api/settings/notion for the parent, POST/PUT /api/tasks/:id/notion for a page, and POST /api/tasks/:id/notion/files for attachments. Credentials remain server-side; uncertain writes are not automatically retried. Full backups use Export / Import.

The selected tab name appears only in the tabs; the list heading shows the category. List titles use 14px text with touch targets at least 44px high. Detail inputs use 16px text and a shared 44px height. Progress appears automatically beside the status in 11px text, without a progress selector or manual start/reset buttons. The category heading uses 12px text; tabs and refresh share one row. Settings and theme controls share 16px text.

The detail form includes dates, deadline verification and evidence, and category.

Inbox is an independent sidebar destination above categories. It ignores category filters; category Open/Closed/All views exclude Inbox items. Candidate categoryId is provisional: editing it does not accept the item, and acceptance preserves it.

## Notion linking CLI

`skills/xs-xangi-tasks/scripts/tasks.py` uses authenticated xangi `extension_request` calls. `notion link` performs GET, PUT `/api/tasks/:id/notion` with `page`, then GET to verify saved values; `notion show` only performs GET. Task IDs are encoded as a single path segment. Mutations are never automatically retried. Task notes and Notion page content are unchanged, and output distinguishes saved API values from UI verification.

## Date contract

`targetDate` is a personal goal. `deadlineStatus` is unknown / none / confirmed; only confirmed has a YYYY-MM-DD calendar date in `deadlineAt`. `deadlineEvidence` stores its source. Storage and Import share validation. `GET /api/tasks` includes `datePolicy` and per-ID `dateSummaries` (today’s goal, missed goal, deadlines within seven days, overdue deadlines). Both deadlines and goals use Japan calendar days. UI, API, storage and Export/Import share date-only values; timestamps are rejected without conversion. UI and delegation share `public/task-dates.js`, also embedded in extension HTML.

`PUT /api/tasks/:id` edits conversation evidence through `sourceText` (4000 characters), `sourceUrl` (http/https, 2000 characters), and `sourceSpeaker` (120 characters). Omitted fields are retained; empty strings clear them. Values use the existing `source.text/url/speaker` structure; `source.key` cannot be edited. `deadlineEvidence` remains independently editable.

## Managed storage scope

Default data is workspace- and instance-scoped outside source. The destination is explicit or instance-scoped by default. See [storage and updates](usage.md#persistent-storage-and-updates).
