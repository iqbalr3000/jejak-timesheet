import { getConnInfo } from "@hono/node-server/conninfo";
import type { Context } from "hono";

import { isPublic } from "./address-guard";

export function clientIp(c: Context, publicUrl: string): string {
  // Only the last entry comes from the reverse proxy; the caller can forge the ones before it.
  const forwarded = isPublic(publicUrl)
    ? c.req.header("x-forwarded-for")?.split(",").at(-1)?.trim()
    : undefined;

  return forwarded || (getConnInfo(c).remote.address ?? "unknown");
}
