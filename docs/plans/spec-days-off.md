---
status: building
updated: 2026-12-29
related: [overview.md, roadmap.md, spec-tracking.md, spec-report.md]
---

# Spec — days off

## Goal

Mark a single date as a day off, so a work day without hours (a public holiday, leave)
has no target, doesn't show as short on the calendar, and is explained in the report the
client gets. The report also drops its "Hours per ticket" table. Production is then
updated without losing data.

## Findings

- Only the weekly `work_days` setting exists. Friday 25 December 2026 has no entries and
  shows "4h short".
- `DayProgress` (`apps/web/src/components/progress.tsx`) and `DayCell`
  (`apps/web/src/routes/calendar.tsx`) already render a day without a target.
- `buildReport` (`packages/shared/src/report.ts`) only knows days with finished entries;
  the CSV uses the same function.
- Production is the compose project `jejak` (`jejak-app-1`, `jejak-postgres-1`, volume
  `jejak_pgdata`). Its containers were created from a folder that no longer exists
  (`Personal/jejak`); the project name in `docker-compose.yml` is the same, so commands
  from this folder address the same stack and volume.
- The local `postgres:18` tag points to a different image than the running database
  container, so a plain `docker compose up -d --build` can recreate it.
- On 2026-12-29 production held 55 entries over 7 days and 1 applied migration, and there
  was no `backups/` folder in this repo.

## Decisions

| Topic | Decision | Why |
|---|---|---|
| Granularity | A whole day only. | The user doesn't need half days; they would require a target per date. |
| Marking | On the day page: "Mark as day off" next to "Add time" opens a dialog with an optional reason; on a marked date the button is "Remove day off". The label shows in the header, in place of the target. Past and future dates. | The day page is where a date is already open; a button on its own row looked stranded. |
| Weekly days off | The button isn't shown on days outside `work_days`, unless the date is already marked. | Those days have no target anyway. |
| Reason | The field says that the reason appears in the report. Without a reason, "Day off" is shown. | The client reads it; "Sick" would be visible. |
| Hours on a day off | Still tracked and counted in totals; the day has no target. In the report the entries and subtotal stay, with the day-off label on the day row. | Same rule as days outside `work_days`. |
| Calendar | The cell shows the reason, or "Day off". | Explains the gap at a glance. |
| Report and PDF | A day off is its own row without hours: "Fri 25 Dec · Day off: Christmas". "Total · N days" counts only days with hours. | The client sees why the day is empty; the day count stays honest. |
| Hours per ticket | Removed from the report and PDF. The Ticket column in "Entries by day" and in the CSV stays. | Most entries have no ticket, so the table says little. |
| CSV | Unchanged: worked entries only. | Sums in a spreadsheet stay correct. |
| Days off fail to load | The report shows an error and "Download PDF" is disabled. | An incomplete report must not reach the client. |
| Range with only days off | Stays "No time tracked"; nothing to download. | There are no hours to report. |
| Several dates | One at a time in the UI; `docs/API.md` and the `log-time` skill cover days off, so Claude can mark several. | A few days a year don't justify a range picker. |
| Rollout | Two stages: the feature first, checked and committed by the user; then production. | The user sees the UI before production changes. |

## Flow

```mermaid
flowchart LR
  U[Day page] -->|PUT /api/days-off/:date| A[API] --> D[(days_off)]
  C[Calendar] -->|GET /api/days-off| A
  R[Report] -->|GET /api/days-off + /api/entries| A
```

1. "Mark as day off" → optional reason → `PUT /api/days-off/:date` → toast. **(new)**
2. "Remove day off" → `DELETE /api/days-off/:date` → toast with Undo. **(new)**
3. Calendar and report read `GET /api/days-off?from&to` for their range. **(new)**

## Data model

`days_off`, new table; no existing table changes.

| Column | Type | Rule |
|---|---|---|
| `user_id` | `uuid` not null | fk `users.id` on delete cascade |
| `date` | `date` not null | primary key `(user_id, date)`, also serves range reads |
| `reason` | `text` not null | default `''`, max 100 characters |
| `created_at`, `updated_at` | `timestamptz` not null | default `now()` |

Expected volume: a few dozen rows a year.

## API

Scoped by `c.var.userId`. Shape: `{ date, reason }`.

- `GET /api/days-off?from&to` → `200 DayOff[]` ordered by date. Bad range → `400`.
- `PUT /api/days-off/:date { reason? }` → `200 DayOff`. Marking a marked date replaces
  its reason. Bad date, unknown field or a reason over 100 characters → `400`.
- `DELETE /api/days-off/:date` → `204`; not marked → `404`.

## Tests

| Test | Proves | Level |
|---|---|---|
| `buildReport` with days off | day off without hours gets a row in date order; one with hours keeps rows and subtotal; `workedDays` ignores empty days off | unit |
| CSV with days off | no extra line | unit |
| `PUT`/`GET`/`DELETE /api/days-off` | saved, replaced, range bounds, removed, bad input, other user's rows hidden and untouched | integration (test DB) |

Manual by the user: day page, calendar, report, PDF.

## Production rollout (stage 2)

1. Record the entry count and minutes per day.
2. `pnpm backup`; restore the dump into a temporary database and compare with step 1.
3. Run the new migration on that copy and compare again.
4. Tag the current image (`jejak:local`) so it can be started again.
5. Build, then replace only the app: `docker compose up -d --no-deps app`. Never
   `down -v`, and never a plain `up` that may recreate Postgres.
6. Compare production with step 1.

Rollback: start the old image. The extra table doesn't affect it, so no restore is needed
and entries added since stay.

## Acceptance

1. Marking 25 December removes its "short" status and shows the reason on the calendar
   and in the report.
2. Report total and CSV for a range are the same before and after marking a day off.
3. After the rollout, entry count and minutes per day match the recorded values.
4. `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` pass.

## Out of scope

- Half days: not needed.
- Automatic public holidays: needs an outside data source (backlog).
- Marking a date range in the UI: Claude covers it through the API.
