import type { Database } from "@jejak/db";
import type { Role } from "@jejak/shared/auth";
import type { RequestIdVariables } from "hono/request-id";

import type { Logger } from "./logger";

export type SignedInUser = { userId: string; role: Role };

export type Actor = { userId: string; via: string | null };

export type Viewer = Actor & { role: Role };

export type VerifiedAccount = { userId: string; passwordHash: string };

export type AppEnv = {
  Variables: RequestIdVariables & Viewer;
};

export type Clock = () => Date;

export type RouteDeps = {
  db: Database;
  logger: Logger;
  now: Clock;
  publicUrl: string;
};
