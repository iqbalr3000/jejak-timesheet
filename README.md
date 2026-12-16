# Jejak

A personal timesheet: start and stop a timer per task with a ticket and a note, see tracked
hours against a daily target on a month calendar, and export a timesheet as CSV or PDF.

## Run

```sh
docker compose up -d --build
```

Open http://localhost:3100. The app only listens on this machine and has no login.

## Back up and restore

```sh
pnpm backup                              # writes backups/jejak-<date>.dump
pnpm restore backups/jejak-<date>.dump   # replaces all data, asks first
```

`docker compose down -v` deletes the database volume. Back up first.

## Develop

```sh
pnpm install
cp .env.example .env
pnpm db:dev:up      # Postgres on 5433
pnpm dev            # API on 3100, web on 5173 (proxies /api)
```

Checks:

```sh
pnpm test:db:up     # test Postgres on 54339
pnpm test           # unit + integration tests (needs TEST_DATABASE_URL from .env)
pnpm typecheck
pnpm lint
pnpm build
```

## Docs

- API for scripts and Claude: `docs/API.md`
- Specs and roadmap: `docs/plans/`
- Claude Code skill for logging time: `.claude/skills/log-time/SKILL.md`
