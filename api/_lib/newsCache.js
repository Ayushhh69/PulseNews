/**
 * A small in-memory cache for the news proxy.
 *
 * The free tiers of NewsAPI and GNews allow about 100 requests a day each,
 * so an answer is kept and reused for as long as it is reasonably current
 * ("fresh"), and kept for a day longer ("stale") to be served when the
 * upstream service refuses or fails. Like the rate limiter, it lives in the
 * memory of one function instance: it saves quota on a warm instance, and
 * the edge cache in front of the function does the rest.
 */

const MINUTE_MS = 60 * 1000;

/** How long an answer is served without asking upstream again */
const HEADLINES_TTL_MS = 15 * MINUTE_MS;
const SEARCH_TTL_MS = 30 * MINUTE_MS;
const DEFAULT_TTL_MS = 15 * MINUTE_MS;

/** How long after that an answer may still stand in for a failed request */
export const STALE_MS = 24 * 60 * MINUTE_MS;

const HEADLINES_PATHS = ['/v2/top-headlines', '/api/v4/top-headlines'];
const SEARCH_PATHS = ['/v2/everything', '/api/v4/search'];

/** Parameters that carry an API key; they never become part of a cache key */
const KEY_PARAMS = ['apikey', 'token'];

/**
 * How long an answer from this endpoint stays fresh, and how long after
 * that it may be served stale.
 * @param {URL} targetUrl
 * @returns {{ ttlMs: number, staleMs: number }}
 */
export function lifetimeFor(targetUrl) {
  const path = targetUrl.pathname.replace(/\/+$/, '');
  let ttlMs = DEFAULT_TTL_MS;
  if (HEADLINES_PATHS.includes(path)) {
    ttlMs = HEADLINES_TTL_MS;
  } else if (SEARCH_PATHS.includes(path)) {
    ttlMs = SEARCH_TTL_MS;
  }
  return { ttlMs, staleMs: STALE_MS };
}

/**
 * The cache key of an upstream request: host, path and the query parameters
 * sorted by name, without any key parameter. Two requests that differ only
 * in parameter order, or in the key they carry, share one entry.
 * @param {URL} targetUrl
 * @returns {string}
 */
export function cacheKeyFor(targetUrl) {
  const params = [...targetUrl.searchParams.entries()]
    .filter(([name]) => !KEY_PARAMS.includes(name.toLowerCase()))
    .sort(
      ([nameA, valueA], [nameB, valueB]) =>
        compare(nameA, nameB) || compare(valueA, valueB),
    );
  const query = new URLSearchParams(params).toString();
  return `${targetUrl.hostname}${targetUrl.pathname}${query ? `?${query}` : ''}`;
}

function compare(a, b) {
  if (a < b) {
    return -1;
  }
  return a > b ? 1 : 0;
}

/**
 * @param {{ now?: () => number, maxEntries?: number }} [options]
 * @returns {{
 *   get(key: string): { body: unknown, status: number, age: number, fresh: boolean, stale: boolean } | null,
 *   set(key: string, body: unknown, ttlMs: number, staleMs: number): void,
 *   size(): number,
 *   clear(): void,
 * }}
 */
export function createNewsCache({ now = Date.now, maxEntries = 200 } = {}) {
  /** @type {Map<string, { body: unknown, storedAt: number, ttlMs: number, staleMs: number }>} */
  const entries = new Map();

  return {
    /**
     * The entry for a key, or null when there is none or it is past its
     * stale window. `age` is in milliseconds; `fresh` and `stale` are
     * opposites.
     */
    get(key) {
      const entry = entries.get(key);
      if (!entry) {
        return null;
      }
      const age = Math.max(0, now() - entry.storedAt);
      if (age >= entry.ttlMs + entry.staleMs) {
        entries.delete(key);
        return null;
      }
      // Most recently used last, so the first entry is the one to evict
      entries.delete(key);
      entries.set(key, entry);
      const fresh = age < entry.ttlMs;
      return { body: entry.body, status: 200, age, fresh, stale: !fresh };
    },
    set(key, body, ttlMs, staleMs) {
      entries.delete(key);
      // Keep the table bounded: forget the least recently used entries
      while (entries.size >= maxEntries && entries.size > 0) {
        entries.delete(entries.keys().next().value);
      }
      if (maxEntries > 0) {
        entries.set(key, { body, storedAt: now(), ttlMs, staleMs });
      }
    },
    size() {
      return entries.size;
    },
    /** Forget everything (tests) */
    clear() {
      entries.clear();
    },
  };
}
