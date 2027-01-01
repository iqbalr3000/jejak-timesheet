import { createFileRoute, Outlet, redirect, useLocation } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { z } from "zod";

import { AlertBox } from "@/components/alert-box";
import { EditEntryProvider } from "@/components/edit-entry";
import { EditEntryDialog } from "@/components/edit-entry-dialog";
import { NewProjectContext } from "@/components/new-project-context";
import { NewTaskProvider } from "@/components/new-task";
import { ProjectDialog } from "@/components/project-dialog";
import { RunningEntryProvider } from "@/components/running-entry";
import { SearchDialog } from "@/components/search-dialog";
import { OpenSidebarContext, SheetPage } from "@/components/sheet-page";
import { SidebarContent, SidebarDrawer } from "@/components/sidebar";
import { TaskActionsProvider } from "@/components/task-actions";
import { TimerBar } from "@/components/timer-bar";
import { checkAccess } from "@/lib/access";
import { todayIn } from "@/lib/dates";
import { useSettings } from "@/lib/queries";
import { applyTheme } from "@/lib/theme";

const searchSchema = z.object({ task: z.string().optional().catch(undefined) });

export const Route = createFileRoute("/_app")({
  validateSearch: searchSchema,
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
  component: AppOfAccount,
});

function AppOfAccount() {
  const { data, refetch } = useSettings();

  // Two windows side by side both stay visible, so only the focus tells that this one is used again.
  useEffect(() => {
    const checkAccount = () => void refetch({ cancelRefetch: false });
    window.addEventListener("focus", checkAccount);
    return () => window.removeEventListener("focus", checkAccount);
  }, [refetch]);

  return <AppShell key={data?.id} />;
}

function AppShell() {
  const settings = useSettings();
  const theme = settings.data?.theme;
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const openDrawer = useCallback(() => setIsDrawerOpen(true), []);
  const closeDrawer = useCallback(() => setIsDrawerOpen(false), []);
  const [isCreatingProject, setIsCreatingProject] = useState(false);
  const newProject = () => {
    closeDrawer();
    setIsCreatingProject(true);
  };
  const [isSearching, setIsSearching] = useState(false);
  const closeSearch = useCallback(() => setIsSearching(false), []);
  const openSearch = useCallback(() => {
    closeDrawer();
    setIsSearching(true);
  }, [closeDrawer]);
  const { pathname, search } = useLocation();
  const viewedDate = "date" in search ? search.date : undefined;
  const hasTimerCard =
    pathname === "/day" &&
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
          <SidebarContent
            settings={settings.data}
            onNewProject={newProject}
            onSearch={openSearch}
          />
        </div>
        <main className="flex min-h-0 flex-col overflow-hidden bg-bg desk:my-2 desk:mr-2 desk:ml-1 desk:rounded-xl desk:border desk:border-line print:m-0 print:block print:overflow-visible print:border-0">
          {settings.isError && !settings.data ? (
            <SheetPage title="Jejak">
              <AlertBox>
                Can't reach Jejak's server. Check that it runs (`docker compose up -d`), then
                reload.
              </AlertBox>
            </SheetPage>
          ) : (
            <EditEntryProvider>
              <RunningEntryProvider>
                <TaskActionsProvider>
                  <NewTaskProvider>
                    <NewProjectContext value={newProject}>
                      <Outlet />
                      {!hasTimerCard && <TimerBar />}
                      <EditEntryDialog />
                    </NewProjectContext>
                  </NewTaskProvider>
                </TaskActionsProvider>
              </RunningEntryProvider>
            </EditEntryProvider>
          )}
        </main>
      </div>
      <SidebarDrawer
        settings={settings.data}
        isOpen={isDrawerOpen}
        onNewProject={newProject}
        onSearch={openSearch}
        onClose={closeDrawer}
      />
      <SearchDialog isOpen={isSearching} onOpen={openSearch} onClose={closeSearch} />
      <ProjectDialog
        mode={isCreatingProject ? { kind: "create" } : null}
        onClose={() => setIsCreatingProject(false)}
      />
    </OpenSidebarContext>
  );
}
