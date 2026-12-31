import { AppError } from "@jejak/shared/errors";
import type { ValidationTargets } from "hono";
import { validator } from "hono/validator";
import type { z } from "zod";

type Issue = { path: PropertyKey[]; message: string };

function invalidRequest(issues: Issue[]): AppError {
  return new AppError("validation_failed", 400, "Invalid request", issues);
}

function findNulCharacter(value: unknown, path: string[] = []): string[] | null {
  if (typeof value === "string") {
    return value.includes("\0") ? path : null;
  }

  if (typeof value !== "object" || value === null) {
    return null;
  }

  for (const [key, child] of Object.entries(value)) {
    const found = findNulCharacter(child, [...path, key]);

    if (found) {
      return found;
    }
  }

  return null;
}

export function zValidate<Target extends keyof ValidationTargets, Schema extends z.ZodType>(
  target: Target,
  schema: Schema,
) {
  return validator(target, (value): z.output<Schema> => {
    const result = schema.safeParse(value);

    if (!result.success) {
      throw invalidRequest(
        result.error.issues.map((issue) => ({ path: issue.path, message: issue.message })),
      );
    }

    const nulPath = findNulCharacter(result.data);

    if (nulPath) {
      throw invalidRequest([{ path: nulPath, message: "must not contain a NUL character" }]);
    }

    return result.data;
  });
}
