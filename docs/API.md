# Jejak API

Base URL: `http://localhost:3100/api`, or `<PUBLIC_URL>/api` on an install with a public
address. Start the app with `docker compose up -d`.

## Signing in

Scripts send a personal token, created in Settings (`POST /tokens`), with every request:

```sh
curl -H "Authorization: Bearer $JEJAK_TOKEN" http://localhost:3100/api/me
```

A token acts as the person who created it and reaches only their hours. It can't call
`/auth/logout`, `/team` or `/tokens` (`403`). The examples below leave the header out.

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
| 409 | `conflict` | The email already has an account, deactivating yourself, or a reset link for an inactive account |
| 409 | `setup_required` | No account exists yet |
| 409 | `setup_completed` | Setup was already done |
| 410 | `invite_invalid` | The invite or reset link is unknown, used, revoked or expired |
| 413 | `payload_too_large` | Body over 64 KB |
| 429 | `rate_limited` | Over 10 login attempts in 15 minutes for one address and email |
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

### Tokens

Your own tokens, with a browser session.

```sh
curl -b cookies.txt -X POST -H 'content-type: application/json' \
  -d '{"name":"log-time"}' http://localhost:3100/api/tokens
# 201 {"id":"…","name":"log-time","createdAt":"…","lastUsedAt":null,"token":"…"}; shown once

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
`endedAt` on the running entry stops it. Neither time of a running entry can be in the future.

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
