---
name: log-time
description: Logs work into the user's local Jejak timesheet through its REST API — add or edit time blocks, start or stop the timer, read a day, mark days off, or draft entries from the day's git commits. Use when the user asks to log or fill in time ("log time", "isi timesheet", "catat jam", "start timer", "stop timer", "what did I log today", "isi dari commit hari ini") or to mark a day off ("tandai libur", "aku cuti tanggal X").
---

# Log time

Jejak runs locally at `http://localhost:3100/api`. `docs/API.md` has every endpoint, the
error shape and the rules (no overlaps, one running timer, ticket format). Read it before
the first call in a session.

## Signing in

Every call except the health check needs the user's token, kept in `~/.config/jejak/token`:

```sh
curl -s -H "Authorization: Bearer $(cat ~/.config/jejak/token)" http://localhost:3100/api/me
```

Read the file only inside the command, as above. Never print the token, open the file or write
the value anywhere else.

No file, or a `401` → stop and ask the user to do this, then try again:

1. Open http://localhost:3100/settings, choose **Create token** and copy it.
2. Run `mkdir -p ~/.config/jejak && (umask 077; pbpaste > ~/.config/jejak/token)`.

## Steps

1. **Check the app.** `curl -s http://localhost:3100/api/health`. Not `{"ok":true}` → tell
   the user to run `docker compose up -d` in the Jejak folder, and stop. Then check that the
   token works with `GET /api/me`.
2. **Read first.** `GET /api/me` for the timezone, then `GET /api/entries?from=D&to=D` for
   each day involved, and `GET /api/timer`. Work out free gaps from what exists.
   `GET /api/projects` too: match a project the user names by its name or short code, and send
   its `id` as `projectId`. No project named → propose "No project", or ask when the day's
   other entries have one. Never use an archived project.
   A task the user names by its number, such as `SHOP-12` → `GET /api/tasks/SHOP-12`, then send
   that number as `taskId` and leave out title, ticket and project, which come from the task. Named
   by title → `GET /api/tasks?q=`; more than one match → ask which. A ticket such as `ACME-41` is
   the client's number, not a task's.
3. **Propose.** Show the change as a table before writing anything:

   | Action | Date | Time | Project | Ticket | Task | Note | Duration |
   |---|---|---|---|---|---|---|---|

   Leave the Project column out while there are no projects. For time on a task, put its number
   before the title. Starting the timer on a To do task also moves it to In progress: say so.

   Times are in the user's timezone. Mark gaps the user must fill (unknown start or end)
   instead of guessing them.
4. **Write only after the user approves that exact table.** Any change to it is a new
   proposal. Send times with the user's offset (`+07:00` for Asia/Jakarta).
5. **Read back.** `GET` the day again and show what was saved.

## Drafting from git commits

- Read only the repos the user names:
  `git -C <repo> log --since="<local midnight>" --author="$(git -C <repo> config user.email)" --format='%h %ad %s' --date=format:%H:%M`
- Group commits into entries: a ticket key from the branch or commit message
  (`git -C <repo> branch --show-current`), a short task title, and a note built from the
  commit subjects.
- Commit times only hint at when work happened. Propose start and end, flag them as
  estimates, and let the user correct them.

## Marking days off

- Read `GET /api/days-off?from&to` first, then propose a table of `Date | Reason` and wait
  for approval as in steps 3 and 4. Leave out dates outside the user's `workDays`; they
  have no target already.
- Say that the client sees the reason in the report. No reason given → leave it empty.
- Send one `PUT /api/days-off/<date>` per date, then read the range back.

## Errors

- `401 unauthorized` → the token is missing, deleted, or its account is inactive. See
  *Signing in*.
- `409 setup_required` → no account exists yet. The user opens http://localhost:3100 and creates
  it with the code from `docker compose logs app`.
- `409 overlap` → name the conflicting entry (title and local times) from
  `error.details.conflict` and ask how to adjust. Never edit or delete the other entry
  unless the user says so.
- `409 no_running_timer` → say nothing is running.
- `400 validation_failed` → explain the field from `error.details` in plain words.

## Never

- Write, edit, delete, start or stop without approval of the exact change.
- Touch an entry the user didn't name.
- Read repos the user didn't name.
- Show the token, or ask the user to paste it into the chat.
