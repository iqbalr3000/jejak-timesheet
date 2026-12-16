import pino, { type DestinationStream, type Logger } from "pino";

export type { Logger };

export function createLogger(
  options: { level: string; pretty: boolean },
  destination?: DestinationStream,
): Logger {
  const config = { level: options.level };

  if (destination) {
    return pino(config, destination);
  }

  if (options.pretty) {
    return pino({ ...config, transport: { target: "pino-pretty" } });
  }

  return pino(config);
}
