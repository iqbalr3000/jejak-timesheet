---
status: built
updated: 2026-12-16
related: [overview.md, roadmap.md, spec-tracking.md, spec-report.md]
---

# Spec — Claude input

## Goal

Let the user ask Claude Code to fill in their timesheet while the app runs locally: log
time, start or stop the timer, read a day, or draft entries from the day's git commits.
Claude uses the same REST API as the UI, so every rule (overlap, one running timer, ticket
format) applies the same way.

## Decisions

| Topic | Decision | Why |
|---|---|---|
| Channel | Claude Code calls the REST API with `curl`, guided by `docs/API.md` and a project skill `log-time`. | No new code beyond docs and a skill; the endpoints exist for the UI. |
| MCP server | Not now (backlog). | Only pays off for input from Claude Desktop or a phone. |
| Approval | The skill always shows the entries it will create, change or delete, as a table, and writes only after the user approves that exact list. | Billing data; a wrong entry goes to the client. |
| Validation | No special path: Claude gets the same `400` and `409` responses as the UI and reports them in plain words. | One set of rules for every client. |

## Flow

1. User: "log 09:00–10:30 BSK-412 fix retry, note: …" → skill reads the day with
   `GET /api/entries?from=D&to=D` → shows the proposed entry → user approves →
   `POST /api/entries` → shows the saved entry. **(new)**
2. User: "fill today from my commits in ~/work/baskit-api" → skill runs
   `git log --since=<local midnight> --author=<git user.email> --format=…` in the named
   repos → groups commits into proposed entries (ticket from a key in the branch or commit
   message, title, note from commit subjects; start/end from the user or left for them to
   fill) → user corrects and approves → `POST` each. **(new)**
3. User: "start BSK-415 review" / "stop" → `POST /api/timer/start` or `/api/timer/stop`
   after approval. **(new)**
4. `409 overlap` → skill names the conflicting entry and asks how to adjust; it never
   changes the other entry without approval. **(new)**

## Deliverables

- `docs/API.md`: base URL `http://localhost:3100`, the error shape, every endpoint from
  `spec-foundation.md`, `spec-tracking.md` and `spec-report.md` with a `curl` example and
  a sample response, and the rules a caller must know (half-open ranges, one running
  timer, dates in the user's timezone, ticket format).
- `.claude/skills/log-time/SKILL.md` in the repo:
  - Triggers: "log time", "isi timesheet", "catat jam", "start timer", "stop timer",
    "what did I log today".
  - Steps: check `GET /api/health`; if down, tell the user to run `docker compose up -d`
    and stop. Read the day first. Propose the change as a table (Time, Ticket, Task, Note,
    Duration). Write only after approval. Read back and show the result.
  - Never delete or edit an existing entry unless the user named it.
  - Git drafting reads only the repos the user names.

## Tests

- No automated tests: the skill and docs are prose.
- Manual: with the app running, run each flow above once, including an overlap and the
  app being down, and check the result in the UI.

## Acceptance

1. Each `curl` example in `docs/API.md` works against a fresh `docker compose up` and
   returns the documented shape.
2. Asking Claude to log a block of time produces a proposal, writes nothing before
   approval, and the entry shows on the Today page after.
3. An overlapping request is reported with the conflicting entry's title and times.

## Out of scope

MCP server, Claude Desktop or mobile input, automatic logging without approval.
