---
status: built
updated: 2027-01-01
related: [overview.md, roadmap.md, spec-task-manager.md, spec-auth.md, spec-tracking.md, spec-report.md]
---

# Spec — new look

## Goal

The app looks and moves like the prototype the user chose, before any task feature is built:
https://claude.ai/artifact/3FW3F1mq4gBw53arVmQFpc

Every existing page gets the new theme and layout. No data, endpoint or migration changes. It is
built before `spec-projects.md` and `spec-tasks.md`, so those pages are designed once, and before
the login release, so production changes its look only once.

## Decisions

| Topic | Decision | Why |
|---|---|---|
| Source | The prototype decides look and arrangement. Where it needs data that doesn't exist yet, the page keeps what it shows today. | The user chose it; empty shells would look broken. |
| Sidebar | Shows only what works: Timesheet, Team (owner), Settings, and your name. Search, My work, Inbox and Projects appear when they are built. | No menu that leads nowhere. |
| Addresses | `/`, `/calendar` and `/report` stay. My work takes over `/` in milestone 8. | Bookmarks keep working until there is a reason to change them. |
| Daily target | Stays one number per person. The client dropdown and limits come in milestone 12. | They need clients. |
| Notes | Large field, short clickable links, long notes folded. | Decided in `spec-task-manager.md`; needs no new data. 29 of the 65 real entries contain links. |
| Font | Inter only. The Space Grotesk package is removed. | As in the prototype. |

## Theme

The token table in `spec-task-manager.md`, light and dark, replaces the colors in
`apps/web/src/styles.css`. Base size 15 px, 16 px in fields on touch screens. Controls are 34–36 px
high with a mouse and at least 44 px on touch screens. The System, Light and Dark setting stays.

Accent is violet-blue. Green means done or target met, amber means over, red means delete or an error.
The favicon follows the accent.

## Layout

- **Desktop:** a 232 px sidebar on the grey frame, and the page on a white sheet with rounded
  corners. Only the page scrolls.
- **Below 860 px:** the sheet fills the screen. A menu button opens the sidebar over the page; it
  closes on a choice, a tap outside or Escape.
- **Top of the sheet:** the page title, its tabs and its main button.
- **Print:** only the report paper, as now.

## Timer bar

At the bottom of every page, except on today's Day page, where the timer card is.

- **Running:** Stop, elapsed time, title, what is left of the daily target, and the first line of
  the note. The note opens in a dialog and saves like the one on the Day page.
- **Not running:** one field, "What are you working on?", with suggestions from past titles. Enter
  starts the timer; a suggestion brings its ticket.
- It replaces the pill in the header.

**A note that can't be saved** stays in this browser tab, also after a reload or a new login by the
same person, and is sent again every 15 seconds. Over 5,000 characters the field says so and nothing
is sent. Stop, "Stop at this time", Continue and starting another timer are refused until the running
note is saved. Versions are sent one after the other, also while the browser says it is offline,
because the server can be on the same computer. Text typed while a timer is starting becomes its
note. If the timer was switched elsewhere, editing the previous entry shows the unsaved text. Undo
after deleting an entry brings its unsaved text back. Closing the tab with unsaved text asks for
confirmation. Signing out forgets it, and so does signing in as someone else in another tab or
window. This one notices as soon as it is used again.

**A lost connection** changes nothing on screen: pages and dialogs keep what they show and what was
typed. "Can't reach Jejak's server" takes the page's place only when nothing was loaded yet.

## Pages

| Page | Changes |
|---|---|
| Timesheet | One title with tabs Day, Calendar and Report. The sidebar link always opens today. |
| Day | Larger date, progress on the right, timer card with a 38 px clock and a note field of at least 210 px, compact entry rows. All current actions stay: Continue, edit, delete with undo, switch task, day off, forgotten timer. |
| Calendar | Three totals, and cells with hours, status and bar. "Met" is green, over is amber. |
| Report | Same filters, CSV, PDF and print preview. Paper in the new neutral colors. |
| Team, Settings | As built in `spec-auth.md`, in the new theme. People get initials. |
| Setup, login, invite, reset | The form on a white sheet over the grey frame. The chosen prototype has no drawing of these, so this is a proposal. |
| Dialogs, toast, errors | New theme, same behavior. |

**Notes in the entry list.** A web address becomes a link that opens in a new tab, shown short, such
as `shop-api #301`. The full address is in its tooltip. A note over 6 lines or 480 characters is folded, with its
links still visible and "Show full note". A folded note leaves out lines that hold only links, and
headings of up to 5 words above them, such as "Link PR:". Only `http` and `https` addresses become links. The CSV,
the PDF and the saved text don't change.

## Code locations

- `apps/web/src/styles.css`, `apps/web/public/favicon.svg`: theme.
- `apps/web/src/routes/_app.tsx`: sidebar and sheet. `components/running-pill.tsx` is replaced by
  the timer bar.
- `apps/web/src/components/running-entry.tsx` (new): holds the running timer's note for the whole
  app, above the pages. The Day card and the bar show the same note, so neither can overwrite the
  other, and text that couldn't be saved stays there.
- `apps/web/src/lib/note-links.ts` (new): finds and shortens links, and folds notes.

## Tests

| Test | Proves | Level |
|---|---|---|
| Links in notes | addresses are found, punctuation after them is left out, GitHub links are shortened, other schemes and HTML stay text | unit |
| Folding | 6 lines stay whole, 7 fold, every link stays visible | unit |
| Existing suite | nothing else changed | all |
| Walkthrough in Chromium | every page in both themes, at 1100 and 360 px: no sideways scroll, no console errors, timer bar starts and stops, a note written in the bar shows on the Day page | browser |

Contrast is checked for every text and background pair of the theme, in both modes. The user tests
the screens.

## Out of scope

- My work, Inbox, Search, projects, clients, limits, board, subtasks: milestones 7–9 and 12.
- Links in the PDF: an open question in `spec-task-manager.md`.
- New report or calendar filters: they need clients and projects.
