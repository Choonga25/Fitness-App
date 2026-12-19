/**
 * A small sliding-window rate limiter kept in memory. It protects the free
 * food APIs (Open Food Facts allows 10 searches a minute) and our own search
 * action. On Vercel each server instance has its own window, which is fine
 * for a single-person app; the database cache absorbs repeats.
 */
export function createRateLimiter(limit: number, windowMs: number, now: () => number = Date.now) {
  const hits = new Map<string, number[]>();
  return {
    /** Records a hit and returns true if it's within the limit. */
    tryTake(key = "global"): boolean {
      const t = now();
      const recent = (hits.get(key) ?? []).filter((h) => t - h < windowMs);
      if (recent.length >= limit) {
        hits.set(key, recent);
        return false;
      }
      recent.push(t);
      hits.set(key, recent);
      return true;
    },
  };
}
