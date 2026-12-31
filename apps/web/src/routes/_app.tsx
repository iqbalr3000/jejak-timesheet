import { createFileRoute, Outlet, redirect, useLocation } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";

import { AlertBox } from "@/components/alert-box";
import { RunningEntryProvider } from "@/components/running-entry";
import { OpenSidebarContext, SheetPage } from "@/components/sheet-page";
import { SidebarContent, SidebarDrawer } from "@/components/sidebar";
import { TimerBar } from "@/components/timer-bar";
import { checkAccess } from "@/lib/access";
import { todayIn } from "@/lib/dates";
import { useSettings } from "@/lib/queries";
import { applyTheme } from "@/lib/theme";

export const Route = createFileRoute("/_app")({
  beforeLoad: async ({ context, location }) => {
    const access = await checkAccess(context.queryClient);

    if (access === "setup_required") {
      throw redirect({ to: "/setup", replace: true });
    }

    if (access === "signed_out") {
      const search = location.href === "/" ? {} : { redirect: location.href };
      throw redirect({ to: "/login", search, replace: true });
    }
  },
  component: AppShell,
});

function AppShell() {
  const settings = useSettings();
  const theme = settings.data?.theme;
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const openDrawer = useCallback(() => setIsDrawerOpen(true), []);
  const closeDrawer = useCallback(() => setIsDrawerOpen(false), []);
  const { pathname, search } = useLocation();
  const viewedDate = "date" in search ? search.date : undefined;
  const hasTimerCard =
    pathname === "/" &&
    (!viewedDate || (settings.data && viewedDate === todayIn(settings.data.timezone)));

  useEffect(() => {
    if (theme) {
      applyTheme(theme);
    }
  }, [theme]);

  return (
    <OpenSidebarContext value={openDrawer}>
      <div className="grid h-dvh grid-cols-[minmax(0,1fr)] desk:grid-cols-[232px_minmax(0,1fr)] print:block print:h-auto">
        <div className="hidden min-h-0 flex-col overflow-y-auto py-3 pr-2 pl-3 desk:flex print:hidden">
          <SidebarContent settings={settings.data} />
        </div>
        <main className="flex min-h-0 flex-col overflow-hidden bg-bg desk:my-2 desk:mr-2 desk:ml-1 desk:rounded-xl desk:border desk:border-line print:m-0 print:block print:overflow-visible print:border-0">
          {settings.isError ? (
            <SheetPage title="Jejak">
              <AlertBox>
                Can't reach Jejak's server. Check that it runs (`docker compose up -d`), then
                reload.
              </AlertBox>
            </SheetPage>
          ) : (
            <RunningEntryProvider>
              <Outlet />
              {!hasTimerCard && <TimerBar />}
            </RunningEntryProvider>
          )}
        </main>
      </div>
      <SidebarDrawer settings={settings.data} isOpen={isDrawerOpen} onClose={closeDrawer} />
    </OpenSidebarContext>
  );
}
