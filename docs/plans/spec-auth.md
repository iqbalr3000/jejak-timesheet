---
status: built
updated: 2026-12-31
related: [overview.md, roadmap.md, spec-foundation.md, spec-projects.md, spec-tasks.md, spec-task-manager.md]
---

# Spec — login and team

> The screens use the current theme. The new theme in `spec-task-manager.md` replaces it for the
> whole app in milestone 8.

Built in stages, with a commit after each: (1) accounts, sessions and the public address,
(2) team, tokens and `docs/API.md`, (3) screens, (4) `log-time` and the production rollout.
Don't deploy before stage 4: without the screens nobody can sign in from the browser.

## Goal

Several people can use one Jejak install, each with their own login and timesheet. The first
account takes over the hours that already exist. An install can be opened to a team through a
public address, and stays local until someone sets one.

Built first, before `spec-projects.md` and `spec-tasks.md`.

## Decisions

| Topic | Decision | Why |
|---|---|---|
| Order | Login and team, then projects and the report, then tasks and the board. | Access rules exist before the features that need them, and assignees are real accounts from the start. |
| Install model | One install serves one team, like Metabase and jangka. | No data separation between companies to build. A SaaS version would need that work later. |
| Login | Email and password, always required, also for a single user. | One mode is safer than two. A 30-day session keeps it out of the way. |
| Existing data | The first account becomes the owner of the existing user row, with its entries, days off and settings. | The volume holds real hours (65 entries on 2026-12-31). Keeping the row means no entry changes. |
| Onboarding | The owner creates a single-use link and sends it themselves. The same mechanism resets passwords. | No email server to run. Same pattern as jangka. |
| Roles | Owner and member, one owner per install. The owner invites and deactivates people and manages projects and statuses. Members work with tasks. | Two roles cover the need. |
| Hours | A member sees only their own hours. The owner sees everyone's. | Hours are personal; the owner needs them for reports. |
| Leaving | A deactivated account can't sign in. Its hours and tasks stay. | Reports for past months must not change. |
| Network | Closed by default. A public address setting opens it, and requires HTTPS. | Login alone doesn't help a team if the app refuses every address except localhost. |
| Scripts | The API accepts a personal token, created in Settings. | The `log-time` skill has no browser session. |
| Auth details | Taken from jangka's `spec-auth.md`: argon2id through `node:crypto`, hashed session and invite tokens, rolling sessions, 12-character minimum password, 7-day links, 10 login attempts per 15 minutes. | Already built and tested by the same author. |

## Flow

```mermaid
flowchart LR
  B[Browser] -->|session cookie| M[Auth middleware]
  S[Scripts, log-time] -->|Bearer token| M
  M -->|userId, role| R[Existing routes] --> D[(Postgres)]
  M -->|no valid session| E[401 unauthorized]
```

1. First start after the update: no account has a password → every page leads to `/setup` →
   the user enters the setup code, name, email and password → the oldest user row becomes the
   owner, or a new row is created on an empty database → signed in. **(new)**
2. Sign in: `/login` → `POST /api/auth/login` → session cookie → the page they wanted. **(new)**
3. Invite: owner opens Team → enters an email → copies the link → the invitee opens it, sets a
   name and password → signed in as a member. **(new)**
4. Forgotten password: owner creates a reset link for that person → they set a new password →
   their other sessions end. **(new)**
5. Token: Settings → "Create token" → shown once → stored for `log-time`. **(new)**
6. Every other request keeps its behavior. `userId` now comes from the session or token
   instead of the oldest user. **(changed)**

## Data model

Migration `0002`, additive only. The old image keeps working on the migrated database.

`users`, new columns:

| Column | Type | Rule |
|---|---|---|
| `email` | `text` null | unique, check lowercase; null only before setup |
| `password_hash` | `text` null | argon2id PHC string; null only before setup |
| `role` | `text` not null | default `'member'`, check in (`owner`, `member`); the migration sets the oldest row to `owner`; partial unique index allows one owner |
| `is_active` | `boolean` not null | default `true` |

New tables:

- `sessions`: `token_hash` pk, `user_id` fk cascade, `expires_at`, `extended_at`, `created_at`.
- `invites`: `id`, `kind` (`invite`, `password_reset`), `email`, `user_id` null, `token_hash`
  unique, `created_by`, `expires_at`, `used_at` null, `created_at`.
- `api_tokens`: `id`, `user_id` fk cascade, `name` (1–100), `token_hash` unique,
  `last_used_at` null, `created_at`.

Setup is complete when any user has a password. Users are never deleted, only deactivated.
Volume: tens of users, a few sessions and tokens each.

## API

New error codes in `packages/shared/src/errors.ts:3`: `unauthorized` (401),
`invalid_credentials` (401), `forbidden` (403), `invalid_setup_code` (403), `conflict` (409),
`setup_required` (409), `setup_completed` (409), `invite_invalid` (410), `rate_limited` (429).

| Endpoint | Who | Behavior |
|---|---|---|
| `GET /api/setup` | anyone | `{ completed }` |
| `POST /api/setup` `{ code, name, email, password }` | anyone | In one transaction under an advisory lock: claim the oldest user row or create one, set owner. `201` with session. Second call → `409 setup_completed` |
| `POST /api/auth/login` `{ email, password }` | anyone | Unknown email, wrong password and inactive account give the same `401 invalid_credentials`. Limit per IP and email → `429` |
| `POST /api/auth/logout` | signed in | Ends this session, `204` |
| `GET /api/invites/:token` | anyone | `{ kind, email, name }` or `410 invite_invalid` |
| `POST /api/invites/:token/accept` `{ name?, password }` | anyone | Creates the member or sets the password, ends that user's old sessions, signs in |
| `GET /api/people` | signed in | `[{ id, name, isActive }]`; the owner also gets `email` and `role` |
| `POST /api/team/invites` `{ email }`, `GET /api/team/invites`, `DELETE /api/team/invites/:id` | owner | Create (link returned once; existing email → `409`), list pending, revoke |
| `POST /api/team/people/:id/reset-link` | owner | New link; earlier unused reset links stop working |
| `PATCH /api/team/people/:id` `{ isActive }` | owner | Deactivating ends all sessions and disables tokens. Deactivating yourself → `409` |
| `GET /api/tokens`, `POST /api/tokens` `{ name }`, `DELETE /api/tokens/:id` | signed in | Own tokens only; the value is returned once |

- `GET /api/me` adds `email` and `role`. `PATCH /api/me` keeps its current fields.
- Until setup is complete, everything except `/api/health` and `/api/setup` returns
  `409 setup_required`.
- Tokens can't call `/api/auth`, `/api/team` or `/api/tokens` (`403`), so a leaked token can't
  create accounts or more tokens.
- Cookie `jejak_session`: `HttpOnly`, `SameSite=Lax`, `Secure` on HTTPS.
- Passwords, hashes and tokens never appear in logs. The setup code is the only exception.

**Public address.** New variable `PUBLIC_URL`, default `http://localhost:3100`, passed through
`docker-compose.yml`. An address other than localhost must be `https://`, or the app refuses to
start and names the variable. `Host` must match that address or localhost (the health check
uses it); `Origin`, when sent, must match that address, or any localhost origin while the app is
local. Everything else keeps getting `404`. The compose port stays on `127.0.0.1`; a reverse
proxy on the same machine terminates TLS.

With a public address, the login limit takes the caller's IP from the last `X-Forwarded-For`
entry, the one the proxy adds. Without that everyone shares the proxy's IP, and an outsider could
lock the owner out by failing on purpose. Locally the header is ignored, since anyone can send it.

## UI

- `/setup`: code, name, email, password. States that existing hours will belong to this account.
- `/login`: email, password, one error message above the form.
- `/invite/:token`: name and password, or only the password for a reset. An invalid link says to
  ask the owner for a new one.
- `/team`, owner only: people with status and role, invite dialog with Copy, pending invites
  with Revoke, reset link, Deactivate and Reactivate.
- Settings: account email, "API tokens" section, Sign out.
- A `401` during use leads to `/login` and back to the same page after signing in.

## Code locations

- `apps/api/src/lib/current-user.ts` and `getDefaultUserId` in `apps/api/src/services/users.ts`:
  replaced by session and token lookup. `AppEnv` (`apps/api/src/types.ts:6`) gains the role.
- `ensureDefaultUser` (called in `apps/api/src/main.ts`): removed; `/setup` creates the user.
- `apps/api/src/lib/local-only.ts`: becomes the `PUBLIC_URL` check, `address-guard.ts`.
- `packages/shared/src/env.ts`: `PUBLIC_URL`.
- `apps/web/src/routes/__root.tsx:24`: the app shell moves to a signed-in layout.
- `apps/api/test/helpers.ts`: tests sign in; `createOtherUser` becomes a real member.
- `.claude/skills/log-time/SKILL.md`: reads the token from `~/.config/jejak/token`; a `401`
  tells the user to create one. `docs/API.md`: login, tokens, new errors.

## Tests

| Test | Proves | Level |
|---|---|---|
| Password hash, tokens | round trip, wrong password, malformed hash | unit |
| `PUBLIC_URL` | default accepted, public `http://` rejected | unit |
| Setup on a database with entries | same user id, every entry still there and readable | integration |
| Setup on an empty database, two concurrent calls, wrong code | one owner, one `201`, `403` | integration |
| Login, expiry, logout, rate limit, inactive account | sessions behave as specified | integration |
| Invite and reset | single use, expiry, revoke, old sessions end | integration |
| Two people | neither sees nor changes the other's entries, timer, days off or settings | integration |
| Member on `/api/team`, token on `/api/team` | `403` | integration |
| `Host` and `Origin` | foreign values get `404`, locally and with a public address | integration |

Run with `pnpm test`. The user tests the screens manually.

## Production rollout

As in `spec-days-off.md`: record the entry count and minutes per day, `pnpm backup`, rehearse
the migration and setup on a restored copy, compare, tag the old image, then
`docker compose up -d --no-deps app` and compare again. Never `down -v`. Then the user creates
the first account and a token for `log-time`; the skill doesn't work in between.

Rollback: start the old image. It ignores the new columns and tables. `pnpm restore` also takes a
backup from before the update: it restores into a new database, swaps it in only when that
worked, and the app migrates it on start. The replaced data is kept until the user removes it.

## Acceptance

1. After the update and setup, the entry count and minutes per day match the recorded values.
2. Without signing in, no endpoint returns hours, people or settings.
3. An invited person signs in, tracks time, and sees none of the owner's hours.
4. With default settings, another device on the network can't open the app.
5. `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` pass.

## Out of scope

- SSO and email delivery: links cover a small team.
- Transferring ownership and more roles: not needed yet.
- Published image, install guide, MIT license: the public release, after tasks.

## Settled on 2026-12-31

1. A setup code, printed in the app log, is required to create the first account. Every start
   prints a new one until setup is complete.
2. An owner who forgot their password runs a command in the container that prints a reset link.
3. Deactivating someone stops their running timer. Their reset links stop working, and an inactive
   account can't use one. A running timer can't be moved to start in the future; if one exists
   anyway, deactivating deletes it, since no time has passed on it.
4. A new invite to the same email cancels the earlier unused one.
5. A reset link for an inactive account is refused with `409`; reactivate the person first.
6. API tokens work again when their owner is reactivated. Sessions don't.
7. A password reset ends sessions but leaves API tokens working, so scripts keep running. The
   reset screen reminds the person to check their tokens, in case someone else created one.
