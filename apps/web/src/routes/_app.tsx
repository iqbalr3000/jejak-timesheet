import { createFileRoute, Link, Outlet, redirect, useLocation } from "@tanstack/react-router";
import { useEffect } from "react";

import { LogoIcon } from "@/components/icons";
import { RunningPill } from "@/components/running-pill";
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

const navItems = [
  { to: "/", label: "Today" },
  { to: "/calendar", label: "Calendar" },
  { to: "/report", label: "Report" },
  { to: "/team", label: "Team" },
  { to: "/settings", label: "Settings" },
] as const;

function AppShell() {
  const settings = useSettings();
  const theme = settings.data?.theme;
  const isOwner = settings.data?.role === "owner";
  const visibleItems = navItems.filter((item) => item.to !== "/team" || isOwner);
  const { pathname, search } = useLocation();
  const viewedDate = "date" in search ? search.date : undefined;
  const isOnToday =
    pathname === "/" &&
    (!viewedDate || (settings.data && viewedDate === todayIn(settings.data.timezone)));

  useEffect(() => {
    if (theme) {
      applyTheme(theme);
    }
  }, [theme]);

  return (
    <>
      <header className="border-b print:hidden border-line bg-bg sm:sticky sm:top-0 sm:z-10">
        <div className="mx-auto flex min-h-16 max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-5 py-2 sm:px-8">
          <Link
            to="/"
            className="flex items-center gap-2 font-display text-xl font-semibold text-ink"
          >
            <LogoIcon />
            jejak
          </Link>
          <nav aria-label="Main" className="flex flex-wrap gap-1">
            {visibleItems.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                activeOptions={{ exact: true, includeSearch: false }}
                className="flex min-h-11 items-center rounded-lg px-3 font-medium text-muted aria-[current=page]:bg-surface aria-[current=page]:text-ink sm:px-3.5"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          {!isOnToday && <RunningPill />}
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 pt-8 pb-20 sm:px-8 sm:pt-10 print:max-w-none print:p-0">
        {settings.isError ? (
          <p role="alert" className="rounded-lg bg-danger-soft p-4 text-danger">
            Can't reach Jejak's server. Check that it runs (`docker compose up -d`), then reload.
          </p>
        ) : (
          <Outlet />
        )}
      </main>
    </>
  );
}
