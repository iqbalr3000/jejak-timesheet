---
status: building
updated: 2026-12-31
related: [overview.md, roadmap.md, spec-task-manager.md, spec-tasks.md, spec-auth.md, spec-claude.md]
---

# Spec — comments, task history and Inbox

## Goal

People talk about a task on the task itself, see what happened to it, and find out in one place
when something needs their attention. Comments and Inbox are built together, because a comment
nobody hears about is useless.

The user asked for all remaining milestones to be built in one go. The behavior comes from the
prototype and `spec-task-manager.md`. Where those left a gap, the choice is marked **(chosen)**.

## Decisions

| Topic | Decision | Why |
|---|---|---|
| Place | "Comments and activity" under the task: one list, oldest first, history and comments mixed. | As in the prototype. |
| Comment | Plain text, 1–5000 characters. Links are shortened like in notes. | Same as descriptions and notes. |
| Editing | Comments can't be edited or deleted. They go when the task is deleted. **(chosen)** | Not in the prototype. Easy to add when someone misses it. |
| Mention | `@` plus a person's name, not inside a link. Typing `@` offers the names. The server finds the names in the text; naming an inactive person tells nobody. | The same text works from the browser and from Claude. |
| History | Created, subtasks added, status, assignee, due date. Not title, description, priority or labels. | As in the prototype; the rest would bury the comments. |
| Taken back | A change that is undone in less than a minute leaves no trace, in the history or in an Inbox. **(chosen)** | Undo shouldn't tell the team about a slip. |
| Who is told | Mentioned people; for everything else the task's assignee and its creator. Never the person who did it, and never someone inactive. **(chosen: the creator)** | Whoever handed out a task wants to know it was finished or has a question. |
| One notice per action | Someone mentioned in a comment on their own task gets one item, "mentioned you". Closing a task with its subtasks tells each person once. Being given a task always counts, unless its parent was given or announced to the same person in that action. If one request changes two fields and the first is undone, its notice goes too. **(chosen)** | Six items for one click would make people ignore the Inbox. |
| Inbox | Items stay until their task is deleted. Opening one marks it read; "Mark all as read" does the rest. | As in the prototype. |
| Delivery | Only inside Jejak, refreshed every minute. No email. | Jejak doesn't send email. |
| Claude | An event made with an API token shows the token's name: "Raka Pratama via Claude". | Agreed in the notes. |

## Flow

```mermaid
flowchart LR
  C[Comment or change] -->|same transaction| E[(task_events)]
  E --> N[(notifications: assignee, creator, mentioned)]
  N --> I[Inbox and count in the sidebar]
  E --> T[Task: comments and activity]
```

1. Someone comments → event saved, people found in the text → notices saved → the toast says who
   sees it. **(new)**
2. Someone creates a task or changes its status, assignee or due date → event and notices in the
   transaction of the change. If the change fails, there is no trace. **(changed)**
3. Someone opens an Inbox item → it is marked read → the task opens. **(new)**

## Data model

Migration `0006`, new tables only. Existing tasks start with an empty history.

`task_events`:

| Column | Type | Rule |
|---|---|---|
| `id` | `bigint` identity pk | also the order |
| `task_id` | `uuid` not null | fk `tasks.id` on delete cascade; index `(task_id, id)` |
| `actor_id` | `uuid` not null | fk `users.id` |
| `via` | `text` null | name of the API token used |
| `kind` | `text` not null | `comment`, `created`, `subtasks`, `status`, `assignee`, `due_date` |
| `body` | `text` null | the comment; set exactly when `kind` is `comment` |
| `from_value`, `to_value` | `text` null | status, person id or date; for `subtasks`, `to_value` is how many |
| `created_at` | `timestamptz` not null | |

`notifications`: `user_id`, `event_id` (primary key together, both cascade), `reason` (`mention`,
`comment`, `change`, `assigned`), `read_at`. Index on `(user_id, event_id)` through the key, and a
partial one on unread rows.

Volume: some tens of events per task. Lists are paged by `id`.

## API

Everyone signed in reads and comments on every task, as they already read and edit them.

- `GET /api/tasks/:id/events?before=` → `{ events, hasMore }`, the newest 50 before that id, oldest
  first. An event: `{ id, actorId, via, kind, body, from, to, createdAt }`.
- `POST /api/tasks/:id/comments { body }` → `201 { event, notified }`; `notified` lists the people
  who get it in their Inbox. Empty, too long or an unknown field → `400`.
- `GET /api/inbox?before=` → `{ items, unreadCount, hasMore }`, the caller's newest 50. An item is
  the event plus `reason`, `isRead` and the task's `key` and `title`.
- `POST /api/inbox/read { ids }` or `{ upTo }` → `204`. `upTo` marks that item and everything older,
  so "Mark all as read" leaves items that arrived unseen. Ids of others are ignored.
- Changes made through the existing task and timer endpoints record events; their requests and
  answers stay the same.

## UI

- **Task:** the list, then a field "Write a comment. Type @ to mention someone." and the button
  Comment; ⌘ or Ctrl+Enter sends. Typed text is kept when leaving, as for other task fields. Names
  after `@` stand out. "Show earlier" loads more.
- **Names after `@`:** a row of buttons under the field, filtered while typing; picking one
  completes the name.
- **Inbox** (`/inbox`): in the sidebar under My work with the unread count. Each item: dot when
  unread, who, what, the task, the comment's first lines, when. Empty: "Your inbox is empty.
  Mentions, comments and changes to your tasks appear here."
- Words: "mentioned you", "commented", "assigned this to you", "moved this to In review", "changed
  the due date to 29 Dec", "removed the due date", "added 5 subtasks", "created this task".

## Tests

| Test | Proves | Level |
|---|---|---|
| Names in a text | longest name wins, letter case ignored, a name inside an email address isn't a mention, inactive people aren't found | unit |
| Who is told | mentioned, assignee, creator; not the actor, not twice, not someone inactive | unit and integration |
| Each change | creating, subtasks, status with its parent, assignee, due date, starting a timer, closing with subtasks | integration |
| Failed change | no event and no notice | integration |
| Undo within a minute | event and notice gone; after a minute a second event | integration |
| Inbox of someone else | can't be read or marked | integration |
| Token | `via` holds the token's name | integration |
| Paging | no item twice or missed | integration |
| Deleting a task | events and notices go, hours stay | integration |

Walkthrough in Chromium with two people, both themes, 360 px.

## Out of scope

- Email or push, following a task, reactions, attachments, editing comments: not in the prototype.
- Mentions in descriptions and notes.
