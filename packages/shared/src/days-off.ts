import { z } from "zod";

import { dateInput } from "./entries";

export const MAX_REASON_LENGTH = 100;

export const dayOffParamSchema = z.object({ date: dateInput });

export const markDayOffSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .max(MAX_REASON_LENGTH, { error: `must be at most ${MAX_REASON_LENGTH} characters` })
      .default(""),
  })
  .strict();

export const dayOffSchema = z.object({ date: z.string(), reason: z.string() });
export type DayOff = z.infer<typeof dayOffSchema>;

export function dayOffLabel(dayOff: DayOff): string {
  return dayOff.reason ? `Day off: ${dayOff.reason}` : "Day off";
}
