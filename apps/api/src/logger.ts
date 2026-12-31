import { DrizzleQueryError } from "drizzle-orm";
import pino, { type DestinationStream, type Logger } from "pino";

import { findInCauses, findPgError } from "./lib/pg-error";

export type { Logger };

const isQueryError = (value: unknown) => value instanceof DrizzleQueryError;

function stackFrames(error: Error): string | undefined {
  // The stack starts with the message, which holds the query's values.
  return error.stack?.replace(error.message, "");
}

function serializeError(error: Error) {
  const queryError = findInCauses(error, isQueryError);

  if (!queryError) {
    return pino.stdSerializers.err(error);
  }

  const pgError = findPgError(queryError);

  return {
    type: "DatabaseError",
    message: queryError.cause?.message ?? "Database query failed",
    code: pgError?.code,
    constraint: pgError?.constraint,
    stack: stackFrames(queryError),
  };
}

export function createLogger(
  options: { level: string; pretty: boolean },
  destination?: DestinationStream,
): Logger {
  const config = { level: options.level, serializers: { err: serializeError } };

  if (destination) {
    return pino(config, destination);
  }

  if (options.pretty) {
    return pino({ ...config, transport: { target: "pino-pretty" } });
  }

  return pino(config);
}
