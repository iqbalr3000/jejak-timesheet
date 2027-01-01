---
status: draft
updated: 2026-12-31
related: [overview.md, roadmap.md, spec-auth.md, spec-projects.md, spec-tasks.md, spec-tracking.md, spec-report.md, spec-days-off.md, spec-claude-input.md]
---

# Spec — Jejak as a task manager

Notes from the prototype rounds on 2026-12-31, and the direction behind the task manager steps.
Projects and clients are specced in `spec-projects.md`, tasks in `spec-tasks.md`, and limits and the
Time tab in `spec-limits.md`, comments and Inbox in `spec-comments.md`, and Claude input in
`spec-claude.md`; those specs win where they differ from this file.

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
| Build order | Projects and clients; tasks, My work and search; limits and the Time tab; comments and Inbox; Claude input. | Tasks are what the app misses most. Until the limits step, progress uses the single daily target. |
| Statuses | Four fixed ones, as in the prototype. | Custom ones only if they turn out to be needed. |
| Issue and pull request links | In the task's description, shortened. No Links section for now. | Enough for now. |
| Inactive people | Can't be given a new task. Tasks they already have stay editable. | Deactivating someone must not lock their tasks. |
| Changed limit | Applies from the day it is changed. | Past months keep their status. The prototype still re-rates the past. |
| Calendar | Keeps "25m short" next to "+10m over". | Light days stand out before a report goes out. |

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

The user accepted the prototype as a whole. These rules came with it. The rules for tasks and
subtasks are in `spec-tasks.md`.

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
- Limits replace the single daily target in Settings.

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
| frame (behind the sheet) | `#f4f4f8` | `#0b0b10` |
| background | `#ffffff` | `#14141b` |
| subtle surface | `#fafafc` | `#1b1b24` |
| hover | `#eeeef4` | `#252530` |
| line | `#e4e4ec` | `#2c2c38` |
| field border | `#82828f` | `#73738a` |
| text | `#17171f` | `#f3f3f8` |
| muted text | `#545463` | `#a5a5b8` |
| accent | `#4b48c9` | `#9a9bff` |
| text on accent | `#ffffff` | `#10101c` |
| accent, soft | `#f0f0fd` | `#23234a` |
| done | `#167a3c` | `#5fd38d` |
| over, in progress | `#a84f08` | `#f0b44c` |
| over, soft | `#fff7ea` | `#2d2416` |
| overdue, delete | `#b4232f` | `#ff8a8a` |
| delete, soft | `#fef1f2` | `#3a1c22` |

These colors ("Iris") replace the prototype's warm greys and blue. The user chose them from three
options shown on real screens on 2027-01-01.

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

Each has a proposal. None is confirmed yet, and none holds up projects or tasks.

1. Links in the PDF are shortened and clickable. The CSV has full addresses.
2. Claude runs a single clear command at once. It asks before logging or changing time, creating
   several tasks, or deleting. Today it asks before every change.
3. Claude Code is supported first. An MCP server for the desktop and phone apps comes later.
4. The public release comes after comments and Inbox.

## Next steps

Every step has its own spec now. The open questions above that a spec answers are marked there as
chosen.

Not checked: the prototype in Safari, Firefox, on a real phone, or with a screen reader.
