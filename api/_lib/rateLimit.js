/**
 * A small in-memory rate limiter for the serverless functions.
 *
 * It counts requests per client address in a fixed window. The count lives
 * in the memory of one function instance, so it is a brake on a client
 * hammering a warm instance, not a global quota: the edge cache in front of
 * the functions (Cache-Control: s-maxage) is what keeps repeat requests from
 * reaching them at all.
 */

/** The caller's address as the platform reports it */
export function clientAddress(req) {
  const forwarded = req?.headers?.['x-forwarded-for'];
  const first = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  if (typeof first === 'string' && first.trim() !== '') {
    return first.split(',')[0].trim();
  }
  return req?.socket?.remoteAddress || 'unknown';
}

/**
 * @param {{ limit: number, windowMs: number, maxClients?: number, now?: () => number }} options
 * @returns {{ reset(): void, take(key: string): { allowed: boolean, retryAfterSeconds: number } }}
 */
export function createRateLimiter({
  limit,
  windowMs,
  maxClients = 5000,
  now = Date.now,
}) {
  /** @type {Map<string, { count: number, resetAt: number }>} */
  const clients = new Map();

  return {
    /** Forget every client (tests) */
    reset() {
      clients.clear();
    },
    take(key) {
      const time = now();
      let entry = clients.get(key);
      if (!entry || time >= entry.resetAt) {
        // Keep the table bounded: forget the oldest client when it is full
        if (!entry && clients.size >= maxClients) {
          clients.delete(clients.keys().next().value);
        }
        entry = { count: 0, resetAt: time + windowMs };
        clients.delete(key);
        clients.set(key, entry);
      }
      entry.count += 1;
      const allowed = entry.count <= limit;
      return {
        allowed,
        retryAfterSeconds: allowed
          ? 0
          : Math.max(1, Math.ceil((entry.resetAt - time) / 1000)),
      };
    },
  };
}
