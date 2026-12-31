import { loginRequestSchema } from "@jejak/shared/auth";
import { AppError } from "@jejak/shared/errors";
import { Hono } from "hono";

import { browserSessionOnly } from "../lib/access";
import { clientIp } from "../lib/client-ip";
import { currentUser } from "../lib/current-user";
import { RateLimiter } from "../lib/rate-limit";
import { endSession, startSession } from "../lib/session";
import { zValidate } from "../lib/validate";
import { verifyLogin } from "../services/login";
import { getSettings } from "../services/users";
import type { AppEnv, RouteDeps } from "../types";

const LOGIN_ATTEMPTS = 10;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

export function authRoutes(deps: RouteDeps) {
  const { db, now, publicUrl } = deps;
  const loginLimiter = new RateLimiter(LOGIN_ATTEMPTS, LOGIN_WINDOW_MS);

  return new Hono<AppEnv>()
    .post("/login", zValidate("json", loginRequestSchema), async (c) => {
      const { email, password } = c.req.valid("json");
      const limitKey = `${clientIp(c, publicUrl)}|${email}`;

      if (!loginLimiter.tryAcquire(limitKey, now())) {
        throw new AppError("rate_limited", 429, "Too many attempts. Try again in 15 minutes.");
      }

      const account = await verifyLogin(db, email, password);
      await startSession(c, deps, account);
      loginLimiter.reset(limitKey);

      return c.json(await getSettings(db, account.userId));
    })
    .post("/logout", currentUser(deps), browserSessionOnly, async (c) => {
      await endSession(c, deps);
      return c.body(null, 204);
    });
}
