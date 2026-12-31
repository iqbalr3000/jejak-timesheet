export const PG_EXCLUSION_VIOLATION = "23P01";
export const PG_UNIQUE_VIOLATION = "23505";
export const PG_CHECK_VIOLATION = "23514";

type PgLikeError = { code?: unknown; constraint?: unknown; cause?: unknown };

export function findInCauses<T>(error: unknown, matches: (value: unknown) => value is T): T | null {
  let current: unknown = error;

  while (current && typeof current === "object") {
    if (matches(current)) {
      return current;
    }

    current = "cause" in current ? current.cause : null;
  }

  return null;
}

function isPgError(value: unknown): value is PgLikeError {
  const { code } = value as PgLikeError;
  return typeof code === "string" && /^[0-9A-Z]{5}$/.test(code);
}

export function findPgError(error: unknown): PgLikeError | null {
  return findInCauses(error, isPgError);
}

export function isPgViolation(error: unknown, code: string, constraint: string): boolean {
  const pgError = findPgError(error);
  return pgError?.code === code && pgError.constraint === constraint;
}
