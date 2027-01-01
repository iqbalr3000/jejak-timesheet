import {
  type CreateProjectInput,
  clientSchema,
  type PatchProjectInput,
  projectSchema,
  unassignedEntriesSchema,
} from "@jejak/shared/projects";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import { apiFetch } from "./api";

const PROJECTS_KEY = ["projects"];

export function useProjects() {
  return useQuery({
    queryKey: PROJECTS_KEY,
    queryFn: () => apiFetch("/projects", { schema: z.array(projectSchema) }),
  });
}

export function useUnassignedEntries({ enabled }: { enabled: boolean }) {
  return useQuery({
    queryKey: ["entries", "unassigned"],
    queryFn: () => apiFetch("/projects/unassigned-entries", { schema: unassignedEntriesSchema }),
    enabled,
    // The answer decides a question that is asked once, so an older count must not be reused.
    gcTime: 0,
  });
}

function useRefreshProjects() {
  const queryClient = useQueryClient();

  return () =>
    Promise.all(
      [PROJECTS_KEY, ["entries"], ["timer"]].map((queryKey) =>
        queryClient.invalidateQueries({ queryKey }),
      ),
    );
}

export function useCreateProject() {
  const refresh = useRefreshProjects();

  return useMutation({
    mutationFn: (body: CreateProjectInput) =>
      apiFetch("/projects", { method: "POST", body, schema: projectSchema }),
    onSuccess: refresh,
  });
}

export function usePatchProject() {
  const refresh = useRefreshProjects();

  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: PatchProjectInput }) =>
      apiFetch(`/projects/${id}`, { method: "PATCH", body: patch, schema: projectSchema }),
    onSuccess: refresh,
  });
}

export function useRenameClient() {
  const refresh = useRefreshProjects();

  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      apiFetch(`/clients/${id}`, { method: "PATCH", body: { name }, schema: clientSchema }),
    onSuccess: refresh,
  });
}
