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

import { addressGuard } from "./lib/address-guard";
import { currentUser } from "./lib/current-user";
import { setupGate } from "./lib/setup-gate";
import type { Logger } from "./logger";
import { apiTokenRoutes } from "./routes/api-tokens";
import { authRoutes } from "./routes/auth";
import { dayOffRoutes } from "./routes/days-off";
import { entryRoutes } from "./routes/entries";
import { healthRoutes } from "./routes/health";
import { insightRoutes } from "./routes/insights";
import { inviteRoutes } from "./routes/invites";
import { limitRoutes, personLimitRoutes } from "./routes/limits";
import { meRoutes } from "./routes/me";
import { peopleRoutes } from "./routes/people";
import { clientRoutes, projectRoutes } from "./routes/projects";
import { setupRoutes } from "./routes/setup";
import { inboxRoutes, projectTaskRoutes, searchRoutes, taskRoutes } from "./routes/tasks";
import { teamRoutes } from "./routes/team";
import { timerRoutes } from "./routes/timer";
import type { AppEnv, Clock, RouteDeps } from "./types";

const MAX_BODY_BYTES = 64 * 1024;

export type AppDeps = {
  db: Database;
  pool: pg.Pool;
  logger: Logger;
  publicUrl: string;
  setupCode: string;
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
  const { db, pool, logger, publicUrl, setupCode, webDistDir } = deps;
  const now = deps.now ?? (() => new Date());
  const app = new Hono<AppEnv>();

  app.use(requestId());
  app.use(addressGuard(publicUrl));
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

  const routeDeps: RouteDeps = { db, logger, now, publicUrl };

  app.route("/api/health", healthRoutes(pool));
  app.route("/api/setup", setupRoutes(routeDeps, setupCode));

  app.use("/api/*", setupGate(db));
  app.route("/api/auth", authRoutes(routeDeps));
  app.route("/api/invites", inviteRoutes(routeDeps));

  app.use("/api/*", currentUser(routeDeps));
  app.route("/api/people", peopleRoutes(routeDeps));
  app.route("/api/people", personLimitRoutes(routeDeps));
  app.route("/api/limits", limitRoutes(routeDeps));
  app.route("/api/team", teamRoutes(routeDeps));
  app.route("/api/tokens", apiTokenRoutes(routeDeps));

  app.route("/api/me", meRoutes(routeDeps));
  app.route("/api/projects", projectRoutes(routeDeps));
  app.route("/api/projects", projectTaskRoutes(routeDeps));
  app.route("/api/clients", clientRoutes(routeDeps));
  app.route("/api/tasks", taskRoutes(routeDeps));
  app.route("/api/inbox", inboxRoutes(routeDeps));
  app.route("/api/search", searchRoutes(routeDeps));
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
