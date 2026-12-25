/**
 * Serverless proxy for NewsAPI and GNews.
 *
 * The API keys live only here, in the NEWSAPI_KEY and GNEWS_KEY environment
 * variables. Clients send the upstream URL without a key; the proxy checks
 * the host, drops any key the client supplied and adds its own.
 *
 * Answers are kept in memory (see _lib/newsCache.js) because the free tiers
 * allow about 100 requests a day: a fresh copy is served without asking
 * upstream, and a copy up to a day old is served when upstream refuses or
 * fails. The X-Pulse-Cache header says which: HIT, MISS or STALE.
 */

import {
  STALE_MS,
  cacheKeyFor,
  createNewsCache,
  lifetimeFor,
} from './_lib/newsCache.js';

/** Allowed upstream hosts, the env var holding each key and its parameter */
const UPSTREAMS = {
  'newsapi.org': { envVar: 'NEWSAPI_KEY', keyParam: 'apiKey' },
  'gnews.io': { envVar: 'GNEWS_KEY', keyParam: 'apikey' },
};

/** Key parameters a client is never allowed to supply */
const CLIENT_KEY_PARAMS = ['apikey', 'token'];

/** How long the edge may serve a stale answer when it cannot revalidate */
const STALE_SECONDS = Math.round(STALE_MS / 1000);

/** The clock the cache reads; tests replace it */
let clock = () => Date.now();

/** Answers kept in this instance's memory to save API quota */
const cache = createNewsCache({ now: () => clock() });

/** Upstream requests under way, by cache key, so identical ones share a call */
const inFlight = new Map();

/** Forget every cached answer and restore the real clock (tests) */
export function __resetCacheForTests() {
  cache.clear();
  inFlight.clear();
  clock = () => Date.now();
}

/** Make the cache read the time from `fn` (tests) */
export function __setClockForTests(fn) {
  clock = typeof fn === 'function' ? fn : () => Date.now();
}

/**
 * Cache headers of a successful answer. Browsers and other caches see the
 * short s-maxage; Vercel's edge reads its own header and keeps the answer
 * for as long as it stays fresh.
 */
function successHeaders(ttlMs, ageMs = 0) {
  const ttlSeconds = Math.round(ttlMs / 1000);
  const leftSeconds = Math.max(1, Math.ceil((ttlMs - ageMs) / 1000));
  return {
    'Cache-Control': `public, s-maxage=300, stale-while-revalidate=${ttlSeconds}`,
    'Vercel-CDN-Cache-Control': `s-maxage=${leftSeconds}, stale-while-revalidate=${STALE_SECONDS}`,
  };
}

/** A kept answer standing in for a failed upstream request, or null */
function staleAnswer(cacheKey) {
  const entry = cache.get(cacheKey);
  if (!entry) {
    return null;
  }
  return {
    status: 200,
    headers: {
      // Not cacheable, so the edge does not pin the stale copy
      'Cache-Control': 'no-store',
      'X-Pulse-Cache': 'STALE',
      Age: String(Math.floor(entry.age / 1000)),
      Warning: '110 - "Response is Stale"',
    },
    body: entry.body,
  };
}

/**
 * Ask upstream and describe the answer to send: the fresh one (kept for
 * later when it is a 200), a stale copy when upstream refuses or fails, or
 * the error itself when there is nothing to fall back on.
 * @param {URL} target the upstream URL, key included
 */
async function fetchUpstream(target, cacheKey, ttlMs, staleMs) {
  try {
    const response = await fetch(target.toString());

    // We only care about JSON responses for our app
    const data = await response.json();

    if (!response.ok) {
      // The free plans answer 429, 426, 401 or 403 when the quota is spent
      return (
        staleAnswer(cacheKey) || {
          status: response.status,
          headers: { 'Cache-Control': 'no-store' },
          body: data,
        }
      );
    }
    if (response.status === 200) {
      cache.set(cacheKey, data, ttlMs, staleMs);
    }
    return {
      status: response.status,
      headers: { ...successHeaders(ttlMs), 'X-Pulse-Cache': 'MISS' },
      body: data,
    };
  } catch (error) {
    // Log the host only: the upstream URL carries the key
    console.error(
      `Proxy error for ${target.hostname}:`,
      error instanceof Error ? error.name : 'unknown error',
    );
    return (
      staleAnswer(cacheKey) || {
        status: 502,
        headers: { 'Cache-Control': 'no-store' },
        body: { error: 'Failed to fetch from news service' },
      }
    );
  }
}

function send(res, answer) {
  for (const [name, value] of Object.entries(answer.headers)) {
    res.setHeader(name, value);
  }
  return res.status(answer.status).json(answer.body);
}

function parseTarget(targetUrl) {
  if (typeof targetUrl !== 'string') {
    return null;
  }
  try {
    return new URL(targetUrl);
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  // Permissive CORS so the web frontend can read the response
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  // Lets a cross-origin client (the native apps) see when an answer is an
  // older copy served because the news service failed
  res.setHeader('Access-Control-Expose-Headers', 'X-Pulse-Cache, Age');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET, OPTIONS');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { targetUrl } = req.query || {};
  if (!targetUrl) {
    return res.status(400).json({ error: 'Missing targetUrl parameter' });
  }

  const target = parseTarget(targetUrl);
  if (!target) {
    return res.status(400).json({ error: 'Invalid targetUrl parameter' });
  }

  // Only the two news services, over https, to prevent open proxy abuse
  const upstream = Object.prototype.hasOwnProperty.call(
    UPSTREAMS,
    target.hostname,
  )
    ? UPSTREAMS[target.hostname]
    : null;
  if (
    !upstream ||
    target.protocol !== 'https:' ||
    target.port !== '' ||
    target.username !== '' ||
    target.password !== ''
  ) {
    return res.status(403).json({ error: 'Forbidden target URL' });
  }

  const key = process.env[upstream.envVar];
  if (!key) {
    return res.status(500).json({
      error: `Server is not configured: the ${upstream.envVar} environment variable is missing`,
    });
  }

  // Drop any key the client sent; the server's own is added below
  for (const name of [...target.searchParams.keys()]) {
    if (CLIENT_KEY_PARAMS.includes(name.toLowerCase())) {
      target.searchParams.delete(name);
    }
  }

  // The cache key is taken before the key is added, so it holds no secret
  const cacheKey = cacheKeyFor(target);
  const { ttlMs, staleMs } = lifetimeFor(target);

  const cached = cache.get(cacheKey);
  if (cached && cached.fresh) {
    return send(res, {
      status: 200,
      headers: {
        ...successHeaders(ttlMs, cached.age),
        'X-Pulse-Cache': 'HIT',
        Age: String(Math.floor(cached.age / 1000)),
      },
      body: cached.body,
    });
  }

  // Expired or absent: ask upstream now. A serverless function cannot count
  // on work after the response, so a stale entry is revalidated here and
  // only served if that fails. Identical concurrent requests share the call.
  let pending = inFlight.get(cacheKey);
  if (!pending) {
    target.searchParams.set(upstream.keyParam, key);
    pending = fetchUpstream(target, cacheKey, ttlMs, staleMs).finally(() => {
      if (inFlight.get(cacheKey) === pending) {
        inFlight.delete(cacheKey);
      }
    });
    inFlight.set(cacheKey, pending);
  }
  return send(res, await pending);
}
