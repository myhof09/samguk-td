// A sliding-window limiter per key (pure; the global edition's Lobby uses it per hashed IP: 방 만들기, records,
// sign-up). It lives in the Durable Object's memory - a restart forgets it, which only ever lets a few extra requests
// through. Keys are hashed by the caller; nothing is written to storage.
export interface Limit {
  max: number; // requests ...
  windowMs: number; // ... per window
}

export class RateLimiter {
  private hits = new Map<string, number[]>();
  private lastSweep = 0;
  private sweptSize = 0; // keys left by the last sweep

  /** Counts one request; false = over the limit (the request is not counted then). */
  allow(key: string, limit: Limit, now: number): boolean {
    this.sweep(now);
    const list = (this.hits.get(key) ?? []).filter((t) => now - t < limit.windowMs);
    if (list.length >= limit.max) {
      this.hits.set(key, list);
      return false;
    }
    list.push(now);
    this.hits.set(key, list);
    return true;
  }

  size(): number {
    return this.hits.size;
  }

  private sweep(now: number) {
    // once a minute, or each time 5000 keys were added since the last sweep (not on every request while the map is
    // big: that walked the whole map per request, O(n^2) under a flood of keys)
    if (now - this.lastSweep < 60_000 && this.hits.size < this.sweptSize + 5000) return;
    this.lastSweep = now;
    for (const [k, list] of this.hits) if (!list.length || now - list[list.length - 1] > 3_600_000) this.hits.delete(k);
    if (this.hits.size > 20000) this.hits.clear(); // (a flood of keys: start over rather than grow)
    this.sweptSize = this.hits.size;
  }
}

/** Per-IP limits of the global edition, by request path. */
export const GLOBAL_LIMITS: Record<string, Limit> = {
  '/create': { max: 5, windowMs: 10 * 60_000 }, // 방 만들기
  '/solo/record': { max: 30, windowMs: 60 * 60_000 }, // 1인 records
  '/account/signup': { max: 5, windowMs: 60 * 60_000 },
  '/account/login': { max: 30, windowMs: 10 * 60_000 },
  '/title': { max: 30, windowMs: 10 * 60_000 }, // 칭호 고르기
};
/** Daily cap per IP on the same paths (a slow trickle all day). */
export const GLOBAL_DAILY: Record<string, Limit> = {
  '/create': { max: 30, windowMs: 24 * 3_600_000 },
  '/solo/record': { max: 200, windowMs: 24 * 3_600_000 },
  '/account/signup': { max: 10, windowMs: 24 * 3_600_000 },
};
export const RATE_LIMITED_MSG = '요청이 너무 잦아요. 잠시 뒤에 다시 해 주세요';
