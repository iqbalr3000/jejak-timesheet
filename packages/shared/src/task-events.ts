import { z } from "zod";

export const MAX_COMMENT_LENGTH = 5000;
export const EVENT_KINDS = [
  "comment",
  "created",
  "subtasks",
  "status",
  "assignee",
  "due_date",
] as const;
export const NOTIFICATION_REASONS = ["mention", "comment", "change", "assigned"] as const;

export type EventKind = (typeof EVENT_KINDS)[number];
export type NotificationReason = (typeof NOTIFICATION_REASONS)[number];

export const createCommentSchema = z
  .object({
    body: z
      .string()
      .trim()
      .min(1, { error: "Write something first." })
      .max(MAX_COMMENT_LENGTH, { error: `Use at most ${MAX_COMMENT_LENGTH} characters.` }),
  })
  .strict();

export const beforeQuerySchema = z.object({
  before: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
});

export const markReadSchema = z.union([
  z.strictObject({ upTo: z.number().int().positive() }),
  z.strictObject({ ids: z.array(z.number().int().positive()).min(1).max(100) }),
]);
export type MarkRead = z.output<typeof markReadSchema>;

export const taskEventSchema = z.object({
  id: z.number(),
  actorId: z.string(),
  via: z.string().nullable(),
  kind: z.enum(EVENT_KINDS),
  body: z.string().nullable(),
  from: z.string().nullable(),
  to: z.string().nullable(),
  createdAt: z.string(),
});
export type TaskEvent = z.infer<typeof taskEventSchema>;

export const taskEventsSchema = z.object({
  events: z.array(taskEventSchema),
  hasMore: z.boolean(),
});

export const createdCommentSchema = z.object({
  event: taskEventSchema,
  notified: z.array(z.string()),
});

export const inboxItemSchema = taskEventSchema.extend({
  reason: z.enum(NOTIFICATION_REASONS),
  isRead: z.boolean(),
  task: z.object({ id: z.string(), key: z.string(), title: z.string() }),
});
export type InboxItem = z.infer<typeof inboxItemSchema>;

export const inboxSchema = z.object({
  items: z.array(inboxItemSchema),
  unreadCount: z.number(),
  hasMore: z.boolean(),
});

type NamedPerson = { id: string; name: string };

export type Mention = { start: number; end: number; personIds: string[] };

const NAME_CHARACTER = /[\p{L}\p{N}_]/u;
const URL_PATTERN = /https?:\/\/[^\s<>"]+/g;

export function findMentions(comment: string, people: NamedPerson[]): Mention[] {
  const text = comment.replace(URL_PATTERN, (url) => " ".repeat(url.length));
  const byLongestName = people
    .filter(({ name }) => name.trim() !== "")
    .sort((a, b) => b.name.length - a.name.length);
  const mentions: Mention[] = [];

  for (const { index } of text.matchAll(/(?<![\p{L}\p{N}_.+-])@/gu)) {
    const rest = text.slice(index + 1);
    const isNamed = ({ name }: NamedPerson) =>
      rest.slice(0, name.length).toLowerCase() === name.toLowerCase() &&
      !NAME_CHARACTER.test(rest.charAt(name.length));
    const found = byLongestName.find(isNamed);

    if (found) {
      const sameName = byLongestName.filter(
        ({ name }) => name.toLowerCase() === found.name.toLowerCase(),
      );

      mentions.push({
        start: index,
        end: index + 1 + found.name.length,
        personIds: sameName.map(({ id }) => id),
      });
    }
  }

  return mentions;
}

export type AnnouncedEvent = {
  id: number;
  kind: EventKind;
  to: string | null;
  task: { id: string; parentId: string | null; assigneeId: string | null; createdBy: string };
  mentioned: string[];
};

export type Notice = { userId: string; eventId: number; reason: NotificationReason };

function readersOf({ kind, to, task, mentioned }: AnnouncedEvent): [string, NotificationReason][] {
  const { assigneeId, createdBy } = task;

  if (kind === "comment") {
    return [
      ...mentioned.map((id): [string, NotificationReason] => [id, "mention"]),
      ...(assigneeId ? [[assigneeId, "comment"] as [string, NotificationReason]] : []),
      [createdBy, "comment"],
    ];
  }

  if (kind === "created") {
    return assigneeId ? [[assigneeId, "assigned"]] : [];
  }

  if (kind === "assignee") {
    return [
      ...(to ? [[to, "assigned"] as [string, NotificationReason]] : []),
      [createdBy, "change"],
    ];
  }

  return [
    ...(assigneeId ? [[assigneeId, "change"] as [string, NotificationReason]] : []),
    [createdBy, "change"],
  ];
}

export function noticesFor(
  events: AnnouncedEvent[],
  actorId: string,
  activeIds: ReadonlySet<string>,
): Notice[] {
  const notices: Notice[] = [];
  const toldAbout = new Map<string, Set<string>>();

  const assigneesFirst = events.toSorted(
    (a, b) => Number(b.kind === "assignee") - Number(a.kind === "assignee"),
  );

  for (const event of assigneesFirst) {
    for (const [userId, reason] of readersOf(event)) {
      const told = toldAbout.get(userId) ?? new Set<string>();
      const isTold =
        reason === "assigned"
          ? event.task.parentId !== null && told.has(event.task.parentId)
          : told.size > 0;

      if (userId !== actorId && activeIds.has(userId) && !isTold) {
        notices.push({ userId, eventId: event.id, reason });
        toldAbout.set(userId, told.add(event.task.id));
      }
    }
  }

  return notices;
}
