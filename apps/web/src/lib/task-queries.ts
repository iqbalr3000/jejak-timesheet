import { entrySchema, type TimerStartResponse } from "@jejak/shared/entries";
import type { StatusChange } from "@jejak/shared/task-status";
import {
  createdSubtasksSchema,
  type createTaskSchema,
  type DoneScope,
  type ProjectTasks,
  patchTaskResponseSchema,
  type patchTaskSchema,
  projectTasksSchema,
  searchResultsSchema,
  type Task,
  type TaskDetail,
  taskDetailSchema,
  taskSchema,
} from "@jejak/shared/tasks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import { apiFetch } from "./api";
import { noContent, TASKS_KEY, useInvalidateTracking } from "./queries";
import { changeTaskInList } from "./tasks";
import { keepText, TIMER_NOTE } from "./unsaved-text";

const REFRESH_MS = 60_000;
const PROJECT_TASKS_KEY = [...TASKS_KEY, "project"];
const TASK_DETAIL_KEY = [...TASKS_KEY, "detail"];

export type NewTask = z.input<typeof createTaskSchema>;
export type TaskPatch = z.input<typeof patchTaskSchema>;

export function useProjectTasks(projectId: string, done: DoneScope) {
  return useQuery({
    queryKey: [...PROJECT_TASKS_KEY, projectId, done],
    queryFn: () =>
      apiFetch(`/projects/${projectId}/tasks?done=${done}`, { schema: projectTasksSchema }),
    refetchInterval: REFRESH_MS,
  });
}

export function useOwnTasks() {
  return useQuery({
    queryKey: [...TASKS_KEY, "own"],
    queryFn: () => apiFetch("/tasks?assignee=me", { schema: z.array(taskSchema) }),
    refetchInterval: REFRESH_MS,
  });
}

export function fetchTask(ref: string) {
  return apiFetch(`/tasks/${encodeURIComponent(ref)}`, { schema: taskDetailSchema });
}

export function useTask(ref: string) {
  return useQuery({
    queryKey: [...TASK_DETAIL_KEY, ref],
    queryFn: () => fetchTask(ref),
    refetchInterval: REFRESH_MS,
  });
}

export function useOpenTaskSearch(query: string) {
  return useQuery({
    queryKey: [...TASKS_KEY, "open", query],
    queryFn: () =>
      apiFetch(`/tasks?q=${encodeURIComponent(query)}`, { schema: z.array(taskSchema) }),
    enabled: query !== "",
  });
}

export function useSearch(query: string) {
  return useQuery({
    queryKey: [...TASKS_KEY, "search", query],
    queryFn: () =>
      apiFetch(`/search?q=${encodeURIComponent(query)}`, { schema: searchResultsSchema }),
  });
}

export function useLabels() {
  return useQuery({
    queryKey: [...TASKS_KEY, "labels"],
    queryFn: () => apiFetch("/tasks/labels", { schema: z.array(z.string()) }),
  });
}

function useRefreshTasks() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: TASKS_KEY });
}

export function useCreateTask() {
  const refresh = useRefreshTasks();

  return useMutation({
    mutationFn: ({ projectId, task }: { projectId: string; task: NewTask }) =>
      apiFetch(`/projects/${projectId}/tasks`, {
        method: "POST",
        body: task,
        schema: taskDetailSchema,
      }),
    onSuccess: refresh,
  });
}

export function useCreateSubtasks() {
  const refresh = useRefreshTasks();

  return useMutation({
    mutationFn: ({ parentId, titles }: { parentId: string; titles: string[] }) =>
      apiFetch(`/tasks/${parentId}/subtasks`, {
        method: "POST",
        body: { subtasks: titles.map((title) => ({ title })) },
        schema: createdSubtasksSchema,
      }),
    onSuccess: refresh,
  });
}

type PatchedTask = Pick<Task, "id"> & Partial<Pick<Task, "subtaskCount" | "doneSubtaskCount">>;

function visibleChange(task: PatchedTask, patch: TaskPatch): Partial<Task> {
  const { status, assigneeId, dueDate, priority, labels } = patch;
  const mayBeRefused = status === "done" && task.doneSubtaskCount !== task.subtaskCount;

  return {
    ...(status !== undefined && !mayBeRefused && { status }),
    ...(assigneeId !== undefined && { assigneeId }),
    ...(dueDate !== undefined && { dueDate }),
    ...(priority !== undefined && { priority }),
    ...(labels !== undefined && { labels }),
  };
}

export function usePatchTask() {
  const queryClient = useQueryClient();
  const refresh = useRefreshTasks();
  const refreshTracking = useInvalidateTracking();

  return useMutation({
    mutationFn: ({ task, patch }: { task: PatchedTask; patch: TaskPatch }) =>
      apiFetch(`/tasks/${task.id}`, {
        method: "PATCH",
        body: patch,
        schema: patchTaskResponseSchema,
      }),
    onMutate: async ({ task, patch }) => {
      await queryClient.cancelQueries({ queryKey: TASKS_KEY });
      const before = queryClient.getQueriesData({ queryKey: TASKS_KEY });
      const change = visibleChange(task, patch);

      queryClient.setQueriesData<ProjectTasks>(
        { queryKey: PROJECT_TASKS_KEY },
        (current) =>
          current && { ...current, tasks: changeTaskInList(current.tasks, task.id, change) },
      );
      queryClient.setQueriesData<TaskDetail>(
        { queryKey: TASK_DETAIL_KEY },
        (current) => current && changeTaskInList([current], task.id, change)[0],
      );

      return { before };
    },
    onError: (_error, _variables, context) => {
      for (const [queryKey, data] of context?.before ?? []) {
        queryClient.setQueryData(queryKey, data);
      }
    },
    onSettled: (saved) => (saved?.stopped ? refreshTracking() : refresh()),
  });
}

export function useUndoStatus() {
  const refreshTracking = useInvalidateTracking();

  return useMutation({
    mutationFn: (body: { changed: StatusChange[]; resumeEntryId?: string }) =>
      apiFetch("/tasks/undo-status", { method: "POST", body, schema: noContent }),
    onSettled: refreshTracking,
  });
}

export function useDeleteTask() {
  const queryClient = useQueryClient();
  const refreshTracking = useInvalidateTracking();

  return useMutation({
    mutationFn: ({ id }: { id: string; key: string }) =>
      apiFetch(`/tasks/${id}`, { method: "DELETE", schema: noContent }),
    onSuccess: (_result, { key }) => {
      queryClient.removeQueries({ queryKey: [...TASK_DETAIL_KEY, key], type: "inactive" });
      return refreshTracking();
    },
  });
}

export function useUndoSubtasks() {
  const refresh = useRefreshTasks();

  return useMutation({
    mutationFn: async ({ subtasks, changed }: z.output<typeof createdSubtasksSchema>) => {
      for (const { id } of subtasks) {
        await apiFetch(`/tasks/${id}`, { method: "DELETE", schema: noContent });
      }

      if (changed.length > 0) {
        await apiFetch("/tasks/undo-status", {
          method: "POST",
          body: { changed },
          schema: noContent,
        });
      }
    },
    onSettled: refresh,
  });
}

export function useUndoStart() {
  const refreshTracking = useInvalidateTracking();

  return useMutation({
    mutationFn: ({ started, stopped, changed }: TimerStartResponse) =>
      apiFetch("/timer/undo-start", {
        method: "POST",
        body: { startedEntryId: started.id, stoppedEntryId: stopped?.id, changed },
        schema: entrySchema,
      }),
    onSuccess: ({ note }) => {
      if (note !== "") {
        keepText(TIMER_NOTE, note);
      }
    },
    onSettled: refreshTracking,
  });
}

export function useResumeTimer() {
  const refreshTracking = useInvalidateTracking();

  return useMutation({
    mutationFn: (entryId: string) =>
      apiFetch("/timer/resume", { method: "POST", body: { entryId }, schema: entrySchema }),
    onSettled: refreshTracking,
  });
}
