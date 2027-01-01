import { type DayOff, dayOffSchema } from "@jejak/shared/days-off";
import {
  dayTotalSchema,
  type Entry,
  type EntryFilter,
  entrySchema,
  timerStartResponseSchema,
  titleSuggestionSchema,
} from "@jejak/shared/entries";
import { type Settings, type SettingsPatch, settingsSchema } from "@jejak/shared/settings";
import { type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import { apiFetch } from "./api";
import type { DateRange } from "./dates";
import { keepTextsOnlyFor } from "./unsaved-text";

export const noContent = z.undefined();
export const SETTINGS_KEY = ["settings"];
export const TASKS_KEY = ["tasks"];

export type EntryDraft = {
  title: string;
  ticket: string;
  note: string;
  projectId: string | null;
  taskId?: string | null;
  startedAt: string;
  endedAt: string;
};

export function fetchSettings(): Promise<Settings> {
  return apiFetch("/me", { schema: settingsSchema });
}

// Another tab can sign in as someone else, and the browser then sends that session from here too.
export function acceptSettings(queryClient: QueryClient, settings: Settings): Settings {
  const previous = queryClient.getQueryData<Settings>(SETTINGS_KEY);

  if (previous && previous.id !== settings.id) {
    queryClient.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== SETTINGS_KEY[0] });
  }

  keepTextsOnlyFor(settings.id);

  return settings;
}

export function useSettings() {
  const queryClient = useQueryClient();

  return useQuery({
    queryKey: SETTINGS_KEY,
    queryFn: async () => acceptSettings(queryClient, await fetchSettings()),
  });
}

export function useUpdateSettings() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (patch: SettingsPatch) =>
      apiFetch("/me", { method: "PATCH", body: patch, schema: settingsSchema }),
    onSuccess: (settings) => {
      queryClient.setQueryData(SETTINGS_KEY, acceptSettings(queryClient, settings));
      void queryClient.invalidateQueries({ queryKey: ["entries"] });
      void queryClient.invalidateQueries({ queryKey: ["days"] });
    },
  });
}

export function entriesSearch(range: DateRange, filter: EntryFilter = {}, person?: string): string {
  return new URLSearchParams({ ...range, ...filter, ...(person && { person }) }).toString();
}

export function useEntries(
  range: DateRange,
  filter: EntryFilter = {},
  person?: string,
  { enabled = true }: { enabled?: boolean } = {},
) {
  const search = entriesSearch(range, filter, person);

  return useQuery({
    queryKey: ["entries", search],
    queryFn: () => apiFetch(`/entries?${search}`, { schema: z.array(entrySchema) }),
    enabled,
  });
}

export function useDays(range: DateRange) {
  return useQuery({
    queryKey: ["days", range.from, range.to],
    queryFn: () =>
      apiFetch(`/days?from=${range.from}&to=${range.to}`, { schema: z.array(dayTotalSchema) }),
  });
}

export function useDaysOff(range: DateRange, person?: string) {
  const search = entriesSearch(range, {}, person);

  return useQuery({
    queryKey: ["days-off", search],
    queryFn: () => apiFetch(`/days-off?${search}`, { schema: z.array(dayOffSchema) }),
  });
}

export function useMarkDayOff() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ date, reason }: DayOff) =>
      apiFetch(`/days-off/${date}`, { method: "PUT", body: { reason }, schema: dayOffSchema }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["days-off"] }),
  });
}

export function useRemoveDayOff() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (date: string) =>
      apiFetch(`/days-off/${date}`, { method: "DELETE", schema: noContent }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["days-off"] }),
  });
}

export function useRunningTimer() {
  return useQuery({
    queryKey: ["timer"],
    queryFn: () => apiFetch("/timer", { schema: entrySchema.nullable() }),
  });
}

export function useTitles(query: string) {
  return useQuery({
    queryKey: ["titles", query],
    queryFn: () =>
      apiFetch(`/titles?q=${encodeURIComponent(query)}`, {
        schema: z.array(titleSuggestionSchema),
      }),
    staleTime: 30_000,
  });
}

export function useInvalidateTracking() {
  const queryClient = useQueryClient();

  return () =>
    Promise.all(
      [["entries"], ["days"], ["timer"], ["titles"], TASKS_KEY].map((queryKey) =>
        queryClient.invalidateQueries({ queryKey }),
      ),
    );
}

export type TimerStart =
  Pick<EntryDraft, "title" | "ticket" | "note" | "projectId"> | { taskId: string; note: string };

type StartRequest = { input: TimerStart; onStarted?: (started: Entry) => void };

export function useStartTimer() {
  const invalidate = useInvalidateTracking();

  return useMutation({
    mutationFn: async ({ input, onStarted }: StartRequest) => {
      const result = await apiFetch("/timer/start", {
        method: "POST",
        body: input,
        schema: timerStartResponseSchema,
      });
      onStarted?.(result.started);

      return result;
    },
    onSuccess: invalidate,
  });
}

export function useStopTimer() {
  const invalidate = useInvalidateTracking();

  return useMutation({
    mutationFn: (endedAt?: string) =>
      apiFetch("/timer/stop", {
        method: "POST",
        body: endedAt ? { endedAt } : {},
        schema: entrySchema,
      }),
    onSuccess: invalidate,
  });
}

export type NewEntry =
  EntryDraft | (Pick<EntryDraft, "note" | "startedAt" | "endedAt"> & { taskId: string });

export function useCreateEntry() {
  const invalidate = useInvalidateTracking();

  return useMutation({
    mutationFn: (draft: NewEntry) =>
      apiFetch("/entries", { method: "POST", body: draft, schema: entrySchema }),
    onSuccess: invalidate,
  });
}

export function usePatchEntry() {
  const queryClient = useQueryClient();
  const invalidateAll = useInvalidateTracking();
  const invalidate = (_saved: Entry, { patch }: { patch: Partial<EntryDraft> }) =>
    Object.keys(patch).every((field) => field === "note")
      ? Promise.all(
          [["entries"], ["timer"]].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
        )
      : invalidateAll();

  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<EntryDraft> }) =>
      apiFetch(`/entries/${id}`, { method: "PATCH", body: patch, schema: entrySchema }),
    onSuccess: invalidate,
  });
}

export function useDeleteEntry() {
  const invalidate = useInvalidateTracking();

  return useMutation({
    mutationFn: (entry: Entry) =>
      apiFetch(`/entries/${entry.id}`, { method: "DELETE", schema: noContent }),
    onSuccess: invalidate,
  });
}
