import { z } from "zod";

import { roles } from "./auth";

export const themes = ["system", "light", "dark"] as const;
export type Theme = (typeof themes)[number];

export const MIN_DAILY_TARGET_MINUTES = 30;
export const MAX_DAILY_TARGET_MINUTES = 1440;

export function isValidTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch (error) {
    if (error instanceof RangeError) {
      return false;
    }
    throw error;
  }
}

const isoWeekday = z.number().int().min(1).max(7);

export const settingsSchema = z.object({
  id: z.string(),
  email: z.string(),
  role: z.enum(roles),
  name: z.string(),
  client: z.string(),
  dailyTargetMinutes: z.number().int(),
  workDays: z.array(isoWeekday),
  timezone: z.string(),
  theme: z.enum(themes),
});

export type Settings = z.infer<typeof settingsSchema>;

export const settingsPatchSchema = z
  .object({
    name: z.string().trim().max(100),
    client: z.string().trim().max(100),
    dailyTargetMinutes: z
      .number()
      .int()
      .min(MIN_DAILY_TARGET_MINUTES)
      .max(MAX_DAILY_TARGET_MINUTES),
    workDays: z
      .array(isoWeekday)
      .min(1)
      .refine((days) => new Set(days).size === days.length, { error: "must not repeat a day" })
      .transform((days) => [...days].sort((a, b) => a - b)),
    timezone: z.string().refine(isValidTimeZone, { error: "must be an IANA timezone" }),
    theme: z.enum(themes),
  })
  .partial()
  .strict();

export type SettingsPatch = z.infer<typeof settingsPatchSchema>;
