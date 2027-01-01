import "@fontsource-variable/inter";
import "./styles.css";

import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { ToastProvider } from "./components/toast";
import { leaveApp } from "./lib/access";
import { ApiError, hasErrorCode } from "./lib/api";
import { routeTree } from "./routeTree.gen";

let isLeaving = false;

async function leaveWhenSignedOut(error: Error): Promise<void> {
  const { href, pathname } = router.state.location;

  if (isLeaving || pathname === "/login" || !hasErrorCode(error, "unauthorized")) {
    return;
  }

  isLeaving = true;
  await leaveApp(queryClient, () =>
    router.navigate({ to: "/login", search: { redirect: href, expired: true }, replace: true }),
  );
  isLeaving = false;
}

const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: (error) => void leaveWhenSignedOut(error) }),
  mutationCache: new MutationCache({ onError: (error) => void leaveWhenSignedOut(error) }),
  // The server can be on this computer, so a browser that says it is offline may still reach it.
  defaultOptions: {
    mutations: { networkMode: "always" },
    queries: {
      networkMode: "always",
      refetchOnReconnect: true,
      retry: (failureCount, error) =>
        !(error instanceof ApiError && error.status < 500) && failureCount < 3,
    },
  },
});
const router = createRouter({ routeTree, context: { queryClient } });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

const root = document.getElementById("root");

if (!root) {
  throw new Error("#root element missing");
}

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
);
