import { findMentions, type InboxItem, type TaskEvent } from "@jejak/shared/task-events";
import { taskStatusSchema } from "@jejak/shared/task-status";

import { dayMonth } from "./dates";
import { noteParts } from "./note-links";
import { countSubtasks, STATUS_NAMES } from "./tasks";

type NamedPerson = { id: string; name: string };
type NameOf = (id: string) => string;

export type CommentPart = { text: string; url?: string; isMention?: boolean };

const TYPED_MENTION = /(?<![\p{L}\p{N}_.+-])@([^@\n]{0,60})$/u;

export function eventText(event: TaskEvent, nameOf: NameOf): string {
  const { kind, to } = event;

  if (kind === "comment") {
    return "commented";
  }

  if (kind === "created") {
    return "created this task";
  }

  if (kind === "subtasks") {
    return `added ${countSubtasks(Number(to))}`;
  }

  if (kind === "status") {
    return `moved this to ${STATUS_NAMES[taskStatusSchema.parse(to)]}`;
  }

  if (kind === "assignee") {
    return to ? `assigned this to ${nameOf(to)}` : "removed the assignee";
  }

  return to ? `changed the due date to ${dayMonth(to)}` : "removed the due date";
}

export function noticeText(item: InboxItem, nameOf: NameOf): string {
  if (item.reason === "mention") {
    return "mentioned you";
  }

  return item.reason === "assigned" ? "assigned this to you" : eventText(item, nameOf);
}

export function commentParts(comment: string, people: NamedPerson[]): CommentPart[] {
  return noteParts(comment).flatMap((part) => {
    if (part.url) {
      return [part];
    }

    const parts: CommentPart[] = [];
    let end = 0;

    for (const mention of findMentions(part.text, people)) {
      if (mention.start > end) {
        parts.push({ text: part.text.slice(end, mention.start) });
      }

      parts.push({ text: part.text.slice(mention.start, mention.end), isMention: true });
      end = mention.end;
    }

    if (end < part.text.length) {
      parts.push({ text: part.text.slice(end) });
    }

    return parts;
  });
}

export function peopleToMention<Someone extends NamedPerson>(
  text: string,
  caret: number,
  people: Someone[],
): Someone[] {
  const typed = TYPED_MENTION.exec(text.slice(0, caret))?.[1]?.toLowerCase();

  if (typed === undefined) {
    return [];
  }

  return people.filter(({ name }) => {
    const lower = name.toLowerCase();
    return name.trim() !== "" && (lower.startsWith(typed) || lower.includes(` ${typed}`));
  });
}

export function completeMention(
  text: string,
  caret: number,
  name: string,
): { text: string; caret: number } {
  const start = text.slice(0, caret).lastIndexOf("@");
  const before = `${text.slice(0, start)}@${name} `;

  return { text: before + text.slice(caret).replace(/^ /, ""), caret: before.length };
}
