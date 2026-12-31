import { type Env, EnvError, parseEnv } from "@jejak/shared/env";

export function loadEnv(): Env {
  try {
    return parseEnv(process.env);
  } catch (error) {
    if (error instanceof EnvError) {
      console.error(error.message);
      process.exit(1);
    }

    throw error;
  }
}
