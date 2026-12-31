---
status: draft
updated: 2026-12-31
related: [overview.md, roadmap.md, spec-auth.md, spec-tasks.md, spec-tracking.md, spec-report.md, spec-task-manager.md]
---

# Spec — projects and report

> Being rewritten. `spec-task-manager.md` has the newer decisions (limits per person and client,
> time per person) and wins where they differ. Don't build from this file yet.

## Goal

Hours can belong to a project, and each project has its own client. The user sends a client a
report with only that project's hours. Personal projects don't inflate the daily target.

Built after `spec-auth.md`. `spec-tasks.md` adds tasks to these projects.

## Decisions

| Topic | Decision | Why |
|---|---|---|
| Project on an entry | Optional, also without a task. The timer form starts with the last project used. | Client meetings have no task but belong in that client's report. |
| Client | The client name moves from Settings to the project. | Projects can belong to different clients. |
| Report filter | One project, all projects, or hours without a project. | Without a filter, one client would receive another client's hours. "Without a project" catches forgotten ones before sending. |
| Report access | A member reports on their own hours. The owner can report on one person or the whole team. | Follows the hours rule in `spec-auth.md`. |
| Daily target | Each project has a "Counts toward the daily target" switch, on by default. Hours without a project count. | The target is a promise to a client; personal project hours would make it look met. |
| Existing entries | When the first project is created, Jejak offers once to put all existing entries in it. Only the project is added. | They are all for one client and would otherwise be missing from its report. |
| Removing | Projects are archived, not deleted. An archived project leaves the pickers and stays in reports. | A wrong click must not lose history. |
| Access | Only the owner creates, edits and archives projects. Everyone sees them. | Agreed roles. |

## Flow

```mermaid
flowchart LR
  F[Timer or Add time] -->|projectId| E[(entries)]
  E --> R[Report] -->|filter by project| C[Client]
  E --> T[Daily target] -->|only counting projects| P[Today and Calendar]
```

1. Owner creates a project → for the first one, answers whether existing entries go into it →
   project saved and entries updated in one transaction. **(new)**
2. User starts a timer or adds time → picks a project or none → saved with the entry.
   **(changed)**
3. "Continue" copies the project along with the title and ticket. **(changed)**
4. User opens Report → picks a project → the header shows that project's client → downloads CSV
   or PDF with the same filter. **(changed)**

## Data model

Migration `0003`, additive only.

`projects`:

| Column | Type | Rule |
|---|---|---|
| `id` | `uuid` pk | generated |
| `key` | `text` not null | unique, `^[A-Z][A-Z0-9]{1,4}$`; used for task numbers such as `JJK-12` |
| `name` | `text` not null | 1–100 characters |
| `client` | `text` not null | default `''`, max 100 |
| `counts_toward_target` | `boolean` not null | default `true` |
| `archived_at` | `timestamptz` null | |
| `created_at`, `updated_at` | `timestamptz` not null | default `now()` |

`entries.project_id`: `uuid` null, fk `projects.id` on delete restrict, index
`(project_id, started_at)`.

`users.client` stays in the database. It pre-fills the first project's client and is still
shown on reports while no project exists; after that it is hidden from Settings.

Volume: tens of projects, about 2,500 entries per person per year. No pagination needed.

## API

- `GET /api/projects` → every project, archived ones included, for any signed-in user. Shape:
  `{ id, key, name, client, countsTowardTarget, archivedAt }`.
- `POST /api/projects { key, name, client?, countsTowardTarget?, includeExistingEntries? }` →
  `201`, owner only. `includeExistingEntries` is accepted only for the first project and sets the
  project on the owner's entries that have none. Key taken → `409 conflict`.
- `PATCH /api/projects/:id`, any of those fields plus `archived: boolean` → `200`, owner only.
- `Entry` gains `projectId: string | null`. `POST /api/entries`, `PATCH /api/entries/:id` and
  `POST /api/timer/start` accept it. Left out → no project, or unchanged on `PATCH`, so existing
  scripts keep working. Unknown or archived project → `400 validation_failed`; an entry already
  in an archived project can still be edited.
- `GET /api/entries` and `GET /api/reports/entries.csv` accept `project=<id>|none` and
  `person=<id>|all`. A member who asks for someone else's hours gets `403 forbidden`. With
  `person`, each entry carries `userId`, and its day follows that person's timezone.
- `GET /api/days` returns `{ date, minutes, targetMinutes }`; `targetMinutes` leaves out
  projects that don't count.

## UI

- **Projects** page in the top bar: name, key, client, target switch, archived ones in a separate
  list. Members see it read-only.
- **First project form:** "You have 65 entries without a project. Put them in this one?" with Yes
  and No, neither selected. It appears once.
- **Timer card, switch dialog, Add time, Edit:** a Project picker with "No project".
- **Entry list:** the project name next to the ticket.
- **Today and Calendar:** status against the target uses counting hours. When other hours exist,
  they are shown apart: "2h / 4h" and "+1h 30m on other projects". Totals still include
  everything.
- **Report:** a Project filter, and a Person filter for the owner. With one project the header
  shows "<name> · for <client>". With "All projects" it names no client.
- No projects yet: the pickers and filters stay hidden, so a new install looks as it does today.

## Code locations

- `apps/api/src/services/entries.ts`: `toEntry` (25), `listEntryRows` (40), `createEntry` (119),
  `patchEntry` (165), `startTimer` (220).
- `apps/api/src/routes/insights.ts`: `/days` (16), CSV (24).
- `packages/shared/src/entries.ts` (schemas), `packages/shared/src/report.ts:49` and `:84`,
  `minutesByDay` in `packages/shared/src/time.ts:94`.
- Web: `components/timer-card.tsx:24`, `components/entry-dialog.tsx:65`,
  `components/entry-list.tsx:17`, `components/progress.tsx`, `routes/calendar.tsx`,
  `routes/report.tsx`, `routes/settings.tsx`, `lib/queries.ts:18`.
- `docs/API.md` and the `log-time` skill: optional project, by name or key.

## Tests

| Test | Proves | Level |
|---|---|---|
| Target minutes per day | non-counting projects excluded, no project included | unit |
| First project with existing entries | only `project_id` changes; title, ticket, note and times identical | integration |
| Second project with `includeExistingEntries` | `400`, no entry touched | integration |
| Report filters | one project, none and all return exactly their entries; CSV equals the screen | integration |
| `person` filter | the owner gets the right hours, a member gets `403` | integration |
| Project writes by a member | `403` | integration |
| Archived project | no new entries, old ones still reported and editable | integration |
| Requests without `projectId` | behave as before | integration |

Run with `pnpm test`. The user tests the screens and the PDF manually.

## Production rollout

Same steps as `spec-auth.md`. The comparison runs before any project is created. After the
first project takes over the old entries, count and minutes per day are compared once more.

## Acceptance

1. A report for one project contains none of another project's hours, on screen, CSV and PDF.
2. After the old entries move into the first project, that project's report total equals the
   total before the update.
3. Hours on a project that doesn't count leave the target status unchanged.
4. `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` pass.

## Out of scope

- Private projects per member: everyone sees all projects.
- Rates and invoices.
- Editing someone else's hours: see Open questions.

## Open questions

Proposals the build follows unless the user decides otherwise:

1. The owner can view and report on others' hours but not edit them.
2. The CSV keeps its current columns for one project and one person. A `Project` or `Person`
   column is added at the end only when the report covers several.
3. A whole-team report leaves out days off, since they differ per person.
