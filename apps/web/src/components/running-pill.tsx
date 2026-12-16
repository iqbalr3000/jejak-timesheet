import { Link } from "@tanstack/react-router";

import { formatElapsed } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { useRunningTimer } from "@/lib/queries";

export function RunningPill() {
  const running = useRunningTimer().data;
  const now = useNow();

  if (!running) {
    return null;
  }

  return (
    <Link
      to="/"
      className="ml-auto flex min-h-11 items-center gap-2 rounded-full bg-accent-soft px-3 font-semibold text-accent"
    >
      <span
        className="size-2 rounded-full motion-safe:animate-pulse bg-accent"
        aria-hidden="true"
      />
      <span className="tabular-nums">{formatElapsed(new Date(running.startedAt), now)}</span>
      <span className="max-w-40 truncate">{running.title}</span>
    </Link>
  );
}
