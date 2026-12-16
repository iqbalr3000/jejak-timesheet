---
status: built
updated: 2026-12-16
related: [overview.md, roadmap.md, spec-foundation.md, spec-tracking.md]
---

# Spec — report

## Goal

Produce the timesheet the user sends to the client. The user picks a date range, sees the
report on screen, downloads it as CSV, and saves it as PDF through the browser's print
dialog.

## Findings

- CSV export is universal across Toggl, Clockify, Harvest and Timing; PDF and XLSX vary,
  and Toggl and Clockify put CSV/XLSX on paid plans.
- A client timesheet has daily rows with a date, task, notes and hours, and totals for the
  period. It supports an invoice and doesn't replace it (Everhour, Harvest templates).
- Rounding per row versus on the total gives different totals (RescueTime).

## Decisions

| Topic | Decision | Why |
|---|---|---|
| Range | Presets This week, This month, Last month, plus Custom from–to. Default This month. Weeks start on Monday. | Covers the monthly report and quick checks. |
| CSV | One row per finished entry: `Date, Start, End, Ticket, Task, Notes, Duration, Minutes`. `Duration` is `h:mm`; `Minutes` is an integer for exact sums in a spreadsheet. Served by the API, so the UI and Claude get the same file. No XLSX. | Excel and Sheets open CSV directly. |
| PDF | The report page has a print stylesheet; "Download PDF" calls `window.print()` and the user picks Save as PDF. | No dependency and no bigger image; what's on screen is what prints. Server-side Chromium only pays off for automated PDFs (backlog). |
| Report content | Header with the user's name, client and period; total; hours per ticket (entries without a ticket under "Other", listed last); entries grouped by day with a subtotal per day; grand total with the number of days. | What a client checks: the total, where the hours went, and day-level detail. |
| Running timer | Left out of the report and the CSV until it stops. | A report must not change while it is being read. |
| Rounding | None; exact minutes. | Matches tracking; export-time rounding is in the backlog. |

## Flow

1. User opens Report → picks a range → `GET /api/entries?from&to` and `GET /api/me` →
   `buildReport(entries, timezone)` from `packages/shared` groups and sums → page renders.
   **(new)**
2. "Download CSV" → browser navigates to `GET /api/reports/entries.csv?from&to` → file
   download. **(new)**
3. "Download PDF" → `window.print()` → print stylesheet hides the app shell and controls →
   user saves as PDF. "Print preview" toggles the paper look on screen: white paper with the light
   tokens in both themes. **(new)**

## API

- `GET /api/reports/entries.csv?from&to` → `200 text/csv; charset=utf-8` with
  `Content-Disposition: attachment; filename="jejak-<from>-to-<to>.csv"`.
  - Rows: finished entries whose local start day is in range, ordered by start.
  - Dates and times in the user's timezone (`YYYY-MM-DD`, `HH:mm`).
  - Fields with a comma, quote or line break are quoted, quotes doubled (RFC 4180).
    Fields starting with `=`, `+`, `-` or `@` get a leading `'` so spreadsheets don't run
    them as formulas.
  - Empty ticket is an empty field.
  - Range over 366 days or `from > to` → `400`.
- No new endpoint for the on-screen report: it reuses `GET /api/entries`.

## UI

- Heading "Report", the range presets as a segmented control with `aria-pressed`, and From/To
  date inputs when Custom is picked.
- Buttons: "Download CSV", "Download PDF" (primary), "Print preview" / "Back to screen view".
  Both downloads are disabled when the range has no entries.
- Report body:
  - Header: "Timesheet", "<name> · for <client>" on the left; the period and the total on
    the right.
  - "Hours per ticket": Ticket | Hours, sorted by hours descending, "Other" last.
  - "Entries by day": Time | Ticket | Task | Notes | Duration. A grey row per day with the
    day's subtotal, then its entries. The last row is the total with the number of days.
    The table scrolls sideways on phones; ticket and time don't wrap.
- Empty: "No time tracked in this range. Pick another range, or track time on the Today page."
- Print stylesheet: hides the top bar, controls and toasts; white paper, black text in
  both themes; A4 width.

## Tests

- Unit (`packages/shared`):
  - `buildReport`: groups by local day across midnight, subtotals per day, per-ticket
    totals with "Other" last, grand total equal to the sum of rows, running entry
    excluded.
  - CSV formatter: quoting of comma, quote and newline; formula guard on `=SUM(1)`;
    `Minutes` integer; `Duration` `h:mm` (`0:45`, `1:05`, `10:00`).
- Integration (api + test DB): CSV endpoint returns the header row, the right rows for the
  range in the user's timezone, the attachment filename, and `400` for a bad range.
- Manual: report screen, print preview, Save as PDF in Chrome and Safari, CSV opened in
  Excel or Google Sheets.

## Acceptance

1. The report total equals the sum of the CSV `Minutes` column for the same range.
2. Save as PDF from the report page gives a clean A4 document with no app chrome, in light
   and dark themes.
3. The CSV opens in Excel and Google Sheets with correct columns, including notes with
   commas and line breaks.
4. `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` pass.

## Out of scope

Export rounding, server-side PDF, scheduled reports, invoices and rates.
