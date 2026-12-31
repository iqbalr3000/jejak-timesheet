# Jejak — Overview

A personal timesheet for a freelancer working a fixed number of hours a day for a client.
Start and stop a timer per task with a ticket and a note, see tracked hours against a daily
target on a month calendar, and export a timesheet (CSV, or PDF via print) for a date
range. It runs with Docker, locally or on a public address. People sign in with their own account;
an owner invites members, and every row is scoped by `user_id`.

Direction agreed on 2026-12-31: an open source, self-hosted task manager and timesheet for a
team, one install per team (milestones 6–12 in the roadmap).

## Stack

- Language / framework: TypeScript; `apps/api` Hono, `apps/web` Vite + React + TanStack
  Router/Query + Tailwind v4.
- Data: Postgres 18 via Drizzle (`pg` driver), migrations on boot.
- Package manager / runtime: pnpm + turbo monorepo, Node 24; Biome, Vitest.
- Run: one Docker image plus Postgres via docker compose, app on `127.0.0.1:3100`.

## Documents

- Per-feature specs: `docs/plans/spec-<feature>.md`
  - `spec-foundation.md`: monorepo, Docker, default user, settings, theme, backup
  - `spec-tracking.md`: entries, timer, Today page, calendar
  - `spec-report.md`: report page, CSV, PDF via print
  - `spec-claude-input.md`: `docs/API.md` and the `log-time` skill
  - `spec-days-off.md`: days off, report without hours per ticket, production rollout
  - `spec-auth.md`: login, team, roles, public address, API tokens
  - `spec-look.md`: theme, sidebar, timer bar and notes from the chosen prototype
  - `spec-projects.md`: projects and clients, report per client or project
  - `spec-tasks.md`: tasks, subtasks, board, list, My work, search, timer from a task
  - `spec-limits.md`: daily limits per person and client, Time tab, hours and reports per person
  - `spec-comments.md`: comments, task history and Inbox
  - `spec-claude.md`: the `jejak` skill, which replaces `log-time`
  - `spec-task-manager.md`: the direction behind these steps
- Status and log: `docs/plans/roadmap.md`
- Prototype for the task manager, chosen on 2026-12-31:
  https://claude.ai/artifact/3FW3F1mq4gBw53arVmQFpc
- Prototype of the current app: https://claude.ai/artifact/6B3YoMBxYZVpsHAioCWtE1
