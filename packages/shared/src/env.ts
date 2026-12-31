import { z } from "zod";

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function isLocalHostname(hostname: string): boolean {
  return LOCAL_HOSTNAMES.has(hostname);
}

const publicUrlSchema = z
  .url({ protocol: /^https?$/, error: "must be a full address like https://jejak.example.com" })
  .transform((value) => new URL(value))
  .refine((url) => url.protocol === "https:" || isLocalHostname(url.hostname), {
    error: "must start with https:// unless it is localhost",
  })
  .refine((url) => url.href === `${url.origin}/`, {
    error: "must be only the address, without a path",
  })
  .transform((url) => url.origin);

const envSchema = z.object({
  DATABASE_URL: z
    .string({ error: "is required" })
    .refine((value) => /^postgres(ql)?:\/\//.test(value), {
      error: "must be a postgres:// or postgresql:// URL",
    }),
  PORT: z.coerce.number().int().min(1).max(65535).default(3100),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  NODE_ENV: z.enum(["development", "production", "test"]).default("production"),
  PUBLIC_URL: publicUrlSchema.prefault("http://localhost:3100"),
});

export type Env = z.infer<typeof envSchema>;

export class EnvError extends Error {
  readonly lines: string[];

  constructor(lines: string[]) {
    super(`Invalid environment:\n${lines.join("\n")}`);
    this.name = "EnvError";
    this.lines = lines;
  }
}

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);

  if (result.success) {
    return result.data;
  }

  const lines = result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
  throw new EnvError(lines);
}
