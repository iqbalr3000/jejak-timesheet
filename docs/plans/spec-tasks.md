---
status: draft
updated: 2026-12-31
related: [overview.md, roadmap.md, spec-auth.md, spec-projects.md, spec-tracking.md, spec-task-manager.md]
---

# Spec — tasks and board

> Being rewritten. `spec-task-manager.md` has the newer decisions (subtasks, comments, a new
> layout) and wins where they differ. Don't build from this file yet.

## Goal

Jejak becomes the source of a team's tasks. Each project has a board with its own statuses.
Anyone on the team creates and assigns tasks and starts the timer from a card. The timesheet
keeps working with or without a task.

Built last, after `spec-auth.md` and `spec-projects.md`.

## Findings

From a sweep of Plane, Vikunja, Leantime, Kimai, OpenProject, Redmine, solidtime, Kanboard,
Worklenz and Huly (2026-12-31):

- Time tracking is a paid feature in self-hosted Plane and Vikunja. Kimai sells tasks as a paid
  plugin.
- Deleting a task with hours: Kimai keeps the hours, solidtime and Leantime block the delete,
  Jira with Tempo deletes them.
- Leantime stops the timer when a to-do moves to Done.
- Plain members see only their own hours in solidtime and Kimai.

## Decisions

| Topic | Decision | Why |
|---|---|---|
| Source of tasks | Tasks live in Jejak, not in another tracker. | User's choice. |
| Time without a task | An entry may have a task but doesn't need one. | Meetings and small jobs have no task, and the timer has to stay fast. |
| Statuses | Each project has its own list that the owner can add to, rename and reorder. New projects start with To do, In progress, Done. Any task can move to any status. | Custom like Jira, without transition rules, which make Jira heavy. |
| Status group | Each status belongs to not started, in progress or done, chosen when it is created. | Jejak knows when a task is finished, whatever the status is called. |
| Assignee | At most one active person, may be empty. A new task is assigned to its creator. | One clear owner per task. |
| Board | One board per project, a column per status. Jejak remembers the last project opened. | Statuses differ per project. |
| Moving cards | By dragging or from a menu on the card. Starting a timer on a not-started task moves it to the first in-progress status. | The board keeps up with real work; the menu serves phones and keyboards. |
| Finishing | Moving a task into the done group stops its timer. | No forgotten timers on finished work. |
| Copy, not reference | Starting from a task copies its title and client ticket into the entry. Later changes to the task don't touch old entries. | Reports already sent stay the same. |
| Client ticket | Optional field on a task. It fills the entry's ticket; without it the ticket stays empty. `JJK-12` is shown only inside Jejak. | Clients know their own numbers, not Jejak's. |
| Deleting a task | Asks first. The hours stay and lose only the link. | A delete must never remove billable time. |
| Deleting a status | If it has tasks, Jejak asks which status they move to. | No task disappears from the board. |
| Old entries | Not turned into tasks. An entry can be linked to a task in its edit dialog. | 34 old titles would fill the board with finished work. |
| Hours on a card | Everyone sees a task's total. Only the owner sees who logged what; members see their own entries. | Follows the hours rule in `spec-auth.md`. |
| Done column | Shows tasks finished in the last 14 days, with a button for the rest. | The column would grow forever. |

## Flow

```mermaid
flowchart LR
  B[Board] -->|start on a card| T[Timer start]
  T --> E[(entry: title, client ticket, project, task)]
  T --> M[card moves to in progress]
  B -->|move to done| S[timer stops]
  E --> R[Timesheet and report]
```

1. Create: "+ Task" → title → saved in the first not-started status, assigned to the creator.
   **(new)**
2. Start on a card → in one transaction: the running timer stops, the new entry starts, a
   not-started card moves to in progress. If the timer can't start, the card doesn't move.
   **(new)**
3. Move a card → saved at once. On failure it returns to its old column with a message. **(new)**
4. Link an old entry → Edit → pick a task → the entry gets that task and its project; title and
   ticket stay as they were → the card's total grows. **(new)**
5. "Continue" keeps the task link. **(changed)**

## Data model

Migration `0004`, additive only.

`task_statuses`: `id`, `project_id` fk, `name` (1–40, unique per project ignoring case), `group`
(`todo`, `active`, `done`), `position`. The migration adds the three defaults to every existing
project.

`tasks`:

| Column | Type | Rule |
|---|---|---|
| `id` | `uuid` pk | generated |
| `project_id` | `uuid` not null | fk `projects.id` |
| `number` | `integer` not null | unique per project, from `projects.next_task_number`; never reused |
| `title` | `text` not null | 1–200 characters, the same limit as entries |
| `description` | `text` not null | default `''`, max 5000, plain text |
| `status_id` | `uuid` not null | composite fk with `project_id`, so a status can't come from another project |
| `assignee_id` | `uuid` null | fk `users.id` |
| `due_date` | `date` null | |
| `client_ticket` | `text` null | same rule as `entries.ticket` |
| `finished_at` | `timestamptz` null | set on entering the done group, cleared on leaving |
| `created_by`, `created_at`, `updated_at` | | |

`entries.task_id`: `uuid` null, indexed. The composite fk `(task_id, project_id)` →
`tasks (id, project_id)` uses `on delete set null (task_id)`, so a deleted task leaves the entry
and its project in place. A check requires a project whenever there is a task. Like
`entries_no_overlap`, this part is written by hand in the migration.

Volume: up to a few thousand tasks per project. A board loads open tasks and 14 days of finished
ones.

## API

Any signed-in user, unless marked owner.

- `GET /api/projects/:id/board?done=recent|all` → `{ statuses, tasks, hiddenDoneCount }`. Each
  task has `key` (`JJK-12`), its fields and `trackedMinutes` for all people, running time
  included.
- `POST /api/projects/:id/tasks { title, description?, statusId?, assigneeId?, dueDate?, clientTicket? }`
  → `201`. Archived project → `400`.
- `GET /api/tasks/:id` → the task and the entries the caller may see.
- `PATCH /api/tasks/:id`, any of those fields → `200`. `projectId` isn't accepted. An inactive
  assignee → `400`.
- `DELETE /api/tasks/:id` → `204`.
- `POST /api/projects/:id/statuses { name, group }`, `PATCH /api/statuses/:id { name?, position? }`,
  `DELETE /api/statuses/:id?moveTo=<id>` → owner. A status with tasks and no `moveTo` →
  `409 conflict` with the task count.
- `POST /api/timer/start` accepts either `title` as today or `{ taskId, note? }`. With `taskId`,
  title, ticket and project come from the task; sending them as well → `400`.
- `POST /api/entries` and `PATCH /api/entries/:id` accept `taskId`. A project that doesn't match
  the task → `400`.
- Requests without `taskId` behave as before.

## UI

- **Tasks** in the top bar opens the last project's board. The heading has the project picker
  and "+ Task". The owner also gets "Edit statuses".
- **Card:** `JJK-12`, title, assignee, due date (overdue marked with text and color), total hours,
  start or stop button, and a menu with Move to, Edit and Delete.
- **Drag** uses the browser's own drag and drop, so no new dependency. On phones the columns
  scroll sideways and cards move through the menu.
- **Task detail:** all fields, the total, and the entries the viewer may see.
- **Entry dialog:** a Task picker, searchable by number or title. Picking a task sets the
  project; picking another project clears the task.
- **Empty states:** no project yet (the owner gets a link to create one, a member is told to ask
  the owner), and no tasks yet.
- Styles and accessibility follow `spec-foundation.md` and the existing components.

## Code locations

- `apps/api/src/services/entries.ts`: `startTimer` (220) already runs in a transaction with a
  lock on the user, so the card move goes inside it; `createEntry` (119), `patchEntry` (165).
- `packages/shared/src/entries.ts`: `timerStartSchema`, `createEntrySchema`, `patchEntrySchema`.
- `packages/db/src/schema.ts`, `packages/db/src/testing.ts:4`.
- Web: new `routes/tasks.tsx`; `routes/__root.tsx:17` (navigation),
  `components/entry-dialog.tsx:65`, `components/entry-list.tsx:17` (Continue),
  `lib/queries.ts:109` (also refresh the board after a timer change).
- `docs/API.md` and the `log-time` skill: start or log time on a task by its number.

## Tests

| Test | Proves | Level |
|---|---|---|
| Start from a task | title, client ticket and project copied; old timer stopped; card moved only from not started | integration |
| Start fails | the card stays where it was | integration |
| Move to done, and back | timer stopped, `finished_at` set and cleared | integration |
| Rename or delete a task | entries keep title, ticket, project and times; delete clears only the link | integration |
| Delete a status | `409` with tasks, moved with `moveTo`, status of another project rejected | integration |
| Two tasks created at once | different numbers | integration |
| Task detail as member and owner | the member gets their own entries and the full total, the owner gets all | integration |
| Done column | 14-day limit and the hidden count | integration |
| Status changes by a member, inactive assignee | `403`, `400` | integration |
| Timer and entries without a task | existing tests pass unchanged | integration |

Run with `pnpm test`. The user tests the board, drag and phone layout manually.

## Production rollout

Same steps as `spec-auth.md`: entry count and minutes per day are equal before and after.

## Acceptance

1. A task goes from created to timed to done on the board, and its hours appear in the
   timesheet and the project's report with the client ticket.
2. Deleting a task leaves the report for that period unchanged.
3. Tracking time without a task takes the same steps as before.
4. `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` pass.

## Out of scope

- Subtasks, labels, estimates and comments: kept out so the first version stays small.
- Status transition rules: what makes Jira heavy.
- Moving a task to another project: statuses and logged hours differ per project.
- One board for all projects, and notifications.

## Open questions

Proposals the build follows unless the user decides otherwise:

1. Anyone can start a timer on any task, without changing its assignee.
2. Moving a task to done stops only the mover's own timer. Someone else's keeps running.
3. A task can be deleted by its creator or the owner.
4. Cards in a column are sorted by due date, then newest first. Dragging changes the column, not
   the order.
5. Each status group keeps at least one status.
