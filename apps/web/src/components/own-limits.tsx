import { limitOn } from "@jejak/shared/limits";
import type { Settings } from "@jejak/shared/settings";
import { formatDuration } from "@jejak/shared/time";
import { Link } from "@tanstack/react-router";

import { errorMessage } from "@/lib/api";
import { todayIn } from "@/lib/dates";
import { useLimits } from "@/lib/limit-queries";
import { useProjects } from "@/lib/project-queries";
import { clientsOf } from "@/lib/projects";

export function OwnLimits({ settings }: { settings: Settings }) {
  const clients = clientsOf(useProjects().data ?? []);
  const limits = useLimits();
  const today = todayIn(settings.timezone);
  const own = (limits.data ?? []).filter(({ userId }) => userId === settings.id);
  const current = clients.flatMap((client) => {
    const minutes = limitOn(own, client.id, today);
    return minutes === null ? [] : [{ ...client, minutes }];
  });

  return (
    <div>
      <p className="label">Your daily limits</p>
      {limits.isError && (
        <p role="alert" className="text-danger">
          {errorMessage(limits.error)}
        </p>
      )}
      {limits.data && current.length === 0 && <p>None.</p>}
      <ul>
        {current.map(({ id, name, minutes }) => (
          <li key={id} className="flex min-h-8 items-center justify-between gap-4">
            <span className="min-w-0 wrap-anywhere">{name}</span>
            <span className="flex-none tabular-nums">{formatDuration(minutes)} a day</span>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-sm text-muted">
        {settings.role === "owner" ? (
          <Link to="/team" className="text-accent hover:underline">
            Change them in Team
          </Link>
        ) : (
          "The owner sets these."
        )}
      </p>
    </div>
  );
}
