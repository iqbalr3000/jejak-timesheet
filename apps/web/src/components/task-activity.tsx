import { createCommentSchema, type TaskEvent } from "@jejak/shared/task-events";
import type { TaskDetail } from "@jejak/shared/tasks";
import {
  type FormEvent,
  type KeyboardEvent,
  type SyntheticEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { flushSync } from "react-dom";

import { usePeople } from "@/lib/account-queries";
import { errorMessage } from "@/lib/api";
import { useAddComment, useTaskEvents } from "@/lib/event-queries";
import { startedLabel } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { useSettings } from "@/lib/queries";
import { commentParts, completeMention, eventText, peopleToMention } from "@/lib/task-events";
import { keepText, keptText, saveKeptText, subscribeToTexts } from "@/lib/unsaved-text";

import { AlertBox } from "./alert-box";
import { Avatar } from "./avatar";
import { NoteLink } from "./entry-note";
import { FieldError } from "./field-error";
import { usePersonName } from "./task-parts";
import { useToast } from "./toast";

const nameList = new Intl.ListFormat("en");

export function useEventTime(): (createdAt: string) => string {
  const now = useNow(30_000);
  const timeZone = useSettings().data?.timezone ?? "UTC";

  return (createdAt) => startedLabel(new Date(createdAt), now, timeZone);
}

export function TaskActivity({ task }: { task: TaskDetail }) {
  const history = useTaskEvents(task.id);
  const events = history.data?.pages.toReversed().flatMap((page) => page.events);

  return (
    <section
      aria-labelledby={`activity-${task.id}`}
      className="grid grid-cols-[minmax(0,1fr)] gap-3"
    >
      <h2 id={`activity-${task.id}`}>Comments and activity</h2>
      {history.hasNextPage && (
        <button
          type="button"
          className="btn justify-self-start"
          disabled={history.isFetchingNextPage}
          onClick={() => void history.fetchNextPage()}
        >
          {history.isFetchingNextPage ? "Loading…" : "Show earlier"}
        </button>
      )}
      {history.isError && <AlertBox>{errorMessage(history.error)}</AlertBox>}
      {history.isPending && <p className="text-muted">Loading…</p>}
      {events?.length === 0 && <p className="text-muted">Nothing yet.</p>}
      {events && events.length > 0 && (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-3">
          {events.map((event) => (
            <ActivityItem key={event.id} event={event} />
          ))}
        </ul>
      )}
      <CommentForm task={task} />
    </section>
  );
}

function ActivityItem({ event }: { event: TaskEvent }) {
  const nameOf = usePersonName();
  const timeOf = useEventTime();
  const name = nameOf(event.actorId) ?? "Someone";
  const author = event.via ? `${name} via ${event.via}` : name;
  const time = <time dateTime={event.createdAt}>{timeOf(event.createdAt)}</time>;

  return (
    <li className="flex gap-2.5">
      <Avatar name={name} />
      {event.body === null ? (
        <p className="min-w-0 pt-0.5 text-sm wrap-anywhere text-muted">
          {author} {eventText(event, (id) => nameOf(id) ?? "someone")}, {time}
        </p>
      ) : (
        <div className="min-w-0 flex-1 rounded-card border border-line px-3 py-2">
          <p className="text-sm wrap-anywhere text-muted">
            <span className="font-semibold text-ink">{author}</span> {time}
          </p>
          <CommentText comment={event.body} />
        </div>
      )}
    </li>
  );
}

function CommentText({ comment }: { comment: string }) {
  const people = usePeople().data ?? [];
  let position = 0;

  return (
    <p className="leading-relaxed wrap-anywhere whitespace-pre-line">
      {commentParts(comment, people).map((part) => {
        const key = position;
        position += part.text.length;

        return part.url ? (
          <NoteLink key={key} url={part.url} label={part.text} />
        ) : (
          <span key={key} className={part.isMention ? "font-medium text-accent" : undefined}>
            {part.text}
          </span>
        );
      })}
    </p>
  );
}

function CommentForm({ task }: { task: TaskDetail }) {
  const id = `comment-${task.id}`;
  const kept = useSyncExternalStore(subscribeToTexts, () => keptText(id));
  const text = kept?.text ?? "";
  const isSending = kept?.savingText !== undefined;
  const [caret, setCaret] = useState(0);
  const field = useRef<HTMLTextAreaElement>(null);
  const settings = useSettings().data;
  const others = (usePeople().data ?? []).filter(
    (person) => person.isActive && person.id !== settings?.id,
  );
  const offered = isSending ? [] : peopleToMention(text, caret, others);
  const nameOf = usePersonName();
  const addComment = useAddComment(task.id);
  const toast = useToast();

  const send = async (event?: FormEvent) => {
    event?.preventDefault();

    if (isSending) {
      return;
    }

    if (text.trim() === "") {
      field.current?.focus();
      return;
    }

    const result = await saveKeptText(id, {
      saved: "",
      validate: (body) => createCommentSchema.safeParse({ body }).error?.issues[0]?.message,
      save: async (body) => {
        const { notified } = await addComment.mutateAsync(body);
        const names = notified.map((personId) => nameOf(personId) ?? "Someone");

        if (names.length > 0) {
          toast({ message: `${nameList.format(names)} will see this in their inbox` });
        }
      },
    });

    if (result.outcome === "failed" && !field.current) {
      toast({
        message: `Your comment on ${task.key} wasn't sent. ${result.problem} Open the task again to see your text.`,
      });
    }
  };

  const sendOnShortcut = (event: KeyboardEvent) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void send();
    }
  };

  const mention = (name: string) => {
    const completed = completeMention(text, caret, name);

    flushSync(() => {
      keepText(id, completed.text);
      setCaret(completed.caret);
    });
    field.current?.focus();
    field.current?.setSelectionRange(completed.caret, completed.caret);
  };

  const followCaret = (event: SyntheticEvent<HTMLTextAreaElement>) =>
    setCaret(event.currentTarget.selectionStart);

  return (
    <form onSubmit={(event) => void send(event)}>
      <textarea
        ref={field}
        id={id}
        rows={2}
        className="field block field-sizing-content max-h-[50vh] min-h-16! resize-none leading-relaxed"
        aria-label="Comment"
        placeholder="Write a comment. Type @ to mention someone."
        value={text}
        readOnly={isSending}
        onChange={(event) => {
          keepText(id, event.target.value);
          followCaret(event);
        }}
        onSelect={followCaret}
        onKeyDown={sendOnShortcut}
        aria-invalid={Boolean(kept?.problem)}
        aria-describedby={kept?.problem ? `${id}-error` : undefined}
      />
      <FieldError id={`${id}-error`} message={kept?.problem} />
      <div className="mt-2 flex items-start gap-2">
        <p aria-live="polite" className="sr-only">
          {offered.length > 0 &&
            `${offered.length} ${offered.length === 1 ? "person" : "people"} to mention, after this field`}
        </p>
        {offered.length > 0 && (
          <fieldset
            className="flex min-w-0 flex-1 flex-wrap gap-1.5"
            aria-label="People to mention"
          >
            {offered.map((person) => (
              <button
                key={person.id}
                type="button"
                className="btn max-w-full"
                onClick={() => mention(person.name)}
              >
                <span className="truncate">{person.name}</span>
              </button>
            ))}
          </fieldset>
        )}
        <button type="submit" className="btn ml-auto flex-none" disabled={isSending}>
          {isSending ? "Sending…" : "Comment"}
        </button>
      </div>
    </form>
  );
}
