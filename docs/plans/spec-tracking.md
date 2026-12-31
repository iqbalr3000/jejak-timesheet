---
status: built
updated: 2026-12-16
related: [overview.md, roadmap.md, spec-foundation.md, spec-report.md, spec-claude-input.md]
---

# Spec — tracking

## Goal

Track work time per task. On the Today page the user starts and stops a timer with a task
title, an optional ticket and a note, adds or edits time after the fact, and sees progress
against the daily target. A month calendar shows tracked hours per day and opens any day.
The database rejects bad data: overlapping time and two running timers.

## Findings

From a sweep of Toggl Track, Clockify, Harvest, Timing, Kimai, solidtime and Traggo
(2026-12-16):

- Every tool models an entry as start, end, duration, description and project. Every tool
  offers a timer and manual entry or edit.
- Forgetting to start or stop the timer is the most-cited pain point (Clockify, Hubstaff).
  Kimai's 8h max-duration guard blocks stopping a forgotten timer.
- Timing warns on overlapping entries; Kimai doesn't address them.

## Decisions

| Topic | Decision | Why |
|---|---|---|
| Entry model | An entry has a start, an end, a short task title, an optional ticket and a note. "Continue" copies title and ticket into a new timer; past titles autocomplete. No task table, projects or tags. | Starting a timer stays fast and the report gets clean Task and Notes columns. Autocomplete keeps per-task totals from splitting on typos. Moving to a task table later is one migration (distinct titles become rows). |
| Ticket | Optional `ticket` field, labelled "Ticket" (not Jira-specific). Free text: trimmed, 1–50 characters, no whitespace, case kept as typed; empty means none. Autocomplete fills title and ticket together. Plain text, no link. | Works with any tracker (Jira, Linear, GitHub, ClickUp). Meetings have no ticket. Case variants (`bsk-12` vs `BSK-12`) would count as two tickets; autocomplete mostly prevents that. |
| Switching timers | Starting a timer while one runs stops the running one at the same instant and starts the new one, in one transaction. | Switching is one click, and two running timers can't exist. |
| Running timer storage | A running timer is an entry with `ended_at = null`; the UI ticks from `started_at`. A partial unique index allows one running entry per user. | It survives closed tabs, sleep and container restarts. The database enforces the rule, not only the UI. |
| Forgotten timer | No max duration and no auto-stop. When the running timer is older than 4h or started on an earlier day, the Today page shows a banner with a "Stop at…" end date and time. | Forgetting to stop is the top pain point. A duration cap makes it worse, and auto-stop produces data that looks right but isn't. |
| Overlapping entries | Rejected with `409`, naming the conflicting entry. Enforced by an exclusion constraint on `tstzrange(started_at, coalesce(ended_at, 'infinity'), '[)')` per user. Ranges are half-open, so an entry may start exactly when another ends. A running timer's range is open-ended: nothing can be added after its start until it stops. | One person can't work on two things at once, so overlap is always an input error, and it would bill the client twice. A warning is easy to miss, especially for entries written through the API. |
| Daily target | A target, not a cap. Today and calendar cells show `tracked / target`; over target shows `+Xm`. Days outside `work_days` have no target, but their hours still count. | Answers "am I done today?" and keeps real overtime on record. The client decides what is billable. |
| Day boundary | An entry belongs to the day it starts in, in the user's `timezone`. Times are stored as `timestamptz` (UTC). | One clear rule for entries that cross midnight. |
| Rounding | None. Durations are exact minutes. | No row-versus-total mismatch, and the client hasn't asked for rounding. |
| Views | A month calendar and a day page. The app opens on today's page. No week view. | Gaps show at a glance before the monthly report, and there are only two screens to build. A drag-to-resize week view clashes with the overlap rule. |

## Flow

1. Start: user types a title (autocomplete from `GET /api/titles`), optional ticket and
   note → `POST /api/timer/start` → in one transaction, stop the running entry at `now()`,
   insert the new entry with `started_at` = that same instant → `201 { stopped, started }`
   → toast "Stopped “A” at 13:40 and started “B”" (or "Started “B”"). **(new)**
2. Note while running: user types in the note box → debounced 500ms →
   `PATCH /api/entries/:id { note }`. Only text the user typed is saved: when the server's
   note changes (e.g. written by Claude) and nothing local is unsaved, the box takes the
   server's note instead of writing the old one back. Stop and Switch save an unsaved note
   first. **(new)**
3. Stop: `POST /api/timer/stop` → `ended_at = now()` → `200` entry → toast with the
   duration. **(new)**
4. Forgotten timer: the Today page sees the running entry older than 4h, or started on an
   earlier day → banner → user picks the end date and time →
   `POST /api/timer/stop { endedAt }` → `200`. "Keep running" hides the banner until the
   page reloads. **(new)**
5. Add or edit time: dialog → `POST /api/entries` or `PATCH /api/entries/:id` → `201`/`200`,
   or `409 overlap` shown at the top of the dialog with the input kept. **(new)**
6. Delete: `DELETE /api/entries/:id` → `204` → toast with Undo, which re-creates the entry
   with `POST /api/entries`. **(new)**
7. Calendar: `GET /api/days?from&to` for the month → per-day totals → click a day → day
   page for that date → `GET /api/entries?from=D&to=D`. **(new)**

## Data model

`entries`

| Column | Type | Rule |
|---|---|---|
| `id` | `uuid` pk | generated |
| `user_id` | `uuid` not null | fk `users.id` on delete cascade |
| `title` | `text` not null | trimmed, 1–200 characters |
| `ticket` | `text` null | trimmed, 1–50 characters, check `ticket ~ '^\S{1,50}$'`; empty input stored as null |
| `note` | `text` not null | default `''`, max 5000 characters |
| `started_at` | `timestamptz` not null | |
| `ended_at` | `timestamptz` null | null while running; check `ended_at > started_at` |
| `created_at`, `updated_at` | `timestamptz` not null | default `now()` |

Constraints and indexes:

- `entries_one_running`: unique index on `(user_id)` where `ended_at is null`.
- `entries_no_overlap`: `exclude using gist (user_id with =, tstzrange(started_at, coalesce(ended_at, 'infinity'), '[)') with &&)`.
  Needs `btree_gist` (enabled in foundation).
- `(user_id, started_at)` btree for range reads.

A local day is `(started_at at time zone users.timezone)::date`.

Expected volume: 5–10 entries a day, about 2,500 a year. Every query is small; no
pagination needed.

## API

All routes are scoped by `c.var.userId`. Another user's entry id returns `404`, the same
as a missing one. Time fields are ISO 8601 with offset; dates are `YYYY-MM-DD` in the
user's timezone.

Entry shape: `{ id, title, ticket: string | null, note, startedAt, endedAt: string | null }`.

- `GET /api/entries?from&to` → `200 Entry[]` whose local start day is in `[from, to]`,
  ordered by `startedAt`, running entry included. Range over 366 days → `400`.
- `POST /api/entries { title, ticket?, note?, startedAt, endedAt }` → `201 Entry`. Manual
  entries always have an end. `endedAt <= startedAt` → `400`.
- `PATCH /api/entries/:id` (any of `title`, `ticket`, `note`, `startedAt`, `endedAt`) →
  `200 Entry`. Setting `endedAt` on the running entry stops it.
- `DELETE /api/entries/:id` → `204`.
- `GET /api/timer` → `200 Entry | null` (the running entry).
- `POST /api/timer/start { title, ticket?, note? }` → `201 { stopped: Entry | null, started: Entry }`.
- `POST /api/timer/stop { endedAt? }` → `200 Entry`. `endedAt` defaults to now, must be
  after `startedAt` and not after now. No running timer → `409 no_running_timer`.
- `GET /api/titles?q` → `200 [{ title, ticket }]`: distinct pairs, most recently used
  first, prefix and substring match on `q`, max 20.
- `GET /api/days?from&to` → `200 [{ date, minutes }]` for days with entries; the running
  entry counts up to now.

Errors:

- `400 validation_failed` with the field: empty title, title over 200, ticket with whitespace or
  over 50, note over 5000, bad dates.
- `409 overlap` with `details.conflict = { id, title, startedAt, endedAt }`. Postgres
  error `23P01` from `entries_no_overlap` is mapped to this; the handler then reads the
  conflicting entry.
- `404 not_found`.

## UI

UX brief:

- Who and where: one freelancer at a laptop, opening the app several times a day, short
  interactions, plus a monthly report.
- Main job: record time per task quickly and correctly.
- Today: the timer is the main action and sits on top. Progress sits next to the date
  heading. Entries list below.
- Calendar: spot days under target before sending the report.
- Edge cases: no entries yet, a forgotten timer, overlap rejected, a long title, an entry
  without a ticket or note, days off with hours.

Today page (also used for any past day, minus the timer card):

- Header: previous and next day buttons ("Back to today" when not on today), the heading
  "Today" or the long date, and the progress block: `2h 55m / 4h`, a bar, and "1h 5m to go",
  "Target met" with a check, or "+35m over". Days outside `work_days` show the total
  and "No target (day off)"; a marked day off shows its label (`spec-days-off.md`).
- Timer card, idle: "What are you working on?" (autocomplete), "Ticket (optional)",
  "Note (you can fill it while it runs)", "Start timer". Validation errors under the field.
- Timer card, running: green-tinted card with ticket chip, title, "Started 14:10" (or
  "Started yesterday 14:10", or "Started Mon 14 Dec 14:10" when older), a large `HH:MM:SS` clock, an editable note ("What are you
  doing?"), "Stop" and "Switch task" (opens the dialog in switch mode), and the hint
  "Starting another task stops this one."
- Forgotten banner (amber; `role="alert"` only on the static sentence, so the ticking
  duration isn't re-announced): "Still running? “<title>” has been running
  since <time> (<duration>)." End date and end time inputs, defaulting to the earlier of now
  and start + daily target; "Stop at this time" and "Keep running".
- Entries: heading "4 entries" and an "Add time" button. Add time starts with the gap after the
  day's last entry, or with the last hour when today has none, or 09:00–10:00 on another day.
  Each row shows `09:15–10:40`, ticket chip, title (wraps), duration, and buttons Continue, Edit, Delete, each with an
  `aria-label` naming the entry. The note sits under the row, line breaks kept. The running
  entry row is tinted and has no actions.
- Empty: "Nothing tracked yet today. Start the timer above, or add time you already worked."
- Add/edit dialog: Task, Ticket (optional), Date, Start, End, "What did you do?",
  Cancel/Save. Save shows "Saving…". Overlap shows at the top: "This overlaps “<title>”
  (09:15–10:40). Change the start or end, or edit that entry first." An end earlier than
  the start means the next day, shown as "End (next day)", so entries crossing midnight
  can be entered and edited.

Calendar page:

- Month heading with previous and next buttons, and a "Report for this month" link.
- Three figures: tracked total, days worked, days at target (up to today).
- Grid Mon–Sun. A cell shows the day number, total, and a status with text: "+36m" with a
  check, "58m short", "In progress" (today), or "Day off" (the reason, on a
  marked day off: `spec-days-off.md`). Work days get a mini bar. Today
  has an accent border. Days off have a grey ground. Each cell is a link to that day with an
  `aria-label` like "3 December 2026: 4h 14m tracked".
- On phones, cells shrink and the status text hides; total and bar stay.

## Tests

- Unit (`packages/shared`): ticket normalisation (trim, empty to null, whitespace rejected,
  51 characters rejected, case kept); duration format (`45m`, `1h`, `1h 25m`); local-day
  bucketing for an entry crossing midnight and for a non-Jakarta timezone; forgotten-timer
  rule (3h59m today = no banner, 4h = banner, started yesterday 23:50 = banner).
- Integration (api + test DB):
  - timer start with none running → `stopped: null`; with one running → old `ended_at`
    equals new `started_at`.
  - two concurrent starts end with exactly one running entry.
  - overlapping `POST`/`PATCH` → `409` with the conflict; an entry starting exactly at
    another's end → `201`.
  - entry after a running timer's start → `409`.
  - stop with `endedAt` before start or in the future → `400`; stop with none running → `409`.
  - another user's entry id → `404` on `PATCH` and `DELETE`, and it is never listed.
  - `GET /api/days` sums per local day and includes the running entry up to now.
- Manual: Today and Calendar screens in light and dark, phone width, keyboard only.

## Acceptance

1. Start, switch and stop work from the Today page; a reload or a container restart keeps
   the running timer.
2. The database never holds two running entries or two overlapping entries, whichever
   client writes.
3. A timer left running overnight shows the banner and can be stopped at a chosen time.
4. The calendar's per-day totals match the sum of each day's entries.
5. `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` pass.

## Out of scope

Week view, categories, ticket links, rounding (all in the backlog); days off
(`spec-days-off.md`); reports and CSV (`spec-report.md`); Claude input (`spec-claude-input.md`).
