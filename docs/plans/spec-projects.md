---
status: built
updated: 2027-01-01
related: [overview.md, roadmap.md, spec-auth.md, spec-look.md, spec-tasks.md, spec-tracking.md, spec-report.md, spec-task-manager.md]
---

# Spec — projects and clients

## Goal

Hours can belong to a project, and a project can belong to a client. The user sends a client a
report with only that client's hours, or with one project's hours.

First of the task manager steps. `spec-tasks.md` adds tasks to these projects. Limits per person
and client, the Time tab, the client filter in Calendar and reports on other people's hours come
after tasks; their notes are in `spec-task-manager.md`.

## Decisions

| Topic | Decision | Why |
|---|---|---|
| Client | Its own record, with one or more projects. A project can also have no client. | Limits are agreed with a client and count all of its projects together. |
| Client name | Moves from Settings to the project. | Projects can belong to different clients. |
| Project on an entry | Optional, also without a task. The timer form starts with the only open project, or with the last one used when there are several. | Client meetings have no task but belong in that client's report. |
| Report filter | One client, one project, everything, or hours without a project. | Without a filter, one client would receive another client's hours. "No project" catches forgotten ones before sending. |
| Daily target | Stays one number per person that counts all hours, until limits per client replace it. There is no "Counts toward the daily target" switch. | A switch would be built and then thrown away two steps later. |
| Existing entries | When the first project is created, Jejak offers once to put all existing entries in it. Only the project is added. | They are all for one client and would otherwise be missing from its report. |
| Removing | Projects are archived, not deleted. An archived project leaves the sidebar and the pickers and stays in reports. | A wrong click must not lose history. |
| Access | Only the owner creates, edits and archives projects and clients. Everyone sees them. | Agreed roles. |
| Look | As in the chosen prototype: projects in the sidebar with a colored dot, New project as a dialog. | The user chose it. |

## Flow

```mermaid
flowchart LR
  N[New project] -->|name of the client| C[(client)]
  N --> P[(project)]
  F[Timer or Add time] -->|project| E[(entries)]
  P --> E
  E --> R[Report] -->|one client or one project| S[CSV or PDF]
```

1. Owner creates a project → picks a client or types a new name → for the first project, answers
   whether existing entries go into it → client, project and entries are saved in one
   transaction. **(new)**
2. User starts a timer or adds time → picks a project or none → saved with the entry.
   **(changed)**
3. "Continue" copies the project along with the title and ticket. An archived project is left out;
   the message says so, and the last used project stays as it was. **(changed)**
4. User opens Report → picks a client or a project → the header names that client → downloads CSV
   or PDF with the same filter. **(changed)**

## Data model

Migration `0003`, additive only. The old image keeps working on the new tables.

`clients`:

| Column | Type | Rule |
|---|---|---|
| `id` | `uuid` pk | generated |
| `name` | `text` not null | 1–100 characters, unique ignoring case |
| `created_at`, `updated_at` | `timestamptz` not null | default `now()` |

`projects`:

| Column | Type | Rule |
|---|---|---|
| `id` | `uuid` pk | generated |
| `key` | `text` not null | unique, `^[A-Z][A-Z0-9]{1,4}$`; starts every task number, such as `SHOP-12` |
| `name` | `text` not null | 1–100 characters |
| `client_id` | `uuid` null | fk `clients.id` on delete restrict, indexed |
| `archived_at` | `timestamptz` null | |
| `created_at`, `updated_at` | `timestamptz` not null | default `now()` |

`entries.project_id`: `uuid` null, fk `projects.id` on delete restrict, index
`(project_id, started_at)`.

- The dot's color follows the order in which projects were created, so it needs no column.
- `users.client` stays in the database. It pre-fills the first project's client and is still
  shown on reports while no project exists. After that it is hidden from Settings.

Volume: tens of projects, about 2,500 entries per person per year. No pagination needed.

## API

- `GET /api/projects` → every project in creation order, archived ones included, for any
  signed-in user: `{ id, key, name, client: { id, name } | null, archivedAt }`.
- `POST /api/projects { key, name, client?, includeExistingEntries? }` → `201`, owner only.
  - `client` is a name. It matches an existing client ignoring case, otherwise a new one is
    created. Empty or left out → no client.
  - `includeExistingEntries` is accepted only for the first project, otherwise `400`. It sets the
    project on the owner's entries that have none.
  - Key taken → `409 conflict`, naming the project that uses it.
- `GET /api/projects/unassigned-entries` → `{ count }`, the caller's entries without a project, for
  the question in the first project's dialog.
- `PATCH /api/projects/:id { key?, name?, client?, archived? }` → `200`, owner only.
- `PATCH /api/clients/:id { name }` → `200`, owner only. Name taken → `409 conflict`.
- `Entry` gains `projectId: string | null`. `POST /api/entries`, `PATCH /api/entries/:id` and
  `POST /api/timer/start` accept it. Left out → no project, or unchanged on `PATCH`, so existing
  scripts keep working. Unknown or archived project → `400 validation_failed`. An entry already
  in an archived project can still be edited.
- `GET /api/entries` and `GET /api/reports/entries.csv` accept `project=<id>|none` or
  `client=<id>`, not both. They return the caller's own hours, as today.
- `GET /api/days` doesn't change.

## UI

- **Sidebar:** a Projects section under Timesheet, with a dot and the name. It scrolls on its own
  when it is long. The owner gets "New project". A project opens its report until
  `spec-tasks.md` gives it a board. "All projects" opens the list below.
- **New project** (dialog): Name; Client, "Pick one or type a new name"; Short code, filled in from
  the name until it is changed by hand (up to 4 characters). Messages: "Enter a name.", "Use 2 to 5
  letters or digits, starting with a letter.", "SHOP is already used by Shop rebuild."
- **First project:** the dialog also asks "You have 65 entries without a project. Put them in this
  one?" with Yes and No, neither selected. It appears once, and only when there are entries.
- **All projects** (`/projects`): name, short code, client, and the archived ones in a separate
  list. The owner gets Edit, Archive and Restore. Members see it read-only.
- **Start timer, timer bar, Switch task, Add time, Edit:** a Project picker with "No project". A
  new entry starts with the only open project, or with the last one used in this browser when there
  are several.
- **Running timer card:** without a task, the project is a picker and changes right away. With a
  task it is the task's, shown as a label.
- **Entry list, timer card:** the project's dot and name on a second line, with the task's number
  when there is one. The timer bar shows only the task's number and title, as in the prototype.
- **Report:** one filter with "All hours", "No project", and each client with its projects under
  it. The header says "for <client>", or "<project> · for <client>". With "All hours" or "No
  project" it names no client. The filter is part of the address, so a reload keeps it. An address
  with a client or project that no longer exists, or is empty or damaged, shows "This client or
  project no longer exists" and no hours, never everyone's.
- **Projects that share a name** get their short code wherever they are named, such as
  `Website (WEB)`: pickers, sidebar, entries, and the report's filter, header and rows.
- **No projects yet:** pickers and the filter stay hidden, so a new install looks as it does
  today. The owner sees only "New project" in the sidebar.

## Code locations

- `packages/db/src/schema.ts`; `packages/db/src/testing.ts` (`truncateAll` must also clear
  projects and clients).
- `apps/api/src/services/entries.ts`: `toEntry`, `listEntryRows`, `createEntry`, `patchEntry`,
  `startTimer`. New `services/projects.ts` and `routes/projects.ts`, with `ownerOnly` from
  `lib/access.ts` on the writes.
- `apps/api/src/routes/insights.ts` (CSV) and `routes/entries.ts` (filters).
- `packages/shared/src/entries.ts` (schemas), `packages/shared/src/report.ts` (rows and CSV), new
  `packages/shared/src/projects.ts`.
- Web: `components/sidebar.tsx`, `title-fields.tsx`, `timer-card.tsx`, `timer-bar.tsx`,
  `entry-dialog.tsx`, `entry-list.tsx`; `routes/_app/report.tsx`, `routes/_app/settings.tsx`, new
  `routes/_app/projects.tsx`; `lib/queries.ts`.
- `docs/API.md` and the `log-time` skill: optional project, by name or short code.

## Tests

| Test | Proves | Level |
|---|---|---|
| Short code from a name | letters and digits only, no leading digit, at most 4 | unit |
| First project with existing entries | only `project_id` changes; title, ticket, note and times identical; other people's entries untouched | integration |
| Second project with `includeExistingEntries` | `400`, no entry touched | integration |
| Two first projects at once, both with existing entries | entries end up in one of them, the other request is rejected | integration |
| Client by name | "acme studio" reuses "Acme Studio"; two projects share one client; two requests at once create it once | integration |
| Report filters | client, project, none and everything return exactly their entries; CSV equals the screen | integration |
| Someone else's hours | no filter returns another person's entries | integration |
| Project and client writes by a member | `403` | integration |
| Archived project | no new entries, old ones still reported and editable | integration |
| Requests without `projectId` | behave as before | integration |

Run with `pnpm test`. The user tests the screens and the PDF manually.

## Production rollout

Same steps as `spec-auth.md`. The comparison runs before any project is created. After the
first project takes over the old entries, count and minutes per day are compared once more.

## Acceptance

1. A report for one client or project contains none of another's hours, on screen, CSV and PDF.
2. After the old entries move into the first project, that project's report total equals the
   total before the update.
3. Without any project, tracking and reporting work as they do today.
4. `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` pass.

## Out of scope

- Limits per person and client, the Time tab, the client filter in Calendar, reports on another
  person or the whole team: the step after `spec-tasks.md`.
- Private projects per member: everyone sees all projects.
- Rates and invoices.

## Open questions

Proposals the build follows unless the user decides otherwise:

1. The Report filter is built in this step, although client filters were planned for the third.
   Without it, the first report after adding a second client would mix both clients' hours.
2. The CSV keeps its current columns for one project. When a report covers several, a `Project`
   column is added at the end, and the PDF shows the project's name on each row. Projects that share
   a name also get their short code, such as `Website (WEB)`.
3. The short code can be changed until the project has its first task. After that, task numbers
   and links would break.
4. A client is renamed from the Edit project dialog, for all of its projects at once. A client
   without projects is no longer offered, but typing its name brings it back.
5. Picking a past title fills in its ticket, as today, but not its project.

For the step with limits: the owner can view and report on others' hours but not edit them, and a
whole-team report leaves out days off, since they differ per person.
