import {
  type AcceptInvite,
  apiTokenSchema,
  createdApiTokenSchema,
  inviteLinkSchema,
  invitePreviewSchema,
  pendingInviteSchema,
  personSchema,
  type SetupRequest,
} from "@jejak/shared/auth";
import { settingsSchema } from "@jejak/shared/settings";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import { apiFetch } from "./api";
import { noContent } from "./queries";

const PEOPLE_KEY = ["people"];
const INVITES_KEY = ["invites"];
const TOKENS_KEY = ["tokens"];

export function useSetup() {
  return useMutation({
    mutationFn: (body: SetupRequest) =>
      apiFetch("/setup", { method: "POST", body, schema: settingsSchema }),
  });
}

export function useLogin() {
  return useMutation({
    mutationFn: (body: { email: string; password: string }) =>
      apiFetch("/auth/login", { method: "POST", body, schema: settingsSchema }),
  });
}

export function useLogout() {
  return useMutation({
    mutationFn: () => apiFetch("/auth/logout", { method: "POST", schema: noContent }),
  });
}

export function fetchInvitePreview(token: string) {
  return apiFetch(`/invites/${encodeURIComponent(token)}`, { schema: invitePreviewSchema });
}

export function useAcceptInvite(token: string) {
  return useMutation({
    mutationFn: (body: AcceptInvite) =>
      apiFetch(`/invites/${encodeURIComponent(token)}/accept`, {
        method: "POST",
        body,
        schema: settingsSchema,
      }),
  });
}

export function usePeople() {
  return useQuery({
    queryKey: PEOPLE_KEY,
    queryFn: () => apiFetch("/people", { schema: z.array(personSchema) }),
  });
}

export function useSetPersonActive() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiFetch(`/team/people/${id}`, { method: "PATCH", body: { isActive }, schema: personSchema }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: PEOPLE_KEY }),
  });
}

export function useCreateResetLink() {
  return useMutation({
    mutationFn: (personId: string) =>
      apiFetch(`/team/people/${personId}/reset-link`, { method: "POST", schema: inviteLinkSchema }),
  });
}

export function usePendingInvites() {
  return useQuery({
    queryKey: INVITES_KEY,
    queryFn: () => apiFetch("/team/invites", { schema: z.array(pendingInviteSchema) }),
  });
}

export function useCreateInvite() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (email: string) =>
      apiFetch("/team/invites", { method: "POST", body: { email }, schema: inviteLinkSchema }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: INVITES_KEY }),
  });
}

export function useRevokeInvite() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/team/invites/${id}`, { method: "DELETE", schema: noContent }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: INVITES_KEY }),
  });
}

export function useApiTokens() {
  return useQuery({
    queryKey: TOKENS_KEY,
    queryFn: () => apiFetch("/tokens", { schema: z.array(apiTokenSchema) }),
  });
}

export function useCreateApiToken() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (name: string) =>
      apiFetch("/tokens", { method: "POST", body: { name }, schema: createdApiTokenSchema }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: TOKENS_KEY }),
  });
}

export function useDeleteApiToken() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => apiFetch(`/tokens/${id}`, { method: "DELETE", schema: noContent }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: TOKENS_KEY }),
  });
}
