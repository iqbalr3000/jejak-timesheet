import { z } from "zod";

import { MAX_DAILY_TARGET_MINUTES, MIN_DAILY_TARGET_MINUTES } from "./settings";
import { entryMinutes, localDate, type TimedEntry } from "./time";

export const setLimitSchema = z
  .object({
    dailyMinutes: z.number().int().min(MIN_DAILY_TARGET_MINUTES).max(MAX_DAILY_TARGET_MINUTES),
  })
  .strict();

export const clientLimitSchema = z.object({
  userId: z.string(),
  clientId: z.string(),
  validFrom: z.string(),
  dailyMinutes: z.number().nullable(),
});
export type ClientLimit = z.infer<typeof clientLimitSchema>;

export type ClientMinutes = { clientId: string | null; minutes: number };

export type ClientUsage = ClientMinutes & {
  limit: number | null;
  hasLimitSet: boolean;
};

type LimitRow = Pick<ClientLimit, "clientId" | "validFrom" | "dailyMinutes">;

export function limitOn(limits: LimitRow[], clientId: string, date: string): number | null {
  const applying = limits
    .filter((limit) => limit.clientId === clientId && limit.validFrom <= date)
    .sort((a, b) => b.validFrom.localeCompare(a.validFrom));

  return applying[0]?.dailyMinutes ?? null;
}

export function minutesByClient<Entry extends TimedEntry>(
  entries: Entry[],
  clientOf: (entry: Entry) => string | null,
  now: Date,
): ClientMinutes[] {
  const totals = new Map<string | null, number>();

  for (const entry of entries) {
    const clientId = clientOf(entry);
    totals.set(clientId, (totals.get(clientId) ?? 0) + entryMinutes(entry, now));
  }

  return [...totals].map(([clientId, minutes]) => ({ clientId, minutes }));
}

export function dayTotals<Entry extends TimedEntry>(
  entries: Entry[],
  timeZone: string,
  clientOf: (entry: Entry) => string | null,
  now: Date,
): { date: string; minutes: number; clients: ClientMinutes[] }[] {
  const byDay = new Map<string, Entry[]>();

  for (const entry of entries) {
    const date = localDate(entry.startedAt, timeZone);
    byDay.set(date, [...(byDay.get(date) ?? []), entry]);
  }

  return [...byDay].map(([date, ofDay]) => {
    const clients = minutesByClient(ofDay, clientOf, now);
    return { date, minutes: clients.reduce((sum, { minutes }) => sum + minutes, 0), clients };
  });
}

type UsageOn = {
  limits: LimitRow[];
  tracked: ClientMinutes[];
  date: string;
  isLimitedDay: boolean;
};

export function clientUsage({ limits, tracked, date, isLimitedDay }: UsageOn): ClientUsage[] {
  const minutesOf = new Map(tracked.map(({ clientId, minutes }) => [clientId, minutes]));
  const limited = limits
    .map(({ clientId }) => clientId)
    .filter((clientId) => limitOn(limits, clientId, date) !== null);

  return [...new Set([...minutesOf.keys(), ...limited])].map((clientId) => {
    const set = clientId === null ? null : limitOn(limits, clientId, date);

    return {
      clientId,
      minutes: minutesOf.get(clientId) ?? 0,
      limit: isLimitedDay ? set : null,
      hasLimitSet: set !== null,
    };
  });
}

export function isOver({ minutes, limit }: Pick<ClientUsage, "minutes" | "limit">): boolean {
  return limit !== null && minutes > limit;
}

export function mainClient(
  usage: ClientUsage[],
  runningClientId: string | null | undefined,
): ClientUsage | undefined {
  const byImportance = (a: ClientUsage, b: ClientUsage) =>
    Number(b.clientId === runningClientId) - Number(a.clientId === runningClientId) ||
    b.minutes - a.minutes ||
    Number(b.hasLimitSet) - Number(a.hasLimitSet);

  return [...usage].sort(byImportance)[0];
}
