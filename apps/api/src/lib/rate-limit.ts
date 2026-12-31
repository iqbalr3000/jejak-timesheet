type Window = { count: number; resetAt: number };

export class RateLimiter {
  private readonly windows = new Map<string, Window>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly maxKeys = 10_000,
  ) {}

  tryAcquire(key: string, now: Date): boolean {
    const time = now.getTime();
    const window = this.windows.get(key);

    if (window && window.resetAt > time) {
      if (window.count >= this.limit) {
        return false;
      }

      window.count += 1;
      return true;
    }

    this.windows.delete(key);
    this.makeRoom(time);
    this.windows.set(key, { count: 1, resetAt: time + this.windowMs });

    return true;
  }

  reset(key: string): void {
    this.windows.delete(key);
  }

  private makeRoom(time: number): void {
    if (this.windows.size < this.maxKeys) {
      return;
    }

    for (const [key, window] of this.windows) {
      if (window.resetAt <= time) {
        this.windows.delete(key);
      }
    }

    const [oldestKey] = this.windows.keys();

    if (this.windows.size >= this.maxKeys && oldestKey !== undefined) {
      this.windows.delete(oldestKey);
    }
  }
}
