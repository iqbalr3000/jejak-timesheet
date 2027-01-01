# Jejak API

Base URL: `http://localhost:3100/api`, or `<PUBLIC_URL>/api` on an install with a public
address. Start the app with `docker compose up -d`.

## Signing in

Scripts send a personal token, created in Settings (`POST /tokens`), with every request:

```sh
curl -H "Authorization: Bearer $JEJAK_TOKEN" http://localhost:3100/api/me
```

A token acts as the person who created it, with their rights to tasks and hours. It can't call
`/auth/logout`, `/team` or `/tokens`, or change daily limits (`403`). The examples below leave the
header out.

The browser uses the `jejak_session` cookie, set by setup, login and accepting an invite. It
lasts 30 days and is extended by use. When a request has a Bearer token, the cookie is ignored.

Without either, only `/health`, `/setup`, `/auth/login` and `/invites` answer; the rest returns
`401`. Until the first account exists, everything except `/health` and `/setup` returns
`409 setup_required`.

A request whose `Host` is neither localhost nor the public address, or whose `Origin` is another
site, gets `404`.

## Rules a caller must know

- Times are ISO 8601 with an offset (`2026-12-16T09:00:00+07:00`); responses use UTC (`Z`).
- Dates (`from`, `to`) are `YYYY-MM-DD` in the user's timezone (`GET /me` → `timezone`).
  An entry belongs to the day it starts. A range covers at most 366 days.
- Ranges are half-open: an entry may start exactly when another ends.
- Entries never overlap. A running timer counts as running until now and beyond, so
  nothing can be added after its start until it stops.
- One timer runs at a time. Starting a timer stops the running one at the same instant.
- `ticket` is optional free text: trimmed, at most 50 characters, no spaces, case kept.
  An empty string clears it.
- `title` is 1–200 characters; `note` at most 5000.
- Unknown fields in a body are rejected with `400`.
- A task is addressed by its `id` or its number, such as `SHOP-12`, in paths and as `taskId`.

## Errors

```json
{ "error": { "code": "overlap", "message": "This overlaps “Fix retry”", "details": { "conflict": { "id": "…", "title": "Fix retry", "startedAt": "2026-12-16T02:15:00.000Z", "endedAt": "2026-12-16T03:40:00.000Z" } } } }
```

| Status | `code` | When |
|---|---|---|
| 400 | `validation_failed` | Bad input; `details` lists `{ path, message }` per field |
| 401 | `unauthorized` | No session or token, or it is no longer valid |
| 401 | `invalid_credentials` | Wrong email or password, or an inactive account |
| 403 | `forbidden` | Owner only, or not allowed with a token |
| 403 | `invalid_setup_code` | Wrong setup code |
| 404 | `not_found` | Unknown id, another user's id, or a foreign `Host` or `Origin` |
| 409 | `overlap` | The entry overlaps another; `details.conflict` names it |
| 409 | `no_running_timer` | `POST /timer/stop` with nothing running |
| 409 | `conflict` | The email already has an account, deactivating yourself, a reset link for an inactive account, a short code or client name that is taken, a short code that already has tasks, a task with open subtasks, a timer already running on that task, or an undo or resume that no longer fits |
| 409 | `setup_required` | No account exists yet |
| 409 | `setup_completed` | Setup was already done |
| 410 | `invite_invalid` | The invite or reset link is unknown, used, revoked or expired |
| 413 | `payload_too_large` | Body over 64 KB |
| 429 | `rate_limited` | Over 10 login attempts in 15 minutes for one address and email |
| 503 | `db_unavailable` | Database down (health check) |

## Entry shape

```json
{ "id": "d5e1d604-6fe2-48a6-b798-6ba3459cb4c8", "userId": "3b0c5d5e-0f4e-4c39-9f0b-2f6f7a1f4e11", "title": "Fix retry", "ticket": "BSK-412", "note": "Idempotency key", "projectId": "0c4f7a52-3f0e-4a57-9d0a-6b1f6a0e7c21", "taskId": "9a4e0f35-51cf-4a0e-8a55-1f0f5b9f2f10", "taskKey": "SHOP-12", "startedAt": "2026-12-16T02:15:00.000Z", "endedAt": "2026-12-16T03:40:00.000Z" }
```

`userId` is the person who tracked it. `endedAt` is `null` while the timer runs. `projectId` is
`null` without a project, and `taskId` and `taskKey` are `null` without a task.

## Endpoints

### Health

```sh
curl http://localhost:3100/api/health
# 200 {"ok":true}
```

### Setup

```sh
curl http://localhost:3100/api/setup
# 200 {"completed":false}

curl -X POST -H 'content-type: application/json' \
  -d '{"code":"<from the app log>","name":"Iqbal","email":"iqbal@example.com","password":"<12+ characters>"}' \
  http://localhost:3100/api/setup
# 201 full settings, with a session cookie · 403 invalid_setup_code · 409 setup_completed
```

Creates the owner. Hours from before accounts existed go to this account. The app prints a new
code on every start until setup is done: `docker compose logs app`.

### Login

```sh
curl -c cookies.txt -X POST -H 'content-type: application/json' \
  -d '{"email":"iqbal@example.com","password":"…"}' http://localhost:3100/api/auth/login
# 200 full settings, with a session cookie · 401 invalid_credentials · 429 rate_limited

curl -b cookies.txt -X POST http://localhost:3100/api/auth/logout
# 204; ends this session only
```

### Invite and reset links

```sh
curl http://localhost:3100/api/invites/<token>
# 200 {"kind":"invite","email":"raka@example.com","name":null} · 410 invite_invalid

curl -X POST -H 'content-type: application/json' \
  -d '{"name":"Raka","password":"<12+ characters>"}' http://localhost:3100/api/invites/<token>/accept
# 200 full settings, with a session cookie · 410 invite_invalid
```

`kind` is `invite` or `password_reset`. `name` is required for an invite and ignored for a
reset. A link works once, for 7 days. A reset ends that person's other sessions.

An owner who can't sign in creates a reset link on the machine that runs Jejak:

```sh
docker compose exec app node apps/api/dist/owner-reset-link.js
```

### People

```sh
curl http://localhost:3100/api/people
# 200 [{"id":"…","name":"Iqbal","isActive":true}]; the owner also gets email and role
```

### Team

Owner only, with a browser session.

```sh
curl -b cookies.txt -X POST -H 'content-type: application/json' \
  -d '{"email":"raka@example.com"}' http://localhost:3100/api/team/invites
# 201 {"url":"http://localhost:3100/invite/…","expiresAt":"…"} · 409 conflict

curl -b cookies.txt http://localhost:3100/api/team/invites
# 200 [{"id":"…","email":"raka@example.com","createdAt":"…","expiresAt":"…"}]

curl -b cookies.txt -X DELETE http://localhost:3100/api/team/invites/<id>
# 204 · 404

curl -b cookies.txt -X POST http://localhost:3100/api/team/people/<id>/reset-link
# 201 {"url":"…","expiresAt":"…"} · 404 · 409 conflict

curl -b cookies.txt -X PATCH -H 'content-type: application/json' \
  -d '{"isActive":false}' http://localhost:3100/api/team/people/<id>
# 200 the person · 404 · 409 conflict
```

A link is shown once. A new link for the same person cancels the unused one before it.
Deactivating someone ends their sessions, stops their running timer and cancels their reset
link. Their tokens stop working until the account is reactivated. Their hours stay.

### Daily limits

```sh
curl http://localhost:3100/api/limits
# 200 [{"userId":"…","clientId":"…","validFrom":"2026-12-16","dailyMinutes":240}]

curl -b cookies.txt -X PUT -H 'content-type: application/json' \
  -d '{"dailyMinutes":240}' http://localhost:3100/api/people/<id>/limits/<clientId>
# 200 the limit, valid from today · 400 · 403 · 404

curl -b cookies.txt -X DELETE http://localhost:3100/api/people/<id>/limits/<clientId>
# 204, from today on · 403 · 404
```

How many minutes a day one person works for one client; all of that client's projects count. A
member sees their own limits, the owner everyone's. Only the owner changes them, with a browser
session. `dailyMinutes` is 30–1440. The list holds the history: on a given date, the latest
`validFrom` up to that date applies, and `null` means no limit from then on.

### Tokens

Your own tokens, with a browser session.

```sh
curl -b cookies.txt -X POST -H 'content-type: application/json' \
  -d '{"name":"Claude"}' http://localhost:3100/api/tokens
# 201 {"id":"…","name":"Claude","createdAt":"…","lastUsedAt":null,"token":"…"}; shown once

curl -b cookies.txt http://localhost:3100/api/tokens
# 200 the same without token

curl -b cookies.txt -X DELETE http://localhost:3100/api/tokens/<id>
# 204 · 404
```

### Settings

```sh
curl http://localhost:3100/api/me
# 200 {"id":"…","email":"iqbal@example.com","role":"owner","name":"","client":"","dailyTargetMinutes":240,"workDays":[1,2,3,4,5],"timezone":"Asia/Jakarta","theme":"system"}

curl -X PATCH -H 'content-type: application/json' \
  -d '{"name":"Iqbal","client":"Baskit"}' http://localhost:3100/api/me
# 200 full settings
```

`workDays` are ISO weekdays (1 = Monday … 7 = Sunday). `dailyTargetMinutes` is 30–1440.
`theme` is `system`, `light` or `dark`.

`client` is used on reports only while no project exists.

### Projects and clients

```sh
curl http://localhost:3100/api/projects
# 200 [{"id":"…","key":"SHOP","name":"Shop rebuild","client":{"id":"…","name":"Acme Studio"},"archivedAt":null}]

curl -X POST -H 'content-type: application/json' \
  -d '{"key":"SHOP","name":"Shop rebuild","client":"Acme Studio"}' http://localhost:3100/api/projects
# 201 the project · 409 conflict

curl -X PATCH -H 'content-type: application/json' \
  -d '{"archived":true}' http://localhost:3100/api/projects/<id>
# 200 the project · 404 · 409 conflict

curl -X PATCH -H 'content-type: application/json' \
  -d '{"name":"Acme"}' http://localhost:3100/api/clients/<id>
# 200 {"id":"…","name":"Acme"} · 404 · 409 conflict

curl http://localhost:3100/api/projects/unassigned-entries
# 200 {"count":65}; your own entries without a project
```

Everyone reads projects, archived ones included; only the owner writes. `key` is 2–5 letters or
digits starting with a letter, saved in capitals. `client` is a name: an existing client is
reused ignoring case, a new name creates one, and an empty string means no client. `PATCH` takes
any of `key`, `name`, `client`, `archived`.

`"includeExistingEntries": true` on the first project also puts your existing entries in it. With
any project already there it is a `400`.

`key` can't change once the project has had a task.

### Tasks

```sh
curl 'http://localhost:3100/api/projects/<id>/tasks?done=recent'
# 200 {"tasks":[Task with "subtasks", …],"hiddenDoneCount":3}

curl 'http://localhost:3100/api/tasks?assignee=me'
# 200 [Task, …]; your open tasks and subtasks

curl 'http://localhost:3100/api/tasks?q=login'
# 200 [Task, …]; up to 8 open tasks by title or number, yours first

curl http://localhost:3100/api/tasks/SHOP-12
# 200 Task with "subtasks", "description", "parentClientTicket" and "minutesByPerson" · 404

curl -X POST -H 'content-type: application/json' \
  -d '{"title":"Login","clientTicket":"ACME-41","subtasks":[{"title":"Login form"},{"title":"Form validation"}]}' \
  http://localhost:3100/api/projects/<id>/tasks
# 201 the task, like GET /tasks/SHOP-12

curl -X POST -H 'content-type: application/json' \
  -d '{"subtasks":[{"title":"Remember me"}]}' http://localhost:3100/api/tasks/SHOP-12/subtasks
# 201 {"subtasks":[Task, …],"changed":[…]}

curl -X PATCH -H 'content-type: application/json' \
  -d '{"status":"done"}' http://localhost:3100/api/tasks/SHOP-12
# 200 {"task":…,"changed":[{"id":"…","from":"in_progress","to":"done"}],"replaced":{"assigneeId":"…","dueDate":null},"stopped": Entry | null}
# 409 conflict with details.openSubtasks

curl -X POST -H 'content-type: application/json' \
  -d '{"changed":[{"id":"…","from":"in_progress","to":"done"}],"resumeEntryId":"…"}' \
  http://localhost:3100/api/tasks/undo-status
# 204 · 409 conflict

curl -X POST -H 'content-type: application/json' \
  -d '{"ids":["…"],"changed":[]}' http://localhost:3100/api/tasks/undo-create
# 204 · 409 conflict

curl -X DELETE http://localhost:3100/api/tasks/SHOP-12
# 204 · 403 · 404

curl http://localhost:3100/api/tasks/labels
# 200 ["Backend","Bug"]; labels in use
```

```json
{ "id": "…", "key": "SHOP-13", "projectId": "…", "parent": { "id": "…", "key": "SHOP-12", "title": "Login" }, "title": "Login form", "status": "todo", "priority": 0, "labels": [], "assigneeId": "…", "dueDate": null, "clientTicket": null, "createdBy": "…", "createdAt": "…", "finishedAt": null, "subtaskCount": 0, "doneSubtaskCount": 0, "trackedMinutes": 90, "totalMinutes": 90 }
```

Everyone reads, creates and edits tasks. Only the creator or the owner deletes one; its subtasks go
with it, and the hours stay without the link.

- `status` is `todo`, `in_progress`, `in_review` or `done`. `priority` is 0 (none) to 4 (urgent).
- `POST` and `PATCH` take `title`, `description` (at most 5000 characters), `status`, `assigneeId`,
  `priority`, `dueDate`, `labels` (at most 10, 30 characters each) and `clientTicket`. A task can't
  move to another project.
- `assigneeId` left out means you for a task and the task's assignee for a subtask. `null` means
  nobody. An inactive person can't be given a task.
- Subtasks go one level deep, up to 50 per request with `title`, `assigneeId` and `dueDate`. All
  are saved or none.
- A task with open subtasks moves to `done` only with `"closeSubtasks": true`. Moving to `done`
  stops your own timer on it; `stopped` is that entry.
- `changed` lists every task whose status changed, parents included. A task that was `done` also
  carries its `finishedAt`. Send the list back to `undo-status` to restore the statuses and finish
  times; `resumeEntryId` lets the stopped timer run on.
- `PATCH` also takes `"expected"` with any of `title`, `description`, `clientTicket`, `assigneeId`
  and `dueDate`: when the task no longer has those values, the answer is `409` and nothing changes.
  A value that is already the new one is accepted.
- `replaced` is the assignee and due date the task had just before the `PATCH`.
- `undo-status` answers `409` too when it would leave an open subtask under a finished task.
- `undo-create` removes tasks you just created, all or none. It answers `409` once one of them was
  changed, deleted or commented on, or has time or subtasks. Name each id once. `changed` comes from
  adding subtasks.
- `trackedMinutes` counts everyone's time on the task, and `totalMinutes` adds its subtasks.
  `minutesByPerson` covers everyone for the owner and only yourself for a member.
- `done=recent` returns tasks finished in the last 14 days, `done=all` up to 500.
  `hiddenDoneCount` is how many were left out.

### Comments and history

```sh
curl http://localhost:3100/api/tasks/SHOP-12/events
# 200 {"events":[{"id":41,"actorId":"…","via":null,"kind":"status","body":null,"from":"todo","to":"in_review","createdAt":"…"}],"hasMore":false} · 404

curl -X POST -H 'content-type: application/json' \
  -d '{"body":"@Nadya Putri can you check this?"}' http://localhost:3100/api/tasks/SHOP-12/comments
# 201 {"event":{…},"notified":["<person id>"]} · 404
```

Everyone reads and comments on every task. `events` holds the newest 50, oldest first;
`?before=<id of the first one>` returns the ones before them.

- `kind` is `comment`, `created`, `subtasks`, `status`, `assignee` or `due_date`. `from` and `to` are
  statuses, person ids or dates; for `subtasks`, `to` is how many were added.
- `via` is the name of the token a change was made with, or `null` for the browser.
- A comment is 1–5000 characters and can't be changed. `@` and a person's full name mentions them.
- A change that the same person takes back within a minute is removed again.

### Inbox

```sh
curl http://localhost:3100/api/inbox
# 200 {"items":[{…event,"reason":"mention","isRead":false,"task":{"id":"…","key":"SHOP-12","title":"Login"}}],"unreadCount":1,"hasMore":false}

curl -X POST -H 'content-type: application/json' -d '{"ids":[41]}' http://localhost:3100/api/inbox/read
# 204; {"upTo":41} marks that one and everything older
```

Your own, newest first, 50 at a time with `?before=<id of the last one>`. `reason` is `mention`,
`comment`, `change` or `assigned`. Mentioned people are told, and so are the task's assignee and
creator; never the person who did it. Up to 100 ids per request.

### Search

```sh
curl 'http://localhost:3100/api/search?q=login'
# 200 {"projects":[Project, …],"tasks":[Task, …]}, up to 8 each
```

Finds projects by name or short code, and tasks by title or number, finished ones included.
Archived projects and their tasks are left out, as they are in `GET /tasks`. Without `q` it returns
projects and tasks to pick from, open tasks first.

### Entries

```sh
curl 'http://localhost:3100/api/entries?from=2026-12-16&to=2026-12-16'
# 200 [Entry, …] ordered by start, running entry included

curl 'http://localhost:3100/api/entries?from=2026-12-16&to=2026-12-16&person=all'
# 200 everyone's · 403 for a member

curl -X POST -H 'content-type: application/json' \
  -d '{"title":"Fix retry","ticket":"BSK-412","note":"Idempotency key","startedAt":"2026-12-16T09:15:00+07:00","endedAt":"2026-12-16T10:40:00+07:00"}' \
  http://localhost:3100/api/entries
# 201 Entry · 409 overlap

curl -X PATCH -H 'content-type: application/json' \
  -d '{"note":"Idempotency key and tests"}' http://localhost:3100/api/entries/<id>
# 200 Entry · 404 · 409 overlap

curl -X DELETE http://localhost:3100/api/entries/<id>
# 204 · 404
```

Without `person` you get your own. The owner can ask for one person's id or `all`, here and on the
CSV report; `/days-off` takes an id. An entry belongs to the day it starts in the timezone of the
person who tracked it. Changing entries is only possible for your own.

`POST /entries` needs both `startedAt` and `endedAt`; running entries come only from the
timer. `PATCH` takes any of `title`, `ticket`, `note`, `projectId`, `taskId`, `startedAt`, `endedAt`;
setting `endedAt` on the running entry stops it. Neither time of a running entry can be in the future.

With `taskId`, `POST /entries` takes whatever is left out of `title`, `ticket` and `projectId` from
the task. On `PATCH`, `taskId` also sets the task's project and leaves title and ticket alone; `null`
removes the link. A project other than the task's is a `400`. Neither changes the task's status.

`projectId` is optional here and on `POST /timer/start`; `null` means no project. An unknown or
archived project is a `400`, but an entry already in an archived project can still be edited.

`GET /entries` and the CSV report take one filter: `project=<id>`, `project=none` or
`client=<id>` for all of a client's projects.

### Timer

```sh
curl http://localhost:3100/api/timer
# 200 Entry or null

curl -X POST -H 'content-type: application/json' \
  -d '{"title":"Review PR","ticket":"BSK-415"}' http://localhost:3100/api/timer/start
# 201 {"stopped": Entry | null, "started": Entry, "changed": []}

curl -X POST -H 'content-type: application/json' \
  -d '{"taskId":"SHOP-12"}' http://localhost:3100/api/timer/start
# 201 the same, with the tasks it moved in changed · 409 conflict when it already runs on that task

curl -X POST -H 'content-type: application/json' -d '{}' http://localhost:3100/api/timer/stop
# 200 Entry · 409 no_running_timer

curl -X POST -H 'content-type: application/json' \
  -d '{"endedAt":"2026-12-16T17:00:00+07:00"}' http://localhost:3100/api/timer/stop
# 200 Entry; endedAt must be after the start and not in the future

curl -X POST -H 'content-type: application/json' \
  -d '{"entryId":"…"}' http://localhost:3100/api/timer/resume
# 200 Entry, running again from its original start · 404 · 409 conflict

curl -X POST -H 'content-type: application/json' \
  -d '{"startedEntryId":"…","stoppedEntryId":"…","changed":[]}' \
  http://localhost:3100/api/timer/undo-start
# 200 the removed Entry, note included · 409 conflict
```

With `taskId`, only `note` can be added: title, ticket and project come from the task. A subtask is
titled "Login: Form validation" and uses its parent's ticket when it has none. A `todo` task, and its
`todo` parent, move to `in_progress`.

Only your last entry can be resumed, and only while no timer runs.

`undo-start` takes back a start: it removes the running entry, lets the one it stopped run on and
restores the statuses in `changed`, all or nothing. After a `409` the new timer still runs.

### Title suggestions

```sh
curl 'http://localhost:3100/api/titles?q=fix'
# 200 [{"title":"Fix retry","ticket":"BSK-412"}]
```

Distinct title and ticket pairs, most recently used first, at most 20.

### Day totals

```sh
curl 'http://localhost:3100/api/days?from=2026-12-01&to=2026-12-31'
# 200 [{"date":"2026-12-16","minutes":100,"clients":[{"clientId":"…","minutes":85},{"clientId":null,"minutes":15}]}]
```

Only days with entries. The running entry counts up to now. `clients` splits the total;
`clientId` is `null` for hours without a client.

### Days off

```sh
curl 'http://localhost:3100/api/days-off?from=2026-12-01&to=2026-12-31'
# 200 [{"date":"2026-12-25","reason":"Christmas"}]

curl -X PUT -H 'content-type: application/json' \
  -d '{"reason":"Christmas"}' http://localhost:3100/api/days-off/2026-12-25
# 200 {"date":"2026-12-25","reason":"Christmas"}

curl -X DELETE http://localhost:3100/api/days-off/2026-12-25
# 204 · 404 when the date isn't marked
```

A day off is a whole date without a target; one date per request. `reason` is optional, at
most 100 characters, and the client sees it in the report. `PUT` on a marked date replaces
its reason. Entries on a day off still count.

### CSV report

```sh
curl -OJ 'http://localhost:3100/api/reports/entries.csv?from=2026-12-01&to=2026-12-31'
# 200 text/csv, saved as jejak-2026-12-01-to-2026-12-31.csv
```

```csv
Date,Start,End,Ticket,Task,Notes,Duration,Minutes
2026-12-16,09:15,10:40,BSK-412,Fix retry,"Idempotency key, tests",1:25,85
```

A `Project` column is added at the end when the entries belong to several projects, and a `Person`
column with `person=all`.

Finished entries only (no rows for days off), in the user's timezone. Text starting with `=`, `+`, `-` or `@` gets a
leading `'` so spreadsheets don't run it as a formula.
