<div align="center">

<img src="apps/web/public/favicon.svg" width="72" alt="" />

# Jejak Timesheet

A self-hosted timesheet and task board for freelancers and small teams. Plan tasks, track time on
them, check it against a daily limit per client, and send your client a clean report.

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232A?logo=react&logoColor=61DAFB)
![Hono](https://img.shields.io/badge/Hono-E36002?logo=hono&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL_18-4169E1?logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white)

<img src="docs/images/board.png" width="800" alt="Project board with tasks in four columns, each with its due date, labels, time spent and a button that starts the timer" />

</div>

*Jejak* is Indonesian for "trace" or "footprint". The app runs on your own machine with
Docker. Everyone signs in with their own account, and until you set a public address it only
answers requests from that machine.

## Features

- **Timer:** one timer at a time, with an optional ticket and a note. Start or stop it on the
  Day page, or from a bar at the bottom of the others. Starting another task stops the current one.
- **Notes with links:** pull requests and issues show as short links, such as `shop-api #301`.
- **Manual entries:** add or edit time afterwards. The database rejects overlapping entries,
  so no hour is billed twice.
- **Forgotten timer:** a banner appears when a timer has run for 4 hours or since an earlier
  day, and lets you pick the real end time.
- **Calendar:** hours per day against your daily limits, for the whole month.
- **Days off:** mark a holiday or leave with a reason. The day loses its target and the
  report explains the gap.
- **Projects and clients:** put hours in a project, and give a client one or more projects.
- **Tasks:** a board and a list per project, with subtasks, assignees, due dates, priorities and
  labels. My work lists what is assigned to you, and any task can start the timer.
- **Report:** pick a date range and a client or project, then download it as CSV or save it as
  PDF.
- **Comments and Inbox:** talk about a task on the task, mention people with `@`, and see its
  history. The Inbox collects mentions, comments and changes to your tasks.
- **Daily limits:** agree on hours per person and client. Going over is shown, and the timer keeps
  running.
- **Team:** invite people with a link. Members see only their own hours; the owner sees who worked
  on what in each project.
- **Claude Code skill:** create and split tasks, move them, log time, or draft entries from git
  commits by asking Claude.
- **Light and dark themes**, following the system by default.

| Day | Calendar | Report |
|---|---|---|
| <img src="docs/images/day.png" alt="A day's entries with their projects and notes, and the daily limit of one client" /> | <img src="docs/images/calendar.png" alt="Month calendar with hours per day, clients over their limit, and days off" /> | <img src="docs/images/report.png" alt="Report with entries grouped by day, and choices for client, project and person" /> |

<sub>The screenshots use made-up data.</sub>

## Quick start

You need Docker.

```sh
git clone https://github.com/iqbalr3000/jejak-timesheet.git
cd jejak-timesheet
docker compose up -d --build
docker compose logs app     # shows the setup code
```

Open http://localhost:3100 and create the first account with the setup code. It becomes the
owner. Then set your daily target, work days, and timezone in **Settings**, and add your client
with **New project** in the sidebar.

If you lose the owner's password, print a reset link:

```sh
docker compose exec app node apps/api/dist/owner-reset-link.js
```

## Open it to a team

Jejak needs a domain with HTTPS. Run a reverse proxy, such as Caddy, on the same machine and let
it forward to `127.0.0.1:3100`. It must pass on the original `Host` and add the caller's address
to `X-Forwarded-For`. Then set the address in `.env` next to `docker-compose.yml` and restart the
app:

```sh
PUBLIC_URL=https://jejak.example.com
```

```sh
docker compose up -d --no-deps app
```

Invite people from the **Team** page. Jejak doesn't send email, so you send the link yourself.

## Use it from Claude Code

1. In Jejak, open **Settings**, choose **Create token** and name it "Claude". Others see that name
   next to the changes it makes.
2. Copy the token and save it:

   ```sh
   mkdir -p ~/.config/jejak && (umask 077; pbpaste > ~/.config/jejak/token)
   ```

3. If Jejak runs on another machine, save its address too:

   ```sh
   echo https://jejak.example.com > ~/.config/jejak/url
   ```

4. To use it from any folder, link the skill. Run this in the Jejak folder:

   ```sh
   mkdir -p ~/.claude/skills && ln -s "$PWD/.claude/skills/jejak" ~/.claude/skills/jejak
   ```

Then ask, for example, "split SHOP-12 into subtasks", "start on SHOP-12" or "fill my timesheet from
today's commits". Claude shows you the change first when it is about hours, several tasks or
deleting.

## Update

Your hours live in the `jejak_pgdata` Docker volume. Back up, then rebuild and replace only the
app; database migrations run when it starts.

```sh
pnpm backup
git pull
docker compose build app
docker compose up -d --no-deps app
```

Coming from a version without login: the first account you create takes over the hours that are
already there.

> [!WARNING]
> `docker compose down -v` deletes the volume and every entry in it.

## Back up and restore

```sh
pnpm backup                              # writes backups/jejak-<date>.dump
pnpm restore backups/jejak-<date>.dump   # replaces all data, asks first
```

`backups/` is not in git, so copy the files somewhere outside this machine.

Restoring stops the app for a moment and replaces everything, accounts included. It shows how many
entries you have now and how many the backup holds before it asks. The replaced data is kept until
you remove it with the command shown at the end. If the backup can't be read, nothing changes.

A backup from an older version works too: the app migrates it when it starts. A backup from a newer
version needs that newer version.

## How it works

```mermaid
flowchart LR
  B[Browser] --> A
  C[Claude Code or scripts] -->|REST API| A
  subgraph Docker
    A[Hono app<br/>127.0.0.1:3100] --> D[(PostgreSQL 18)]
  end
```

One container serves both the web app and the API.

| Path | What it holds |
|---|---|
| `apps/api` | Hono API; also serves the built web app |
| `apps/web` | React, TanStack Router and Query, Tailwind CSS |
| `packages/db` | Drizzle schema and migrations |
| `packages/shared` | Zod schemas, time and report logic used by both apps |

## Develop

You need Node 24.7 or newer, pnpm, and Docker.

```sh
pnpm install
cp .env.example .env
pnpm db:dev:up      # Postgres on 5433
pnpm dev            # API on 3100, web on 5173 (proxies /api); prints the setup code
```

The development API also uses port 3100. Stop the Docker app first with
`docker compose stop app`.

```sh
pnpm test:db:up     # test Postgres on 54339
pnpm test           # unit + integration tests (needs TEST_DATABASE_URL from .env)
pnpm typecheck
pnpm lint
pnpm build
```

## Docs

- [API reference](docs/API.md) for scripts and Claude
- [Overview](docs/plans/overview.md), [roadmap](docs/plans/roadmap.md), and specs in
  [`docs/plans`](docs/plans)
- [`jejak` skill](.claude/skills/jejak/SKILL.md) for Claude Code
