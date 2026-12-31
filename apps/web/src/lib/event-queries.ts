import {
  createdCommentSchema,
  inboxSchema,
  type MarkRead,
  taskEventsSchema,
} from "@jejak/shared/task-events";
import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import type { z } from "zod";

import { apiFetch } from "./api";
import { noContent, TASKS_KEY } from "./queries";

const REFRESH_MS = 60_000;
const EVENTS_KEY = [...TASKS_KEY, "events"];
const INBOX_KEY = [...TASKS_KEY, "inbox"];

type InboxPages = InfiniteData<z.infer<typeof inboxSchema>, number | undefined>;

const olderThan = (before: number | undefined) => (before ? `?before=${before}` : "");

export function useTaskEvents(taskId: string) {
  return useInfiniteQuery({
    queryKey: [...EVENTS_KEY, taskId],
    queryFn: ({ pageParam }) =>
      apiFetch(`/tasks/${taskId}/events${olderThan(pageParam)}`, { schema: taskEventsSchema }),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: ({ events, hasMore }) => (hasMore ? events[0]?.id : undefined),
    refetchInterval: REFRESH_MS,
  });
}

export function useAddComment(taskId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: string) =>
      apiFetch(`/tasks/${taskId}/comments`, {
        method: "POST",
        body: { body },
        schema: createdCommentSchema,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [...EVENTS_KEY, taskId] }),
  });
}

export function useInbox() {
  return useInfiniteQuery({
    queryKey: INBOX_KEY,
    queryFn: ({ pageParam }) => apiFetch(`/inbox${olderThan(pageParam)}`, { schema: inboxSchema }),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: ({ items, hasMore }) => (hasMore ? items.at(-1)?.id : undefined),
    refetchInterval: REFRESH_MS,
  });
}

function withRead(pages: InboxPages, which: MarkRead): InboxPages {
  const isMarked = (id: number) => ("upTo" in which ? id <= which.upTo : which.ids.includes(id));
  const newlyRead = pages.pages
    .flatMap(({ items }) => items)
    .filter(({ id, isRead }) => !isRead && isMarked(id)).length;

  return {
    ...pages,
    pages: pages.pages.map((page) => ({
      ...page,
      unreadCount: "upTo" in which ? 0 : page.unreadCount - newlyRead,
      items: page.items.map((item) => (isMarked(item.id) ? { ...item, isRead: true } : item)),
    })),
  };
}

export function useMarkRead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (which: MarkRead) =>
      apiFetch("/inbox/read", { method: "POST", body: which, schema: noContent }),
    onMutate: async (which) => {
      await queryClient.cancelQueries({ queryKey: INBOX_KEY });
      queryClient.setQueryData<InboxPages>(
        INBOX_KEY,
        (current) => current && withRead(current, which),
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: INBOX_KEY }),
  });
}
