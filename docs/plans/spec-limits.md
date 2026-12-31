---
status: building
updated: 2026-12-31
related: [overview.md, roadmap.md, spec-task-manager.md, spec-projects.md, spec-tasks.md, spec-auth.md, spec-days-off.md, spec-report.md]
---

# Spec — daily limits, Time tab and hours per person

## Goal

The hours agreed with a client become a daily limit per person and client. Day, Calendar and the
timer show what is left for that client instead of one target for everything. The owner sees in
each project who worked on what and for how long, and can make a report for any person or the
whole team.

Built after milestones 7 and 8. Look and arrangement follow the chosen prototype
(https://claude.ai/artifact/3FW3F1mq4gBw53arVmQFpc).

## Findings

- With ten clients, one progress bar per client made the Day header 482 px tall and pushed the
  timer down the page. Hence one bar with a menu.
- `users.daily_target_minutes` is one number without a history, so changing it re-rates every past
  day today.
- Every read of hours is scoped to the caller (`listEntryRows`, `apps/api/src/services/entries.ts:116`).
  The owner can't read anyone else's entries yet.
- `clients` starts empty in production: milestone 7 isn't deployed there.

## Decisions

| Topic | Decision | Why |
|---|---|---|
| What a limit is | Minutes per day for one person at one client. All of the client's projects count together; nothing else does. | The hours are agreed with a client. |
| Without a limit | Projects without a client, and clients without a limit, are tracked and never limited. | Not every hour is agreed with someone. |
| Going over | Shown as "+35m over" in amber. The timer keeps running. | Jejak records work, it doesn't stop it. |
| Changed limit | Applies from the day it is changed. Earlier days keep the limit they had. | Past months keep their status. The prototype still re-rates the past. |
| Days without limits | Days off and days outside the person's work days. Hours on them still count in totals. | Same rule as today's target. |
| Who sets limits | The owner, on the Team page. Everyone sees their own in Settings. | Agreed roles. |
| Daily target | Stays as it is until the install has its first client. Then limits replace it, and the field leaves Settings. | Someone without clients still wants a target. |
| Existing target | Becomes the owner's limit for the first client, from the beginning of time. Members start without a limit. | The number isn't lost, and past days that move to that client keep their status. A member's 4 hours are only the default. |
| API tokens | Can't change limits. | Same as the rest of Team. |
| Hours of others | The owner sees everyone's, a member only their own. | `spec-auth.md`. |
| Day header | One bar: the client of the running timer, or else the one with the most time that day. A menu lists the rest. | See Findings. |
| Calendar | Keeps "25m short" next to "+10m over" when one client is chosen. | Light days stand out before a report goes out. |
| Deactivated people | Stay in reports and in the Time tab. Their limits are kept but not shown on Team. | Their hours are still part of the project. |

## Flow

```mermaid
flowchart LR
  O[Owner: Team] -->|PUT limit| A[API] --> L[(client_limits)]
  E[(entries)] --> U[clientUsage: minutes and limit per client]
  L --> U
  U --> D[Day, timer bar, My work, Calendar, Team]
  E -->|person, owner only| R[Time tab, Report, CSV]
```

1. Owner sets a limit on Team → `PUT /api/people/:id/limits/:clientId` → a row valid from today →
   toast with Undo. **(new)**
2. Someone opens Day → own entries, projects, limits, days off → usage per client → one bar and the
   menu. **(changed)**
3. Owner opens a project's Time tab → everyone's entries of that project → grouped per person and
   task. A member gets their own. **(new)**
4. Owner picks a person or "Whole team" in Report → screen, CSV and PDF for that choice. **(changed)**
5. The first client is created → the owner's daily target is copied into a limit, in the same
   transaction. **(new)**
6. A member asks for someone else's hours or limits → `403`.

## Data model

Migration `0005`, additive only.

`client_limits`:

| Column | Type | Rule |
|---|---|---|
| `user_id` | `uuid` not null | fk `users.id` on delete cascade |
| `client_id` | `uuid` not null | fk `clients.id` on delete restrict |
| `valid_from` | `date` not null | primary key `(user_id, client_id, valid_from)` |
| `daily_minutes` | `integer` null | null means the limit was removed; check `30..1440` |
| `created_at`, `updated_at` | `timestamptz` not null | default `now()` |

- The limit on a date is the row with the latest `valid_from` on or before it.
- "Today" is the person's own date, in their timezone. A second change on the same day replaces
  the first. A change also replaces rows dated later, left from a timezone further east.
- The copied target uses `valid_from = 1970-01-01`.
- The migration does the same copy when exactly one client already exists. With several, it can't
  know which one is meant and copies nothing.
- `users.daily_target_minutes` and `users.client` stay in the database.
- Volume: a few rows per person and client. No index beyond the primary key.

A project moved to another client takes its past hours along, as in reports today, so past days can
change for both clients.

## API

Errors as in `docs/API.md`. `:id` is a person.

- `GET /api/limits` → `[{ userId, clientId, validFrom, dailyMinutes }]` with the whole history.
  A member gets their own rows, the owner everyone's.
- `PUT /api/people/:id/limits/:clientId { dailyMinutes }` → `200` with that row. Owner only, browser
  session only, like the rest of Team. Unknown person or client → `404`; outside 30–1440 or an
  unknown field → `400`.
- `DELETE /api/people/:id/limits/:clientId` → `204`. Owner only, browser session only. No limit
  today → `404`.
- `GET /api/entries`, `GET /api/days-off` and `GET /api/reports/entries.csv` accept `person`: an id
  or `all`. Left out → the caller. A member with anyone but themselves → `403`. Unknown person →
  `404`. `days-off` doesn't take `all`.
- An entry belongs to the day it starts in the timezone of the person who tracked it, also when
  someone else reads it.
- "Today", "This week" and "This month" follow the same person's date on Team, and in the Time tab
  and Report when one person is chosen. For everyone at once they follow the owner's date.
- `Entry` gains `userId`. `GET /api/people` gives the owner each person's `timezone` too, so the
  screens show those hours on the right day.
- `GET /api/days` adds `clients: [{ clientId, minutes }]` to each day; `clientId` is null for hours
  without a client. `date` and `minutes` stay as they are.
- CSV with `person=all` gets a last column `Person`. Without it the file is the same as today.
- Every write to entries, the timer and days off stays limited to the caller's own rows.

## UI

- **Team:** under each active person their clients with a bar, "3h 15m today, 45m to go", the hours
  a day as a number field (0.5–24, steps of 0.5) and Remove. "Add client limit" lists the clients
  without one and starts at 4 hours. With more than four limits, the three with the most time today
  show, then "Show 7 more clients". Each person's hours this week stand beside the name. Every
  change has Undo.
- **Settings:** "Your daily limits", read-only: "Change them in Team" for the owner, "The owner sets
  these." for a member. Without any client, the daily target field stays instead.
- **Day:** the client name above the bar opens a menu with every client that has time that day or a
  limit: time, limit and what is left, first those worked on that day, then "No time yet".
  "2 other clients over" stands beside it when that applies. A picked client counts until another day is opened or a timer is started.
  Texts: "45m to go", "Limit reached", "+35m over", "No daily limit", "No limit (day off)".
- **Timer card and timer bar:** "45m to go for Acme Studio". Nothing for a client without a limit.
- **My work:** "1 client over the limit" beside today's hours when it applies.
- **Forgotten timer:** the suggested end uses the limit of that entry's client, or the daily target.
- **Calendar:** a client filter, All clients by default.
  - All clients: the total, "3 clients" (or the name when there is one), "2 over limit". Third
    number on top: "days over a limit".
  - One client: hours, "25m short", "+10m over" or "Reached", and the bar. Third number: "days
    limit reached", or "–" without a limit.
  - "Report for this month" takes the client along.
- **Project, Time tab** (`/projects/SHOP?view=time`): Today, This week, This month (default) or
  Custom, and Everyone or one person for the owner. Total on top. Per person: days and hours, then
  their tasks by time, with number, status, parent, "last on 29 Dec" and hours. A row folds out into
  sessions: date, times, links from the note and length. Entries without a task are grouped by
  title and marked "without a task". The running timer counts. A member reads "You see your own
  hours. The owner sees everyone's."
- **Report:** a Person choice for the owner: each person, and "Whole team". The name in the header
  is that person's, or "Whole team", which adds a Person column and leaves days off out, since they
  differ per person. The choice is part of the address.
- **New project:** when it brings a new client, the toast offers "Set limits for Acme Studio".
- Phones, themes and accessibility follow `spec-look.md`. Over and reached are always words, never
  only color. On a phone the calendar has room for "Over" and "Met".

## Code locations

- `packages/shared/src/limits.ts` (new): schemas, `limitOn(limits, clientId, date)` and
  `clientUsage(...)` as pure functions, used by every page.
- `packages/shared/src/entries.ts:111`: `entriesQuerySchema` gains `person`.
  `packages/shared/src/report.ts`: optional person per row and the CSV column.
- `apps/api/src/services/limits.ts`, `routes/limits.ts` (new); the two writes go into
  `routes/team.ts`, which already has `browserSessionOnly` and `ownerOnly`.
- `apps/api/src/services/entries.ts:116` `listEntryRows` takes the people to read. The access check
  sits in one function that turns `person` and the role into that list.
- `apps/api/src/routes/insights.ts` (days, CSV), `routes/days-off.ts`.
- `apps/api/src/services/projects.ts:68` `findOrCreateClient`: the copy of the target.
- Web: `components/progress.tsx`, `timer-bar.tsx:152`, `timer-card.tsx`, `forgotten-banner.tsx:28`,
  `routes/_app/{day,index,calendar,report,team,settings,projects.$key}.tsx`.
- `docs/API.md`; the `log-time` skill needs no change.

## Tests

| Test | Proves | Level |
|---|---|---|
| Limit on a date | the day before, on and after a change; a removed limit; a client without one | unit |
| Usage per client | projects of one client add up; no client and no limit are never over; day off and free weekday have no limit | unit |
| Bar on Day | running timer's client first, then the most time; other clients over are counted | unit |
| Set, change twice in a day, remove | one row per day; earlier days unchanged; "today" follows the person's timezone | integration |
| Limits by a member | `403` on writes; reading returns only their own | integration |
| `person` on entries, days off and CSV | owner gets that person's or everyone's rows; member `403`, also for `all`; own id allowed | integration |
| Two timezones | an entry near midnight falls on the tracker's day, not the reader's | integration |
| First client | target copied once to the owner, also with two requests at once; a second client copies nothing | integration |
| Migration `0005` | one client: copied; none or several: nothing copied; entries identical | integration |
| Days per client | client minutes add up to `minutes`; hours without a client are included | integration |
| CSV | unchanged without `person`; `Person` column for the whole team; total equals the screen | unit and integration |
| Time tab grouping | by task, by title without a task, running timer included, order by time | unit |
| No client yet | Day, Calendar and Settings behave as before | integration and walkthrough |

Walkthrough in Chromium: both themes, 1280 and 360 px, ten clients. The user tests the UI manually.

## Acceptance

1. With a 4-hour limit and 3h 15m tracked, Day, the timer bar and Team all say 45m to go.
2. After a limit changes from 4 to 6 hours, last month's calendar looks exactly as before.
3. The Time tab's total equals the report for that project, period and people, apart from a running
   timer.
4. A member can't get another person's hours or limits through any endpoint.
5. Without a client, nothing changes for the user.
6. Rehearsed on a copy of the production backup: entries identical before and after.
7. `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` pass.

## Out of scope

- Blocking the timer at the limit, notifications, weekly or monthly limits: not asked for.
- Several people in one report other than the whole team: pick them one by one.
- Rates and invoices: not part of Jejak.
- Comments and Inbox (milestone 9), Claude managing tasks (milestone 10).

## Known consequences

If existing hours are left out of the first project, they have no client, so their past days show
hours without a status.
