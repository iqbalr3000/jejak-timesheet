import type { InboxItem } from "@jejak/shared/task-events";
import { createFileRoute } from "@tanstack/react-router";

import { AlertBox } from "@/components/alert-box";
import { Avatar } from "@/components/avatar";
import { SheetPage } from "@/components/sheet-page";
import { useEventTime } from "@/components/task-activity";
import { TaskLink, usePersonName } from "@/components/task-parts";
import { errorMessage } from "@/lib/api";
import { useInbox, useMarkRead } from "@/lib/event-queries";
import { noteParts } from "@/lib/note-links";
import { noticeText } from "@/lib/task-events";

export const Route = createFileRoute("/_app/inbox")({
  component: InboxPage,
});

function InboxPage() {
  const inbox = useInbox();
  const markRead = useMarkRead();
  const items = inbox.data?.pages.flatMap((page) => page.items);
  const unreadCount = inbox.data?.pages[0]?.unreadCount ?? 0;
  const newest = items?.[0];

  return (
    <SheetPage
      title="Inbox"
      actions={
        unreadCount > 0 &&
        newest && (
          <button
            type="button"
            className="btn"
            onClick={() => markRead.mutate({ upTo: newest.id })}
          >
            Mark all as read
          </button>
        )
      }
    >
      <div className="mx-auto max-w-190">
        {markRead.isError && <AlertBox>{errorMessage(markRead.error)}</AlertBox>}
        {inbox.isError && <AlertBox>{errorMessage(inbox.error)}</AlertBox>}
        {inbox.isPending && <p className="text-muted">Loading…</p>}
        {items?.length === 0 && (
          <div className="px-6 py-14 text-center text-muted">
            <p className="font-semibold text-ink">Your inbox is empty</p>
            <p>Mentions, comments and changes to your tasks appear here.</p>
          </div>
        )}
        {items && items.length > 0 && (
          <ul aria-label="Inbox">
            {items.map((item) => (
              <Notice
                key={item.id}
                item={item}
                onFollow={() => !item.isRead && markRead.mutate({ ids: [item.id] })}
              />
            ))}
          </ul>
        )}
        {inbox.hasNextPage && (
          <button
            type="button"
            className="btn mt-4"
            disabled={inbox.isFetchingNextPage}
            onClick={() => void inbox.fetchNextPage()}
          >
            {inbox.isFetchingNextPage ? "Loading…" : "Show earlier"}
          </button>
        )}
      </div>
    </SheetPage>
  );
}

function Notice({ item, onFollow }: { item: InboxItem; onFollow: () => void }) {
  const nameOf = usePersonName();
  const timeOf = useEventTime();
  const name = nameOf(item.actorId) ?? "Someone";

  return (
    <li className="relative flex items-start gap-2 border-b border-line px-1.5 py-2.5 hover:bg-surface">
      {item.isRead ? (
        <span className="w-2.25 flex-none" />
      ) : (
        <span
          role="img"
          aria-label="Unread"
          className="mt-2 size-2.25 flex-none rounded-full bg-accent"
        />
      )}
      <Avatar name={name} />
      <div className="min-w-0 flex-1 wrap-anywhere">
        <p>
          <span className="font-semibold">{item.via ? `${name} via ${item.via}` : name}</span>{" "}
          {noticeText(item, (id) => nameOf(id) ?? "someone")}
        </p>
        <TaskLink
          taskKey={item.task.key}
          className="text-muted after:absolute after:inset-0"
          onFollow={onFollow}
        >
          {`${item.task.key} ${item.task.title}`}
        </TaskLink>
        {item.body && (
          <p className="mt-0.5 line-clamp-3 whitespace-pre-line">
            {noteParts(item.body)
              .map(({ text }) => text)
              .join("")}
          </p>
        )}
      </div>
      <time dateTime={item.createdAt} className="flex-none text-sm text-muted tabular-nums">
        {timeOf(item.createdAt)}
      </time>
    </li>
  );
}
