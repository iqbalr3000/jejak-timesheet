import type { Entry } from "@jejak/shared/entries";
import {
  type ClientLimit,
  type ClientMinutes,
  type ClientUsage,
  clientUsage,
  isOver,
  minutesByClient,
} from "@jejak/shared/limits";
import type { Project } from "@jejak/shared/projects";
import { formatDuration } from "@jejak/shared/time";

export const NO_CLIENT = "No client";

export function clientIdOf(projects: Project[], projectId: string | null): string | null {
  return projects.find((project) => project.id === projectId)?.client?.id ?? null;
}

export function clientName(projects: Project[], clientId: string | null): string {
  const project = projects.find(({ client }) => client !== null && client.id === clientId);
  return project?.client?.name ?? NO_CLIENT;
}

export function trackedByClient(entries: Entry[], projects: Project[], now: Date): ClientMinutes[] {
  const timed = entries.map(({ projectId, startedAt, endedAt }) => ({
    projectId,
    startedAt: new Date(startedAt),
    endedAt: endedAt ? new Date(endedAt) : null,
  }));

  return minutesByClient(timed, ({ projectId }) => clientIdOf(projects, projectId), now);
}

type UsageOf = {
  projects: Project[];
  limits: ClientLimit[];
  tracked: ClientMinutes[];
  date: string;
  isLimitedDay: boolean;
};

export function knownClientUsage({ projects, limits, ...day }: UsageOf): ClientUsage[] {
  const known = new Set(projects.flatMap(({ client }) => client?.id ?? []));

  return clientUsage({ ...day, limits: limits.filter(({ clientId }) => known.has(clientId)) });
}

export type ClientChoice = {
  date: string;
  runningId: string | undefined;
  clientId: string | null;
};

export function choiceHolds(
  choice: ClientChoice,
  date: string,
  runningId: string | undefined,
): boolean {
  const isTimerStarted = runningId !== undefined && runningId !== choice.runningId;

  return choice.date === date && !isTimerStarted;
}

export function leftText({ minutes, limit, hasLimitSet }: Omit<ClientUsage, "clientId">): string {
  if (limit === null) {
    return hasLimitSet ? "No limit (day off)" : "No daily limit";
  }

  if (minutes === limit) {
    return "Limit reached";
  }

  return minutes < limit
    ? `${formatDuration(limit - minutes)} to go`
    : `+${formatDuration(minutes - limit)} over`;
}

export function timeOfLimit({ minutes, limit }: Pick<ClientUsage, "minutes" | "limit">): string {
  return limit === null
    ? formatDuration(minutes)
    : `${formatDuration(minutes)} / ${formatDuration(limit)}`;
}

export function countOver(usage: ClientUsage[], exceptClientId?: string | null): number {
  return usage.filter((item) => isOver(item) && item.clientId !== exceptClientId).length;
}
