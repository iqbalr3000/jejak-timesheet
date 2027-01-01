import type { Settings } from "@jejak/shared/settings";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";

import { hasErrorCode } from "./api";
import { acceptSettings, fetchSettings, SETTINGS_KEY } from "./queries";
import { keepTextsOnlyFor } from "./unsaved-text";

export type Access = "signed_in" | "signed_out" | "setup_required" | "unknown";

export async function checkAccess(queryClient: QueryClient): Promise<Access> {
  if (queryClient.getQueryData(SETTINGS_KEY)) {
    return "signed_in";
  }

  try {
    const settings = await fetchSettings();
    queryClient.setQueryData(SETTINGS_KEY, acceptSettings(queryClient, settings));
    return "signed_in";
  } catch (error) {
    if (hasErrorCode(error, "unauthorized")) {
      return "signed_out";
    }

    return hasErrorCode(error, "setup_required") ? "setup_required" : "unknown";
  }
}

export function safeRedirectPath(value: string | undefined): string {
  // Browsers drop control characters and read "\" as "/", so "/\t/evil.example" leaves the app.
  const isUnsafe = [...(value ?? "")].some(
    (char) => char === "\\" || char < " " || char === "\u007f",
  );

  if (!value?.startsWith("/") || value.startsWith("//") || isUnsafe) {
    return "/";
  }

  return value;
}

export function switchAccount(queryClient: QueryClient, settings: Settings): void {
  queryClient.clear();
  keepTextsOnlyFor(settings.id);
  queryClient.setQueryData(SETTINGS_KEY, settings);
}

export function useEnterApp() {
  const queryClient = useQueryClient();
  const router = useRouter();

  return (settings: Settings, redirect?: string) => {
    switchAccount(queryClient, settings);
    router.history.replace(safeRedirectPath(redirect));
  };
}

export async function leaveApp(
  queryClient: QueryClient,
  goToLogin: () => Promise<void>,
): Promise<void> {
  // The login page sends people with cached settings back into the app.
  queryClient.removeQueries({ queryKey: SETTINGS_KEY });
  await goToLogin();
  queryClient.clear();
}
