---
status: built
updated: 2027-01-01
related: [overview.md, roadmap.md, spec-auth.md, spec-look.md, spec-projects.md, spec-tracking.md, spec-task-manager.md]
---

# Spec — tasks, board and My work

## Goal

Tasks become the center of Jejak. Each project has a board and a list. Anyone on the team
creates and assigns tasks, splits them into subtasks, sees their own work on one page, and
starts the timer from a task. The timesheet keeps working with or without a task.

Built after `spec-projects.md`. Comments, the task's history and Inbox come later; their notes are
in `spec-task-manager.md`.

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
| Statuses | Four fixed ones: To do, In progress, In review, Done. Any task can move to any status. | Enough for now. Custom statuses only if they turn out to be needed. |
| Subtasks | One level. A subtask is a task with its own number, status, assignee, date and timer. | They are engineering tasks: "Login" contains "Login form", "Form validation" and so on. |
| Fields | Title, description, status, assignee, priority, due date, labels, client ticket. No estimate. | As in the prototype. Tasks have no time budget. |
| Issue and pull request links | Pasted in the description and shortened there. No separate section. | Enough for now. |
| Assignee | At most one person, may be empty. A new task is assigned to its creator, a new subtask to its parent's assignee. | One clear owner per task. |
| Inactive people | Can't be given a task. Tasks they already have keep them and stay editable. | Deactivating someone must not lock their tasks. |
| Board | One per project, parents only, with subtask progress such as 2/5. Subtasks are in the List tab, on the parent, and in My work. | The board stays readable. |
| Moving cards | By dragging or from the status menu on the card. | The menu serves phones and keyboards. |
| Starting a timer | A To do task moves to In progress, and so does its To do parent. | The board keeps up with real work. |
| Finishing | Moving a task to Done stops your own timer on it. | No forgotten timers on finished work. |
| Copy, not reference | Starting from a task copies its title and client ticket into the entry. Later changes to the task don't touch old entries. | Reports already sent stay the same. |
| Client ticket | Optional. It fills the entry's ticket; without it the ticket stays empty. A subtask without one uses its parent's. `SHOP-12` is shown only inside Jejak. | Clients know their own numbers, not Jejak's. |
| Deleting a task | Asks first, and takes the subtasks with it. The hours stay and lose only the link. | A delete must never remove billable time. |
| Old entries | Not turned into tasks. An entry can be linked to a task in its edit dialog. | 34 old titles would fill the board with finished work. |
| Hours on a task | Everyone sees a task's total. Only the owner sees who logged what; members see their own part. | Follows the hours rule in `spec-auth.md`. |
| Done column | Shows tasks finished in the last 14 days, with a button for the rest. | The column would grow forever. |
| First page | My work takes over `/`. Day moves to `/day`. | Agreed in `spec-look.md`. |

## Flow

```mermaid
flowchart LR
  W[My work, board or list] -->|start| T[Timer]
  T --> E[(entry: title, client ticket, project, task)]
  T --> M[task and parent move to In progress]
  W -->|Done| S[own timer stops]
  E --> R[Timesheet and report]
```

1. Create: "New task", or "+" in a column → task and its subtasks saved in one transaction, all or
   none. **(new)**
2. Start on a task → in one transaction: the running timer stops, the new entry starts, a To do
   task and its To do parent move to In progress. If the timer can't start, nothing moves.
   **(new)**
3. Change a status → saved at once, with Undo. On failure the card returns with a message.
   **(new)**
4. Link an old entry → Edit → pick a task → the entry gets that task and its project; title and
   ticket stay as they were → the task's total grows. **(new)**
5. "Continue" keeps the task link. **(changed)**

### Status rules between a task and its subtasks

| When | Result |
|---|---|
| A parent with open subtasks moves to Done | Jejak asks: "Mark all as done" or "Keep it open" |
| The last open subtask is done | Jejak offers to close the parent, and never closes it by itself |
| A subtask moves to In progress or In review, and the parent is To do | The parent moves to In progress |
| A subtask is reopened or added, and the parent is Done | The parent moves to In progress |

## Data model

Migration `0004`, additive only.

`projects.next_task_number`: `integer` not null, default 1.

`tasks`:

| Column | Type | Rule |
|---|---|---|
| `id` | `uuid` pk | generated |
| `project_id` | `uuid` not null | fk `projects.id` |
| `number` | `integer` not null | unique per project, from `projects.next_task_number`; never reused |
| `parent_id` | `uuid` null | composite fk `(parent_id, project_id)` → `tasks (id, project_id)`, on delete cascade, indexed |
| `title` | `text` not null | 1–200 characters, the same limit as entries |
| `description` | `text` not null | default `''`, max 5000, plain text |
| `status` | `text` not null | `todo`, `in_progress`, `in_review`, `done` |
| `priority` | `smallint` not null | 0 none (default), 1 low, 2 medium, 3 high, 4 urgent |
| `labels` | `text[]` not null | default `{}` |
| `assignee_id` | `uuid` null | fk `users.id`, indexed for tasks that aren't done |
| `due_date` | `date` null | |
| `client_ticket` | `text` null | same rule as `entries.ticket` |
| `finished_at` | `timestamptz` null | set on entering Done, cleared on leaving |
| `created_by` | `uuid` not null | fk `users.id` |
| `created_at`, `updated_at` | `timestamptz` not null | default `now()` |

`entries.task_id`: `uuid` null, indexed. The composite fk `(task_id, project_id)` →
`tasks (id, project_id)` uses `on delete set null (task_id)`, so a deleted task leaves the entry
and its project in place. A check requires a project whenever there is a task. Like
`entries_no_overlap`, this part is written by hand in the migration.

One level of subtasks is checked in the service while the parent row is locked; a check
constraint can't look at another row. Lock order: user, project, parent, subtasks, entries.

Volume: up to a few thousand tasks per project. A board loads open tasks and 14 days of finished
ones; filters run in the browser.

## API

Any signed-in user, unless marked otherwise. A task is addressed by its id or its number, such as
`SHOP-12`.

- `GET /api/projects/:id/tasks?done=recent|all` → `{ tasks, hiddenDoneCount }`, parents with their
  subtasks inside. `all` returns at most the 500 newest finished ones. Each task has `key`, its
  fields and `trackedMinutes` for all people, running time included; a parent also has the total
  with subtasks.
  Descriptions are left out of every list and come only with `GET /api/tasks/:id`.
- `GET /api/tasks?assignee=me` → the caller's open tasks and subtasks, each with its project and
  parent title.
- `GET /api/tasks?q=` → up to 8 open tasks by number or title, the caller's first. The timer's
  fields use it.
- `GET /api/tasks/labels` → the labels in use, for the label menu and filter.
- `GET /api/search?q=` → up to 8 projects and 8 tasks, by name, number or title. Without `q`,
  projects and tasks to pick from, open tasks first.
- My work, both searches and the timer leave out archived projects and their tasks.
- `POST /api/projects/:id/tasks { title, description?, status?, assigneeId?, priority?, dueDate?, labels?, clientTicket?, subtasks? }`
  → `201`. `subtasks` holds up to 50 `{ title, assigneeId?, dueDate? }`. Archived project → `400`.
- `POST /api/tasks/:id/subtasks { subtasks }` → `201`, all or none. On a subtask → `400`.
- `GET /api/tasks/:id` → the task, its subtasks, the total, and minutes per person: everyone for
  the owner, only their own for a member.
- `PATCH /api/tasks/:id`, any of the fields except `subtasks` →
  `{ task, changed, replaced, stopped }`. `changed` lists every task whose status changed, with its
  earlier status. `replaced` holds the assignee and due date from just before. `stopped` is the
  timer it stopped.
  - Done with open subtasks → `409 conflict` listing them, unless `closeSubtasks: true`.
  - A new assignment to an inactive person → `400`. `projectId` isn't accepted.
  - `expected { title?, description?, clientTicket?, assigneeId?, dueDate? }`: the values the task
    must still have, or `409` and nothing changes. A value that is already the new one is fine.
    Saving a text and undoing an assignee or date send it, so neither overwrites someone's newer
    change. Undo puts back what `replaced` says, not what the screen showed.
- `POST /api/tasks/undo-status { changed, resumeEntryId? }` → puts the listed statuses back in one
  transaction, without the rules above, and lets the stopped timer run on. A task that was Done gets
  its earlier finish time back. A task that has changed since, or a result with an open subtask under
  a Done parent → `409`, nothing is put back. That also holds for two undos at the same moment.
- `POST /api/tasks/undo-create { ids, changed }` → removes tasks the caller just created and puts the
  statuses back, all or nothing. One that was changed, deleted, commented on, or has time or
  subtasks → `409`. The same id twice → `400`. Undo of a quick add or a pasted list uses it.
- `DELETE /api/tasks/:id` → `204`, for its creator or the owner. Others → `403`.
- `POST /api/timer/start` accepts either `title` as today or `{ taskId, note? }`. With `taskId`,
  title, ticket and project come from the task; sending them as well → `400`. The answer also lists
  `changed`. Already running on that task → `409`.
- `POST /api/timer/resume { entryId }` → the caller's last entry runs on as if it was never
  stopped. Another timer running, or a later entry → `409`.
- `POST /api/timer/undo-start { startedEntryId, stoppedEntryId?, changed }` → in one transaction,
  removes the timer just started, lets the stopped one run on and puts the statuses back. The answer
  is the removed entry, so its note isn't lost. Can't be undone any more → `409`, nothing changes.
- `POST /api/entries` and `PATCH /api/entries/:id` accept `taskId`. A project that doesn't match
  the task → `400`. On `POST`, a title, ticket or project that is left out comes from the task.
- `Entry` gains `taskId` and `taskKey`, so lists can show and link the task's number.
- Requests without `taskId` behave as before.

## UI

As in the chosen prototype.

- **Sidebar:** Search (⌘K or Ctrl+K), My work, Timesheet, Projects, Team, Settings. A project
  opens its board.
- **My work** (`/`): your open tasks and subtasks, grouped Overdue, Today, Next 7 days, Later, No
  date. No project yet: the owner gets "New project", a member is told to ask the owner, and both
  get a link to the timesheet.
- **Project** (`/projects/SHOP`): tabs Board and List. Filters for assignee (with Unassigned),
  label and priority, and Clear. A parent stays visible when it or one of its subtasks matches.
  Order: priority, then due date, then newest.
- **Board:** a column per status. "+" adds with a title and Enter, assigned to you, and stays open
  for the next one; "More details" opens the full dialog. Drag uses the browser's own drag and
  drop, so no new dependency. On phones the columns scroll sideways.
- **Card and row:** number, title, priority, labels, subtask progress, due date (overdue marked
  with text and color), time, assignee, start or stop. Status, assignee and date change in place.
- **List:** grouped by status, with subtasks that fold out.
- **Task:** in a panel beside the current page from 1000 px wide, wherever it is opened from.
  On narrower windows, and from another task's page, it opens as its own page (`/tasks/SHOP-12`).
  Escape closes the panel. It holds all fields, subtasks, "Time spent, with subtasks", the split
  per person for the owner, Copy link and Delete. Title, description and client ticket are edited
  in place and saved on leaving the field; text that couldn't be saved stays in the field, also after
  a reload or signing in again as the same person, and is sent when the field is shown again. When the
  field was changed elsewhere since the typing started, nothing is overwritten: the field keeps the
  typed text, shows what is saved now, and offers "Save mine instead" and "Drop mine". "Saved" shows
  briefly beside the number. Links in the description are listed under it.
- **Search:** shows projects and tasks before anything is typed, open tasks first.
- **New task** (dialog): project, title, description, then buttons for status, assignee, due date,
  priority and labels. Subtasks are rows with their own assignee and date; Enter adds the next, and
  a pasted list becomes rows without its bullets, numbers and checkboxes. ⌘ or Ctrl+Enter saves.
  An unfinished draft is kept in this browser until it is created or "Start over" is chosen.
- **Due date menu:** Today, Tomorrow, Next Monday, Next Friday, a date, Remove.
- **Start timer, Switch task, timer bar:** typing searches open tasks, yours first. Picking one
  starts at once. "Start “…” without a task" keeps the current way, with project and ticket.
- **Add time, Edit:** a task, or a title with project and ticket.
- **Undo** after changing a status, assignee or date, after starting or stopping the timer, after
  adding, editing or deleting an entry, and after a quick add or a pasted list of subtasks. Not
  after taking a task from an inactive person, who can't get it back. Stopping the timer also
  offers "Edit time", and that dialog has Delete. Deleting a task can't be undone. A note typed on
  a timer whose start is undone waits in the form for the next timer, below a draft that was already
  there. The message with Undo stays while the pointer or the focus is on it. F6 moves the focus to
  its buttons and Escape moves it back, unless a dialog is open.
- **Dialogs:** a click outside closes search, notes, confirmations and New task, which keeps its
  draft. Forms that would lose what was typed, and dialogs that show a link or token once, stay.
- **Delete dialog:** "The 3h 20m tracked on it stays in the timesheet and in reports."
- Styles and accessibility follow `spec-look.md` and the existing components.

## Code locations

- `packages/db/src/schema.ts`, `packages/db/src/testing.ts`.
- `apps/api/src/services/entries.ts`: `startTimer` already runs in a transaction with a lock on
  the user, so the task move goes inside it; `createEntry`, `patchEntry`. New
  `services/tasks.ts`, `services/search.ts` and their routes.
- `packages/shared/src/entries.ts`: `timerStartSchema`, `createEntrySchema`, `patchEntrySchema`.
  New `packages/shared/src/tasks.ts` with the schemas and the status rules as pure functions.
- Web: `routes/_app/index.tsx` becomes My work and the Day page moves to `routes/_app/day.tsx`,
  with its links in `sidebar.tsx`, `sheet-page.tsx`, `timer-bar.tsx` and `calendar.tsx`. New routes
  for project and task. `components/toast.tsx` needs a second action beside Undo, `entry-dialog.tsx`
  and `title-fields.tsx` the task search, `lib/queries.ts` a refresh of tasks after a timer change.
- `lib/note-links.ts` already shortens links; the description reuses it.
- `docs/API.md` and the `log-time` skill: start or log time on a task by its number.

## Tests

| Test | Proves | Level |
|---|---|---|
| Status rules | every row of the table above, plus undo | unit and integration |
| Start from a task or subtask | title, ticket (own or the parent's) and project copied; old timer stopped; only To do moves | integration |
| Start fails | no task moves | integration |
| Move to Done, and back | own timer stopped, someone else's keeps running, `finished_at` set and cleared | integration |
| Undo a status | all statuses back and the timer running on; `409` when something changed since | integration |
| Resume a timer | refused with another timer running, a later entry, or someone else's entry | integration |
| Create with subtasks | all or none; numbers follow each other; two requests at once get different numbers | integration |
| Subtask of a subtask, subtask in another project | rejected | integration |
| Rename or delete a task | entries keep title, ticket, project and times; delete clears only the link, also for subtasks | integration |
| Delete by someone else | `403` for a member who didn't create it | integration |
| Inactive assignee | new assignment `400`; other edits of their tasks work; a new subtask under them is unassigned | integration |
| Task detail as member and owner | the member gets the total and their own part, the owner gets everyone | integration |
| Done column | 14-day limit and the hidden count | integration |
| My work groups | overdue, today and day 7 fall in the right group in the person's timezone | unit |
| Pasted list | bullets, numbers and checkboxes removed, empty lines skipped | unit |
| Timer and entries without a task | existing tests pass unchanged | integration |

Run with `pnpm test`. The user tests the screens, drag and phone layout manually.

## Production rollout

Same steps as `spec-auth.md`: entry count and minutes per day are equal before and after.

## Acceptance

1. A task goes from created to timed to done, and its hours appear in the timesheet and the
   project's report with the client ticket.
2. A task with subtasks is created in one go, and each person finds their part in My work.
3. Deleting a task leaves the report for that period unchanged.
4. Tracking time without a task takes no more steps than before from the timer bar or the Day page.
5. `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` pass.

## Out of scope

- Comments, @mentions, the task's history and Inbox: a later step. History starts when it is
  built, so earlier changes won't appear in it.
- The Time tab and limits per client: the step after this one.
- Custom statuses and a Links section: only if they turn out to be needed.
- Estimates, attachments, recurring tasks, tasks that wait for each other, milestones.
- Moving a task to another project: its number and logged hours belong to the project.

## Open questions

Proposals the build follows unless the user decides otherwise:

1. Anyone can start a timer on any task, without changing its assignee.
2. Moving a task to Done stops only the mover's own timer. Someone else's keeps running.
3. A task can be deleted by its creator or the owner.
4. Dragging changes the column, not the order in it.
5. Labels are shared by all projects. Anyone adds one by typing it, and it disappears when no task
   uses it. Frontend, Backend, Design and Bug are suggested at the start. At most 10 per task, 30
   characters each.
6. An entry on a subtask is titled "Login: Form validation", so a client understands the report. If
   that is longer than 200 characters, the parent's part is cut.
7. Adding time by hand doesn't change a task's status. Only starting the timer does.
