import { z } from "zod";

export const errorCodes = [
  "validation_failed",
  "not_found",
  "overlap",
  "no_running_timer",
  "unauthorized",
  "invalid_credentials",
  "forbidden",
  "invalid_setup_code",
  "conflict",
  "setup_required",
  "setup_completed",
  "invite_invalid",
  "rate_limited",
  "payload_too_large",
  "db_unavailable",
  "internal",
] as const;

export type ErrorCode = (typeof errorCodes)[number];

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details?: unknown;

  constructor(code: ErrorCode, status: number, message: string, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export const errorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});

export type ErrorResponse = z.infer<typeof errorResponseSchema>;
