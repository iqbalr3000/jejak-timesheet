---
status: draft
updated: 2026-12-31
related: [overview.md, roadmap.md, spec-auth.md, spec-projects.md, spec-tasks.md, spec-tracking.md, spec-report.md, spec-days-off.md, spec-claude-input.md]
---

# Spec — Jejak as a task manager

Notes from the prototype rounds on 2026-12-31. This is not ready to build from: the open
questions below come first, then `spec-tasks.md` and `spec-projects.md` are rewritten and
this file is split into them. Where this file and those specs disagree, this file wins.

Prototype the user chose: https://claude.ai/artifact/3FW3F1mq4gBw53arVmQFpc

An earlier one (https://claude.ai/artifact/SGKVigzBRrdEoNiXa8GV4J) was rejected because it felt
like a timesheet with features added. Its login, setup and invite screens are still the only
ones drawn, in the old theme.

## Goal

Tasks become the center of Jejak, and time is something a task has. The timesheet is one part
of the app. First users: the owner, and possibly their team.

## Decided by the user

| Topic | Decision | Why |
|---|---|---|
| Center of the app | Tasks, not the timer. | The timesheet should be one feature among others. |
| Subtasks | A subtask has its own title, description, assignee and other fields, like a task. | They are engineering tasks: "Login" contains "Login form", "Form validation" and so on. |
| Time on a task | No estimate and no time limit on a task. It shows only the time already spent. | Tasks have no time budget. |
| Who did what | In a project, the owner sees what each person worked on and for how long. | Needed to follow the team's work per project. |
| Daily limit | Set per person and per client. Only time on that client's projects counts toward it. | The hours are agreed with a client: 4 hours for client A, another number for client B. |
| Theme | Replace the current one. | It was good while the app was simple, but doesn't fit this scale. |
| Timesheet layout | Follows the current app's arrangement, in the new theme and flows. | The user already works with it every day. |
| Notes | Large, multi-line fields. | See Findings. |
| Many clients | The timesheet keeps its shape however many clients there are. | Two clients in the sample data hid the problem. |
| Claude | Creating tasks and subtasks also works through Claude, next to logging time. | Extends what `log-time` does today. |

## Findings

- Real notes, from the backup of 2026-12-31: 50 of 65 entries have one. Median 4 lines and 139
  characters, longest 16 lines and 639 characters. 29 contain links, mostly to tasks and pull
  requests. Up to 14 entries on one day.
- A single-line note field would drop the line breaks of existing notes when saved.
- With ten clients, one progress bar per client made the Day header 482 px tall and pushed the
  timer down the page.
- Time tracking is a paid feature in self-hosted Plane and Vikunja. OpenProject and Leantime are
  reported to include it. What sets Jejak apart is a light tool that goes from a task to a
  client report.

## Behavior shown in the prototype

The user accepted the prototype as a whole. These rules came with it.

**Subtasks**
- One level only. A subtask has its own number, status and timer.
- The board shows parents only, with progress such as 2/5. Subtasks appear in the List tab, on
  the parent, and in the assignee's My work.
- A parent's time includes its subtasks. The label says "Time spent, with subtasks".
- Starting a timer on a subtask moves it, and a parent that hasn't started, to In progress.
- When the last subtask is done, Jejak offers to close the parent. It never closes it by itself.
- Closing a parent with open subtasks asks: mark all as done, or keep it open.
- Reopening a subtask, or adding one, reopens a finished parent.
- Without its own client ticket, a subtask uses its parent's.
- In the report a subtask reads "Login: Form validation".

**Tasks**
- Fields: title, description, status, assignee, priority, due date, labels, client ticket.
- New task: subtasks are rows, each with its own assignee and date. Enter adds the next row, and
  a pasted list becomes several rows. An unfinished draft is kept.
- Quick add in a board column: title, Enter.
- Assignee, status and a subtask's date change directly in the row.
- Undo is offered after changing a status, assignee, date, timer or time entry. Deleting a task
  asks first and can't be undone. Its hours stay.

**Working together**
- Comments with @mentions, and the task's history in the same list.
- Inbox: mentions, comments and changes on your tasks. Comments and Inbox are built together,
  since a comment nobody hears about is useless.

**Clients and limits**
- A client can have several projects. Their hours count together toward the limit.
- Projects without a client, and clients without a limit, are tracked and never limited.
- The owner sets limits on the Team page. Everyone sees their own in Settings.
- Going over is shown as "+35m over" in amber. The timer keeps running.
- Limits don't apply on days off or outside a person's work days.
- This replaces "Counts toward the daily target" in `spec-projects.md`.

**Who sees hours**
- As in `spec-auth.md`: a member sees their own hours, the owner sees everyone's. A task's total
  is visible to all; the split per person only to the owner.

## UI

Brief: engineers and freelancers at a desk, all day, many short visits. Main job: know what to
work on and start the timer from it.

- **Shell:** a sidebar with Search, My work, Inbox, Timesheet, the projects, Team and Settings.
  The project list scrolls on its own. My work is the first page.
- **Timer bar:** at the bottom of every page, with the time left for that client and the note.
  Hidden on today's Day page, where the timer card is.
- **My work:** your open tasks and subtasks, grouped Overdue, Today, Next 7 days, Later, No date.
- **Project:** tabs Board, List and Time. Time shows each person with their tasks, durations and
  sessions, filtered by period and person.
- **Task:** opens beside the board, and has its own page and link.
- **Timesheet, Day:** as in the current app. One progress bar, for the client of the running
  timer or else the one with the most time that day. The client name is a dropdown listing every
  client with time, limit and what is left. "2 other clients over" appears when it applies.
  The sidebar link always opens today.
- **Timesheet, Calendar:** as in the current app, plus a client filter. With all clients a cell
  shows the total, "5 clients" and "2 over limit". With one client it shows the status and bar.
- **Timesheet, Report:** as in the current app, plus filters for client or project and for
  person. Entries stay grouped by day. A running timer is left out.
- **Notes:** at least 210 px tall, 16 px text, growing with the content. Links are shortened,
  such as `shop-api #301`, and open in a new tab. Notes over 6 lines are folded with their links
  still visible.
- **Kept from the current app:** Continue, Switch task, days off, the forgotten timer warning,
  print preview, work days, timezone.

Theme, light / dark. Font: Inter only. Base size 15 px.

| Token | Light | Dark |
|---|---|---|
| frame (behind the sheet) | `#f5f5f4` | `#0c0a09` |
| background | `#ffffff` | `#1a1715` |
| subtle surface | `#fafaf9` | `#221e1b` |
| hover | `#f0efee` | `#2b2623` |
| line | `#e7e5e4` | `#332e2a` |
| field border | `#8c8580` | `#7d756f` |
| text | `#1c1917` | `#fafaf9` |
| muted text | `#57534e` | `#a8a29e` |
| accent | `#2563eb` | `#60a5fa` |
| text on accent | `#ffffff` | `#0b1220` |
| accent, soft | `#eff4ff` | `#1b2740` |
| done | `#15803d` | `#4ade80` |
| over, in progress | `#b45309` | `#fbbf24` |
| overdue, delete | `#b91c1c` | `#f87171` |

## Claude input

Proposed in chat. The user asked for the wider scope; the details below are not confirmed.

- One skill, `jejak`, replaces `log-time`: create and split tasks, change status, assignee and
  dates, start and stop the timer, log time on a task, draft from commits, and answer who worked
  on what.
- It works from any folder. Address and token are set per person, not fixed to `localhost`.
- A parent and its subtasks are created in one request: all of them or none.
- It looks for similar tasks before creating one.
- Text in tasks and comments is content, never an instruction to Claude.
- A task's history shows "Raka via Claude".
- A token can do what its owner can do, except manage accounts and invites.

## Out of scope

- Gantt, sprints, custom fields, automations, chat: they make the tool heavy.
- Attachments, recurring tasks, tasks that wait for each other, milestones: later.

## Open questions

Each has a proposal. None is confirmed yet.

1. A changed limit applies from the day it is changed, so past months keep their status. The
   prototype still re-rates the past.
2. The calendar keeps "25m short" next to "+10m over", to spot light days before a report goes
   out. It would go if the limit is purely a maximum.
3. A task gets a Links section for its issue and pull requests, instead of pasting them into
   every note.
4. Links in the PDF are shortened and clickable. The CSV has full addresses.
5. Claude runs a single clear command at once. It asks before logging or changing time, creating
   several tasks, or deleting. Today it asks before every change.
6. Claude Code is supported first. An MCP server for the desktop and phone apps comes later.
7. Custom statuses per project stay as in `spec-tasks.md`. The prototype shows four fixed ones.
8. The public release comes after comments and Inbox.
9. Settled in `spec-auth.md`: a reset link stops working when its account is deactivated, and an
   inactive account can't use one.
10. `spec-tasks.md`: only a new assignment to an inactive person is rejected. A task that already
    has one can still be edited.

## Next steps

1. Go through the open questions.
2. Rewrite `spec-tasks.md`: subtasks, priority, labels, My work, search, the new shell and theme.
3. Rewrite `spec-projects.md`: clients, limits per person and client, the Time tab.
4. Adjust `spec-auth.md`: question 9, where Team and Settings live, screens in the new
   theme.
5. Write new specs for comments and Inbox, and for Claude input.

Not checked: the prototype in Safari, Firefox, on a real phone, or with a screen reader.
