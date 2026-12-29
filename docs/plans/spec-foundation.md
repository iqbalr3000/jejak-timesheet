---
status: built
updated: 2026-12-16
related: [overview.md, roadmap.md, spec-tracking.md, spec-report.md, spec-claude-input.md]
---

# Spec — foundation

## Goal

The skeleton every other Jejak feature builds on. `docker compose up` starts the app and
Postgres on the user's laptop, the API resolves a single default user without login, and
the user can edit their settings (name, client, daily target, work days, timezone, theme).
Data can be backed up and restored with one command each.

## Decisions

| Topic | Decision | Why |
|---|---|---|
| Platform | Web app + backend + Postgres, shipped as one Docker image plus Postgres via docker compose, run locally. No hosting yet. | Leaves a path to SaaS later without rebuilding. |
| Stack | Same as jangka: pnpm + turbo monorepo, Node 24, `apps/api` (Hono + Drizzle, `pg` driver), `apps/web` (Vite + React + TanStack Router/Query + Tailwind v4), `packages/db`, `packages/shared` (Zod schemas, pure logic), Biome, Vitest, `tsx` in dev and `tsup` for the prod bundle. No worker app. | The user already runs and maintains this setup for jangka, so there is nothing new to learn. No background jobs are needed. |
| Tooling details | Copied from jangka `docs/plans/spec-foundation.md`: strict `tsconfig.base.json`, Biome rules (`noExplicitAny: error`), migrations auto-run on boot under an advisory lock, `pino` logger, internal packages ship TS source. | One proven setup instead of re-deciding each item. |
| Ports | App `3100`, dev Postgres `5433`, test Postgres `54339`. | jangka already uses `3000` and `5432`; both apps must run side by side. |
| Network exposure | Compose publishes the app as `127.0.0.1:3100:3100`. Postgres is not published in the prod compose. | There is no login, so the app must not be reachable from the LAN. |
| Local-only requests | The API answers `404` when `Host` isn't `localhost`, `127.0.0.1` or `[::1]`, or when an `Origin` header names another site. | The loopback bind doesn't stop a web page in the user's browser from calling `localhost:3100` (CSRF) or reaching it through DNS rebinding. Without login, this check is the guard. |
| SaaS readiness | No login. A `users` table with one default user created on boot; every owned row carries `user_id` and every query is scoped by it. | Near-zero cost now. It removes the expensive backfill and query rewrite if Jejak becomes SaaS. Auth is a backlog item. |
| Settings | Settings live on the `users` row: `name`, `client`, `daily_target_minutes` (default 240), `work_days` (default Mon–Fri), `timezone` (default `Asia/Jakarta`), `theme` (default `system`). | Per-user from day one, since the contract can change and SaaS users differ. |
| Theme | Light and dark. `theme`: `system` (follows the OS) / `light` / `dark`, applied as `data-theme` on `<html>`. | Small cost; lets the user keep light mode when the OS is dark. |
| Fonts | Bundled with `@fontsource-variable/inter` and `@fontsource-variable/space-grotesk`. No Google Fonts. | The app works offline and makes no outbound calls, like jangka. |
| Backup | `pnpm backup` runs `pg_dump -Fc` inside the Postgres container into `./backups/jejak-<YYYY-MM-DD-HHmm>.dump` on the host. `pnpm restore <file>` restores it with `pg_restore --clean --if-exists`. `backups/` is gitignored. Manual, no scheduler. | Billing data lives in a Docker volume that `docker compose down -v` deletes without warning. A full dump also restores settings, which CSV can't. A scheduled backup can call the same script later. |
| Name | Jejak ("trace, footprint"). Folder and repo `jejak-timesheet`, compose project `jejak`, packages `@jejak/*`. | Fits time tracking plus work notes, short, and matches the user's other project names. |

## Flow

1. User runs `docker compose up -d` → Postgres starts → app container boots → migrations
   run under an advisory lock → if `users` is empty, insert the default user → Hono serves
   `/api/*` and the SPA on `127.0.0.1:3100`. **(new)**
2. Every API request → `currentUser` middleware loads the single user and sets
   `c.var.userId` → handlers scope every query by it. **(new)**
3. User opens Settings → `GET /api/me` → edits → `PATCH /api/me` → `200` with the updated
   settings → the web app applies `theme` to `<html data-theme>` at once. **(new)**
4. User runs `pnpm backup` → `docker compose exec -T postgres pg_dump -Fc` → file in
   `./backups/` → the script prints the path and size. **(new)**
5. User runs `pnpm restore backups/<file>.dump` → the script asks for `y` confirmation →
   `pg_restore --clean --if-exists` → prints done. **(new)**

## Data model

`users`

| Column | Type | Rule |
|---|---|---|
| `id` | `uuid` pk | generated |
| `name` | `text` not null | default `''`, max 100 |
| `client` | `text` not null | default `''`, max 100 |
| `daily_target_minutes` | `integer` not null | default `240`, check `30..1440` |
| `work_days` | `smallint[]` not null | default `{1,2,3,4,5}`, ISO weekday (1 = Mon … 7 = Sun), values `1..7`, unique |
| `timezone` | `text` not null | default `'Asia/Jakarta'`, validated as an IANA zone in the API |
| `theme` | `text` not null | default `'system'`, check in (`system`, `light`, `dark`) |
| `created_at`, `updated_at` | `timestamptz` not null | default `now()` |

The migration enables the `btree_gist` extension, which `spec-tracking.md` needs.

Expected volume: one row.

## API

Errors everywhere use `{ "error": { "code": string, "message": string, "details"?: unknown } }`.
Request bodies are validated with Zod schemas from `packages/shared`. Body limit 64 KB.
No auth. Access control is the `127.0.0.1` bind plus the local-only `Host`/`Origin`
check (`404` otherwise). Unknown body fields are rejected (`400`).

- `GET /api/health` → `200 { "ok": true }` once the DB answers, `503 db_unavailable`
  otherwise.
- `GET /api/me` → `200 { id, name, client, dailyTargetMinutes, workDays, timezone, theme }`.
- `PATCH /api/me` → partial body with the same fields except `id` → `200` full settings.
  `400 validation_failed` names the bad field: target outside `30..1440`, an unknown timezone,
  an empty or out-of-range `workDays` value, an unknown theme.

## UI

App shell, shared by all screens:

- Top bar: logo "jejak" (two footprint ovals) and nav links Today, Calendar, Report,
  Settings. The current page is marked with `aria-current="page"`. When a timer runs and
  the user is not on today's page, a pill on the right shows the elapsed time and title
  and links to Today. On phones the nav wraps and the bar is not sticky.
- Style: white ground, slate ink `#0f172a`, one green accent. Inter for body, Space Grotesk for
  headings and the timer, tabular numbers for times and durations. Radius 10px on cards
  and 8px on controls. Status is never shown by color alone.
- Tailwind v4 `@theme` tokens, light / dark:
  palette "Slate + calm green" (one cool slate neutral family, muted emerald accent),
  chosen from https://claude.ai/artifact/VQfLk2dviCtcz3wAHC7oU7:
  `bg #ffffff / #1b1f24`, `surface #f4f6f8 / #242a31`, `line #e2e6ea / #39414a`
  (dividers, cards), `field-line #8b95a1 / #6f7a86` (input borders, ≥3:1),
  `placeholder #7a8593 / #8794a1`, `ink #0f172a / #e8edf2`, `muted #526070 / #a8b3bf`,
  `accent #0f7a55 / #4cc79a`, `on-accent #ffffff / #08251a`,
  `accent-soft #e6f4ee / #1c3b31`, `selected #334155 / #cbd5e1`,
  `on-selected #ffffff / #1b1f24` (pressed segmented buttons and toasts: soft slate
  instead of black), `warn #8a5300 / #f0b453`, `warn-soft #fff4e0 / #3a2f19`,
  `danger #b42318 / #ff8a80`, `danger-soft #fdecea / #402421`. Every text pair ≥4.5:1.
- Size: root font size 15px from 640px wide, 16px below, so every rem-based size is about
  6% smaller on desktop. Controls are 44px tall on phones and about 41px on desktop.
- Spacing: pages start 32–40px below the top bar, sections are 32–40px apart, cards have
  20px padding, entry rows 16px vertical padding. Print always uses the light tokens,
  whatever the theme.

Settings page (one column, max 560px):

- Fields: Your name (hint "Shown on the report header."), Client, Daily target in hours
  (number, step 0.25, stored as minutes), Work days (seven toggle buttons Mon–Sun with
  `aria-pressed`, hint "Days off have no target; hours on them still count."), Timezone
  (select), Theme (segmented System / Light / Dark, no helper text).
- Theme applies and saves as soon as it is clicked; the choice is also cached in
  `localStorage` (`jejak.theme`) so it paints before the app loads. "Save settings" shows "Saving…" while pending
  and "Saved" with a check after. Validation errors sit under their field, keep the
  input, and are announced (`role="alert"`, linked with `aria-describedby`).

Prototype (agreed 2026-12-16): https://claude.ai/artifact/6B3YoMBxYZVpsHAioCWtE1. The build
follows this spec and the codebase, not the prototype's markup.

## Tests

- Unit (`packages/shared`): settings schema accepts valid input and rejects target
  outside `30..1440`, unknown timezone, empty `workDays`, unknown theme.
- Integration (api + test DB): boot on an empty DB creates exactly one user and a second
  boot creates none; `GET /api/me` returns defaults; `PATCH /api/me` persists and returns
  the update; invalid fields return `400` with the field named.
- Manual: Settings page, theme switching in both OS appearances, `pnpm backup` then
  `pnpm restore` round-trip on real data.

## Acceptance

1. `docker compose up -d` on a clean machine serves the app at `http://localhost:3100`;
   `curl http://<LAN-IP>:3100` from another device fails.
2. The DB holds one user after first boot and still one after a restart.
3. Settings edits survive a container restart; the theme choice wins over the OS setting.
4. `pnpm backup` writes a dump; after `docker compose down -v && docker compose up -d`,
   `pnpm restore <dump>` brings back all users and entries.
5. `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` pass.

## Out of scope

Login and multi-user (backlog: Auth), scheduled backups (backlog), hosting, CI.
