export const PG_EXCLUSION_VIOLATION = "23P01";
export const PG_UNIQUE_VIOLATION = "23505";
export const PG_CHECK_VIOLATION = "23514";

type PgLikeError = { code?: unknown; constraint?: unknown; cause?: unknown };

function findPgError(error: unknown): PgLikeError | null {
  let current: unknown = error;

  while (current && typeof current === "object") {
    const candidate = current as PgLikeError;

    if (typeof candidate.code === "string" && /^[0-9A-Z]{5}$/.test(candidate.code)) {
      return candidate;
    }

    current = candidate.cause;
  }

  return null;
}

export function isPgViolation(error: unknown, code: string, constraint: string): boolean {
  const pgError = findPgError(error);
  return pgError?.code === code && pgError.constraint === constraint;
}
