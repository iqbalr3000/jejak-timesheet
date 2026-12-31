import path from "node:path";

import { serve } from "@hono/node-server";
import { createDb, runMigrations } from "@jejak/db";
import { type Env, EnvError, parseEnv } from "@jejak/shared/env";

import { createApp } from "./app";
import { generateToken } from "./lib/credentials";
import { createLogger } from "./logger";
import { isSetupCompleted } from "./services/setup";

function loadEnv(): Env {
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

const env = loadEnv();
const logger = createLogger({ level: env.LOG_LEVEL, pretty: env.NODE_ENV === "development" });

// Same relative layout from apps/api/src (dev) and apps/api/dist (bundle, Docker image).
const here = import.meta.dirname;
const migrationsFolder = path.resolve(here, "../../../packages/db/migrations");
const webDistDir = path.resolve(here, "../../web/dist");

const { db, pool } = createDb(env.DATABASE_URL);
const setupCode = generateToken();

try {
  await runMigrations(pool, migrationsFolder);

  if (!(await isSetupCompleted(db))) {
    console.log(
      `\nJejak has no account yet. Open ${env.PUBLIC_URL}/setup\nSetup code: ${setupCode}\n`,
    );
  }
} catch (err) {
  logger.fatal({ err }, "startup failed");
  await pool.end();
  process.exit(1);
}

const app = createApp({
  db,
  pool,
  logger,
  publicUrl: env.PUBLIC_URL,
  setupCode,
  webDistDir: env.NODE_ENV === "production" ? webDistDir : undefined,
});

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  logger.info({ port: info.port }, "jejak listening");
});

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, "shutting down");
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
