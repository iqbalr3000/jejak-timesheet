import { readFileSync } from "node:fs";
import path from "node:path";

import { serveStatic } from "@hono/node-server/serve-static";
import type { Database } from "@jejak/db";
import { AppError, type ErrorCode, type ErrorResponse } from "@jejak/shared/errors";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { HTTPException } from "hono/http-exception";
import { requestId } from "hono/request-id";
import { secureHeaders } from "hono/secure-headers";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type pg from "pg";

import { currentUser } from "./lib/current-user";
import { localOnly } from "./lib/local-only";
import type { Logger } from "./logger";
import { dayOffRoutes } from "./routes/days-off";
import { entryRoutes } from "./routes/entries";
import { healthRoutes } from "./routes/health";
import { insightRoutes } from "./routes/insights";
import { meRoutes } from "./routes/me";
import { timerRoutes } from "./routes/timer";
import type { AppEnv, Clock } from "./types";

const MAX_BODY_BYTES = 64 * 1024;

export type AppDeps = {
  db: Database;
  pool: pg.Pool;
  logger: Logger;
  now?: Clock;
  webDistDir?: string;
};

const codeByStatus: Record<number, ErrorCode> = {
  400: "validation_failed",
  404: "not_found",
};

function errorBody(code: string, message: string, details?: unknown): ErrorResponse {
  return { error: details === undefined ? { code, message } : { code, message, details } };
}

export function createApp(deps: AppDeps) {
  const { db, pool, logger, webDistDir } = deps;
  const now = deps.now ?? (() => new Date());
  const app = new Hono<AppEnv>();

  app.use(requestId());
  app.use(localOnly());
  app.use(
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:"],
        fontSrc: ["'self'", "data:"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
      xFrameOptions: "DENY",
      referrerPolicy: "strict-origin-when-cross-origin",
      strictTransportSecurity: false,
    }),
  );
  app.use(async (c, next) => {
    const start = performance.now();
    await next();
    logger.info(
      {
        requestId: c.get("requestId"),
        method: c.req.method,
        path: c.req.routePath,
        status: c.res.status,
        durationMs: Math.round(performance.now() - start),
      },
      "request",
    );
  });

  app.onError((err, c) => {
    if (err instanceof AppError) {
      if (err.status >= 500) {
        logger.error({ err, requestId: c.get("requestId") }, err.message);
      }

      return c.json(
        errorBody(err.code, err.message, err.details),
        err.status as ContentfulStatusCode,
      );
    }

    if (err instanceof HTTPException && err.status < 500) {
      return c.json(
        errorBody(codeByStatus[err.status] ?? "validation_failed", err.message),
        err.status,
      );
    }

    logger.error({ err, requestId: c.get("requestId") }, "unhandled error");
    return c.json(errorBody("internal", "Internal error"), 500);
  });

  app.notFound((c) => c.json(errorBody("not_found", "Not found"), 404));

  app.use(
    "/api/*",
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: () => {
        throw new AppError("payload_too_large", 413, "The request is too large");
      },
    }),
  );

  app.route("/api/health", healthRoutes(pool));

  app.use("/api/*", currentUser(db));

  const routeDeps = { db, logger, now };
  app.route("/api/me", meRoutes(routeDeps));
  app.route("/api/entries", entryRoutes(routeDeps));
  app.route("/api/timer", timerRoutes(routeDeps));
  app.route("/api/days-off", dayOffRoutes(routeDeps));
  app.route("/api", insightRoutes(routeDeps));

  if (webDistDir) {
    const indexHtml = readFileSync(path.join(webDistDir, "index.html"), "utf8");
    app.use("*", async (c, next) => {
      if (c.req.path.startsWith("/api/")) {
        return next();
      }

      return serveStatic({ root: webDistDir })(c, next);
    });
    app.get("*", (c, next) => (c.req.path.startsWith("/api/") ? next() : c.html(indexHtml)));
  }

  return app;
}
