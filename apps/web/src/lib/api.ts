import { type ErrorCode, errorResponseSchema } from "@jejak/shared/errors";
import type { z } from "zod";

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: unknown;

  constructor(code: string, status: number, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

type ApiFetchInit<Schema extends z.ZodType> = Omit<RequestInit, "body"> & {
  schema: Schema;
  body?: unknown;
};

export async function apiFetch<Schema extends z.ZodType>(
  path: string,
  { schema, body, headers, ...init }: ApiFetchInit<Schema>,
): Promise<z.output<Schema>> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: body === undefined ? headers : { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload: unknown = res.status === 204 ? undefined : await res.json().catch(() => undefined);

  if (!res.ok) {
    const parsed = errorResponseSchema.safeParse(payload);

    if (parsed.success) {
      const { code, message, details } = parsed.data.error;
      throw new ApiError(code, res.status, message, details);
    }

    throw new ApiError("internal", res.status, `Request failed with status ${res.status}`);
  }

  return schema.parse(payload);
}

export function hasErrorCode(error: unknown, code: ErrorCode): boolean {
  return error instanceof ApiError && error.code === code;
}

export function wasRefused(error: unknown): error is ApiError {
  return error instanceof ApiError && error.status < 500;
}

export class NoteNotSavedError extends Error {}

export function errorMessage(error: unknown): string {
  if (error instanceof NoteNotSavedError || wasRefused(error)) {
    return error.message;
  }

  return "Can't reach Jejak's server. Check your connection and try again.";
}

export function fieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError) || !Array.isArray(error.details)) {
    return {};
  }

  const errors: Record<string, string> = {};

  for (const issue of error.details as { path?: unknown[]; message?: string }[]) {
    const field = issue.path?.[0];

    if (typeof field === "string" && issue.message) {
      errors[field] = issue.message;
    }
  }

  return errors;
}
