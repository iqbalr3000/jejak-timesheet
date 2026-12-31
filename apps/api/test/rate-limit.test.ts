import { describe, expect, it } from "vitest";

import { RateLimiter } from "../src/lib/rate-limit";

const at = (ms: number) => new Date(ms);

describe("RateLimiter", () => {
  it("refuses once the limit is used, until the window ends", () => {
    const limiter = new RateLimiter(2, 1_000);

    expect(limiter.tryAcquire("a", at(0))).toBe(true);
    expect(limiter.tryAcquire("a", at(1))).toBe(true);
    expect(limiter.tryAcquire("a", at(999))).toBe(false);
    expect(limiter.tryAcquire("a", at(1_000))).toBe(true);
  });

  it("counts each key on its own", () => {
    const limiter = new RateLimiter(1, 1_000);
    limiter.tryAcquire("a", at(0));

    expect(limiter.tryAcquire("a", at(1))).toBe(false);
    expect(limiter.tryAcquire("b", at(1))).toBe(true);
  });

  it("starts over after a reset", () => {
    const limiter = new RateLimiter(1, 1_000);
    limiter.tryAcquire("a", at(0));
    limiter.reset("a");

    expect(limiter.tryAcquire("a", at(1))).toBe(true);
  });

  it("forgets expired keys before live ones when full", () => {
    const limiter = new RateLimiter(1, 1_000, 2);
    limiter.tryAcquire("expired", at(0));
    limiter.tryAcquire("live", at(900));
    limiter.tryAcquire("new", at(1_100));

    expect(limiter.tryAcquire("live", at(1_101))).toBe(false);
  });

  it("forgets the oldest key when every key is live", () => {
    const limiter = new RateLimiter(1, 10_000, 2);
    limiter.tryAcquire("oldest", at(0));
    limiter.tryAcquire("newer", at(1));
    limiter.tryAcquire("newest", at(2));

    expect(limiter.tryAcquire("newer", at(3))).toBe(false);
    expect(limiter.tryAcquire("oldest", at(3))).toBe(true);
  });
});
