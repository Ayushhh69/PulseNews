/**
 * Reads what the proxy says about its own cache from a response's headers.
 * Kept apart from the HTTP client so the services can read headers without
 * depending on how the client is built.
 */

/**
 * Seconds since the proxy fetched an answer it is serving as an older copy
 * because the news service failed (X-Pulse-Cache: STALE); null for a
 * current answer.
 */
export function staleAgeOf(headers: unknown): number | null {
  if (!headers || typeof headers !== 'object') {
    return null;
  }
  const read = (name: string): unknown => {
    const bag = headers as {
      get?: (key: string) => unknown;
      [key: string]: unknown;
    };
    return typeof bag.get === 'function' ? bag.get(name) : bag[name];
  };
  if (String(read('x-pulse-cache') ?? '').toUpperCase() !== 'STALE') {
    return null;
  }
  const age = Number(read('age'));
  return Number.isFinite(age) && age > 0 ? age : 0;
}

/**
 * Seconds since the proxy fetched the answer from the news service, when
 * it came from the proxy's cache (fresh or stale); 0 for a new answer.
 */
export function cacheAgeOf(headers: unknown): number {
  if (!headers || typeof headers !== 'object') {
    return 0;
  }
  const bag = headers as {
    get?: (key: string) => unknown;
    [key: string]: unknown;
  };
  const read = (name: string): unknown =>
    typeof bag.get === 'function' ? bag.get(name) : bag[name];
  const state = String(read('x-pulse-cache') ?? '').toUpperCase();
  if (state !== 'HIT' && state !== 'STALE') {
    return 0;
  }
  const age = Number(read('age'));
  return Number.isFinite(age) && age > 0 ? age : 0;
}
