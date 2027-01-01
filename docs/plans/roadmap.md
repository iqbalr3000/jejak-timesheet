# Jejak — Roadmap

Status: `todo` → `draft` (being discussed) → `spec` (spec agreed) → `building` → `built`
(review passed) → `done`. The agent moves items up to `built`. **`done` comes only from
the user:** the commit message draft includes it, and the user's "commit" approves it.

## Milestones

| # | Feature | Spec | Status |
|---|---|---|---|
| 1 | Foundation: monorepo, Docker, default user, settings, backup | [spec](spec-foundation.md) | built |
| 2 | Tracking: timer, entries, Today page, calendar | [spec](spec-tracking.md) | built |
| 3 | Report: report page, CSV, PDF via print | [spec](spec-report.md) | built |
| 4 | Claude input: `docs/API.md`, `log-time` skill | [spec](spec-claude-input.md) | built |
| 5 | Days off: mark a date as off, shown on the calendar and in the report | [spec](spec-days-off.md) | done |
| 6 | Login and team: accounts, invites, roles, public address | [spec](spec-auth.md) | built |
| 11 | New look, built before 7: theme, sidebar, timer bar and notes from the chosen prototype | [spec](spec-look.md) | done |
| 7 | Projects and clients: project on entries, report per client or project | [spec](spec-projects.md) | done |
| 8 | Tasks: subtasks, board and list, My work, search, timer from a task | [spec](spec-tasks.md) | done |
| 12 | Limits, built before 9: daily limit per person and client, Time tab, client filter in Calendar, reports per person | [spec](spec-limits.md) | done |
| 9 | Comments, task history and Inbox | [spec](spec-comments.md) | done |
| 10 | Wider Claude input: tasks, subtasks and time, skill `jejak` | [spec](spec-claude.md) | done |

## Releases

| Version | Date | Kind | Notes |
|---|---|---|---|

## Backlog

Not specced or ordered yet; each becomes a feature with its own spec when picked.

| Item | Kind | Notes |
|---|---|---|
| Public release | feature | Published Docker image, install guide, MIT license. After milestone 9 (proposed). |
| Entry categories (Meeting, Review, Support, …) | feature | Only if the client asks for hours per kind of work. |
| MCP server | feature | Wraps the REST API as tools for Claude Desktop/claude.ai. Only if input outside Claude Code is needed. |
| Automatic public holidays | feature | Fill days off from a holiday calendar; needs an outside data source. |
| Week view | feature | Time-axis blocks; drag/resize must respect the overlap rule. |
| Export rounding | feature | Option at export (15/30 min); decide per-row vs per-day rounding. Only if the client asks. |
| Server-side PDF | feature | Headless Chromium like jangka; for PDFs via API or scheduled reports. |
| Scheduled backup | feature | Compose service running the backup script daily, if manual backups get forgotten. |
| Ticket links | feature | A URL template setting (e.g. `https://baskit.atlassian.net/browse/{ticket}`) turns `ticket` into a link. |

## Log

Completed work (as confirmed by the user).

| Date | Item | Notes |
|---|---|---|
| 2026-12-16 | 1–4 built in one go; review fixes | Monorepo, Docker, API (local-only guard, DB-enforced one-running-timer and no-overlap), web (Today, Calendar, Report, Settings), docs/API.md, log-time skill. Review FIX-FIRST → fixed: note carried across task switch, edit rounding times to minutes (409 after switch), dark theme printing light text, stop overwriting a stopped entry, unsaved note lost on stop/switch, Settings field errors, banner re-announcing. Softer dark theme, charcoal `selected` token, more spacing. 116 tests. |
| 2026-12-16 | Re-review SHIP; UI tune | All 8 findings confirmed fixed. Dark mode more readable (bg #202327, brighter text, `field-line` input border ≥3:1, `placeholder` token), spacing trimmed back, 15px root size on desktop. Open from review: running-note autosave can overwrite a note saved elsewhere, print preview dark in Dark theme, field errors not announced. |
| 2026-12-16 | Review W1, W2, W4 fixed | Running note only saves local edits and adopts newer server notes (note-sync + tests); print preview uses explicit light tokens (`paper-light`); field errors use `role="alert"`. Palette comparison for the color redesign: https://claude.ai/artifact/VQfLk2dviCtcz3wAHC7oU7 |
| 2026-12-16 | Palette A applied | Slate neutrals + muted emerald in both themes, print-preview paper and favicon updated; spec tokens updated. |
| 2026-12-29 | 5 days off | Mark a date as a day off with an optional reason; no target on the day page and calendar, own row in the report and PDF, CSV unchanged. "Hours per ticket" removed from the report. Migration `0001_days_off` (new table only), rehearsed on a restored production backup: entries identical. Review SHIP, small findings fixed. Production updated the same day (app container only): 55 entries identical before and after; old image kept as `jejak:pre-days-off`. |
| 2026-12-31 | 6 Login, stage 1 of 4 (not deployed) | First account through a setup code, claiming the existing hours; login, logout, 30-day sessions; every endpoint needs a session; `PUBLIC_URL`. Migration `0002_auth`: columns on `users`, new `sessions`, `invites`, `api_tokens`, indexes on `user_id`. Checked on an old-schema database with sample data. No screens yet, so the web app can't be used until stage 3. Unchecked: a real reverse proxy, production data. |
| 2026-12-31 | 6 Team, stage 2 of 4 (not deployed) | Invite and reset links (7 days, one use), people list, deactivate and reactivate, personal API tokens, a container command that prints the owner's reset link. `docs/API.md` covers all of it. No migration. Unchecked: the command inside the Docker image. |
| 2026-12-31 | 6 Screens, stage 3 of 4 (not deployed) | Setup, login, invite and reset pages; Team page for the owner; API tokens and Sign out in Settings; a lost session leads to login and back to the same page. The signed-in pages moved under a shared layout. `pnpm dev` makes invite links for port 5173. Walked through in headless Chromium, both themes, 360px, and accepted by the user. Unchecked: Safari, Firefox, a screen reader. |
| 2026-12-31 | 6 Review FIX-FIRST, findings fixed (not deployed) | A member could block their own deactivation with a timer in the future; password hashes could reach the log on a failed query; a login or timer start during a reset or deactivation outlived it; restoring an older backup half-failed. Also: simultaneous invites, lock order, sign-out message, missing tests. Old sessions and invites are kept on purpose. README and `log-time` cover login and tokens. Update, rollback and restore rehearsed on a copy of the 65 production entries: identical. Re-review SHIP; its two warnings about `restore.sh` fixed: it refuses files that aren't Jejak backups, shows both entry counts, keeps the replaced data and always starts the app again. Left as is: a misleading message when an account is deactivated right after its reset link is used. |
| 2026-12-31 | 11 New look (not deployed) | The chosen prototype's theme, sidebar, timer bar and Timesheet tabs on every existing page; large notes with short links, long ones folded. The running note lives above the pages, so leaving a page or a failed save no longer loses it. Space Grotesk removed. Review FIX-FIRST, all 15 findings fixed: closing the phone menu pressed the button behind it, notes lost on slow or failing saves, folded sentences, small touch targets, cut addresses. No API or data change. Contrast, 360px, both themes and the PDF checked in Chromium. Tried by the user. New README screenshots with made-up data. Unchecked: Safari, Firefox, a real phone. |
| 2026-12-31 | 7 Projects and clients (not deployed) | Entries can belong to a project, and projects to a client; the first project can take over the existing entries; the report and CSV filter by client or project. Projects are archived, never deleted. Migration `0003_projects`: `clients`, `projects`, `entries.project_id`, indexes. Update and rollback rehearsed on a copy of the 65 production entries: identical. Unchecked: Safari, Firefox, a real phone. |
| 2026-12-31 | 8 Tasks (not deployed) | Board, list, My work (now `/`; Day moved to `/day`), task page and panel, search, new task with subtasks, timer and entries on a task, undo. Migration `0004_tasks`: `tasks`, `entries.task_id`, `projects.next_task_number`, indexes. Migrating a copy of the 65 production entries left them identical. Two reviews FIX-FIRST, all findings fixed; screens and behavior brought closer to the prototype. Walked through in Chromium, 360px too. Third review SHIP, its warnings and nits fixed. Unchecked: Safari, Firefox, a real phone, a screen reader. |
| 2027-01-01 | 7 and 11 review fixes, Iris colors (not deployed) | Review FIX-FIRST, all 16 findings fixed: unsaved running notes survive a reload and a new login, a report link of a vanished client shows no hours, projects with the same name get their short code, the question about existing entries uses a fresh count. New violet-blue palette in both themes, brighter project dots, new README screenshots. No migration. Not re-reviewed. Unchecked: Safari, Firefox, a real phone, a screen reader. |
| 2027-01-01 | 7, 8 and 11 second review fixes (not deployed) | Review FIX-FIRST, all 22 findings fixed: drafts no longer reach another account signed in from a second tab, an old text no longer replaces a newer one, Undo restores what was really replaced, notes are saved in order and also offline, a damaged report link shows no hours. `PATCH /tasks` answers `replaced` and compares texts. Third review: tasks SHIP, the rest FIX-FIRST, 10 of 13 findings fixed: a lost connection no longer replaces the page and its dialogs, and a save whose answer got lost is no conflict. Archiving a project shows its message and Undo again. Last check SHIP, its three small findings fixed. Left as is: slow display of notes that end in thousands of brackets. No migration. Unchecked: Safari, Firefox, a real phone, a screen reader. |
| 2026-12-31 | 12 Limits (not deployed) | Daily limit per person and client, changed on the Team page and valid from that day; Day, Calendar, My work and the timer show what is left or over. Time tab per project for the owner, client filter in Calendar, reports and CSV per person. Migration `0005_limits`: `client_limits`; the owner's daily target is copied when there is exactly one client. Review FIX-FIRST, all findings fixed; re-review SHIP, its nits fixed. Left as is: Undo doesn't bring back a later-dated limit after a move west. Unchecked: Safari, Firefox, a real phone, a screen reader. |
| 2026-12-31 | 9 Comments and Inbox (not deployed) | Comments with `@` names and the task's history in one list; Inbox with an unread count, refreshed every minute; undo within a minute leaves no trace. Migration `0006_comments`: `task_events`, `notifications`, indexes. Migrating a copy of the 65 production entries (0002–0006) left them identical. Review FIX-FIRST, all findings fixed; re-review SHIP, its nits fixed. Unchecked: Safari, Firefox, a real phone, a screen reader. |
| 2026-12-31 | 10 Wider Claude input (not deployed) | Skill `jejak` replaces `log-time`: tasks, subtasks, comments, timer, time and who worked on what, from any folder; `api.sh` keeps the token out of commands. Every listed call ran against a test server. Review FIX-FIRST, all findings fixed; re-review SHIP. Unchecked: how well Claude follows the skill in real use. |
