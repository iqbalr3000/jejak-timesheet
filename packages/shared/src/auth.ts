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

export const personSchema = z.object({
  id: z.string(),
  name: z.string(),
  isActive: z.boolean(),
  email: z.string().optional(),
  role: z.enum(roles).optional(),
  timezone: z.string().optional(),
});

export type Person = z.infer<typeof personSchema>;

export const personPatchSchema = z.strictObject({ isActive: z.boolean() });

export const inviteKinds = ["invite", "password_reset"] as const;
export type InviteKind = (typeof inviteKinds)[number];

export const createInviteSchema = z.strictObject({ email: emailSchema });

export const inviteLinkSchema = z.object({ url: z.string(), expiresAt: z.string() });
export type InviteLink = z.infer<typeof inviteLinkSchema>;

export const pendingInviteSchema = z.object({
  id: z.string(),
  email: z.string(),
  createdAt: z.string(),
  expiresAt: z.string(),
});

export type PendingInvite = z.infer<typeof pendingInviteSchema>;

export const invitePreviewSchema = z.object({
  kind: z.enum(inviteKinds),
  email: z.string(),
  name: z.string().nullable(),
});

export type InvitePreview = z.infer<typeof invitePreviewSchema>;

export const acceptInviteSchema = z.strictObject({
  name: personNameSchema.optional(),
  password: passwordSchema,
});

export type AcceptInvite = z.infer<typeof acceptInviteSchema>;

export const createApiTokenSchema = z.strictObject({ name: personNameSchema });

export const apiTokenSchema = z.object({
  id: z.string(),
  name: z.string(),
  createdAt: z.string(),
  lastUsedAt: z.string().nullable(),
});

export type ApiToken = z.infer<typeof apiTokenSchema>;

export const createdApiTokenSchema = apiTokenSchema.extend({ token: z.string() });
export type CreatedApiToken = z.infer<typeof createdApiTokenSchema>;
