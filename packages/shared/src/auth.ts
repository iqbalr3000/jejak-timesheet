import { z } from "zod";

export const roles = ["owner", "member"] as const;
export type Role = (typeof roles)[number];

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, { error: "Use at most 254 characters" })
  .pipe(z.email({ error: "Enter a valid email" }));

export const passwordSchema = z
  .string()
  .min(12, { error: "Use at least 12 characters" })
  .max(256, { error: "Use at most 256 characters" });

export const personNameSchema = z
  .string()
  .trim()
  .min(1, { error: "Enter a name" })
  .max(100, { error: "Use at most 100 characters" });

export const setupStatusSchema = z.object({ completed: z.boolean() });

export const setupRequestSchema = z.strictObject({
  code: z.string().trim().min(1, { error: "Enter the setup code" }),
  name: personNameSchema,
  email: emailSchema,
  password: passwordSchema,
});

export type SetupRequest = z.infer<typeof setupRequestSchema>;

export const loginRequestSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1, { error: "Enter your password" }).max(256),
});
