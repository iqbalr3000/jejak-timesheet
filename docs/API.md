# Jejak API

Base URL: `http://localhost:3100/api`. Start the app with `docker compose up -d`.

There is no login. The API serves one default user, and only to local callers: a request
whose `Host` isn't `localhost`, `127.0.0.1` or `[::1]`, or whose `Origin` is another site,
gets `404`.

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

## Errors

```json
{ "error": { "code": "overlap", "message": "This overlaps “Fix retry”", "details": { "conflict": { "id": "…", "title": "Fix retry", "startedAt": "2026-12-16T02:15:00.000Z", "endedAt": "2026-12-16T03:40:00.000Z" } } } }
```

| Status | `code` | When |
|---|---|---|
| 400 | `validation_failed` | Bad input; `details` lists `{ path, message }` per field |
| 404 | `not_found` | Unknown id, another user's id, or a non-local caller |
| 409 | `overlap` | The entry overlaps another; `details.conflict` names it |
| 409 | `no_running_timer` | `POST /timer/stop` with nothing running |
| 413 | `payload_too_large` | Body over 64 KB |
| 503 | `db_unavailable` | Database down (health check) |

## Entry shape

```json
{ "id": "d5e1d604-6fe2-48a6-b798-6ba3459cb4c8", "title": "Fix retry", "ticket": "BSK-412", "note": "Idempotency key", "startedAt": "2026-12-16T02:15:00.000Z", "endedAt": "2026-12-16T03:40:00.000Z" }
```

`endedAt` is `null` while the timer runs.

## Endpoints

### Health

```sh
curl http://localhost:3100/api/health
# 200 {"ok":true}
```

### Settings

```sh
curl http://localhost:3100/api/me
# 200 {"id":"…","name":"","client":"","dailyTargetMinutes":240,"workDays":[1,2,3,4,5],"timezone":"Asia/Jakarta","theme":"system"}

curl -X PATCH -H 'content-type: application/json' \
  -d '{"name":"Iqbal","client":"Baskit"}' http://localhost:3100/api/me
# 200 full settings
```

`workDays` are ISO weekdays (1 = Monday … 7 = Sunday). `dailyTargetMinutes` is 30–1440.
`theme` is `system`, `light` or `dark`.

### Entries

```sh
curl 'http://localhost:3100/api/entries?from=2026-12-16&to=2026-12-16'
# 200 [Entry, …] ordered by start, running entry included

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

`POST /entries` needs both `startedAt` and `endedAt`; running entries come only from the
timer. `PATCH` takes any of `title`, `ticket`, `note`, `startedAt`, `endedAt`; setting
`endedAt` on the running entry stops it (not in the future).

### Timer

```sh
curl http://localhost:3100/api/timer
# 200 Entry or null

curl -X POST -H 'content-type: application/json' \
  -d '{"title":"Review PR","ticket":"BSK-415"}' http://localhost:3100/api/timer/start
# 201 {"stopped": Entry | null, "started": Entry}

curl -X POST -H 'content-type: application/json' -d '{}' http://localhost:3100/api/timer/stop
# 200 Entry · 409 no_running_timer

curl -X POST -H 'content-type: application/json' \
  -d '{"endedAt":"2026-12-16T17:00:00+07:00"}' http://localhost:3100/api/timer/stop
# 200 Entry; endedAt must be after the start and not in the future
```

### Title suggestions

```sh
curl 'http://localhost:3100/api/titles?q=fix'
# 200 [{"title":"Fix retry","ticket":"BSK-412"}]
```

Distinct title and ticket pairs, most recently used first, at most 20.

### Day totals

```sh
curl 'http://localhost:3100/api/days?from=2026-12-01&to=2026-12-31'
# 200 [{"date":"2026-12-16","minutes":100}]
```

Only days with entries. The running entry counts up to now.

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

Finished entries only (no rows for days off), in the user's timezone. Text starting with `=`, `+`, `-` or `@` gets a
leading `'` so spreadsheets don't run it as a formula.
