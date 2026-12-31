import { clientLimitSchema } from "@jejak/shared/limits";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import { apiFetch } from "./api";
import { noContent } from "./queries";

export const LIMITS_KEY = ["limits"];

type LimitKey = { userId: string; clientId: string };

const limitPath = ({ userId, clientId }: LimitKey) => `/people/${userId}/limits/${clientId}`;

export function useLimits() {
  return useQuery({
    queryKey: LIMITS_KEY,
    queryFn: () => apiFetch("/limits", { schema: z.array(clientLimitSchema) }),
  });
}

export function useSaveLimit() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ dailyMinutes, ...key }: LimitKey & { dailyMinutes: number | null }) => {
      if (dailyMinutes === null) {
        await apiFetch(limitPath(key), { method: "DELETE", schema: noContent });
      } else {
        await apiFetch(limitPath(key), {
          method: "PUT",
          body: { dailyMinutes },
          schema: clientLimitSchema,
        });
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: LIMITS_KEY }),
  });
}
