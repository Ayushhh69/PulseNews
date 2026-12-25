import handler, {
  __resetCacheForTests,
  __setClockForTests,
} from '../api/proxy';
import {
  cacheKeyFor,
  createNewsCache,
  lifetimeFor,
} from '../api/_lib/newsCache';

const NEWSAPI_KEY = 'test-newsapi-key';
const GNEWS_KEY = 'test-gnews-key';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

const HEADLINES = 'https://newsapi.org/v2/top-headlines?country=us';
const SEARCH = 'https://gnews.io/api/v4/search?q=space';

function createRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: undefined,
    ended: false,
    setHeader(name, value) {
      res.headers[name.toLowerCase()] = value;
      return res;
    },
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(body) {
      res.body = body;
      res.ended = true;
      return res;
    },
    end() {
      res.ended = true;
      return res;
    },
  };
  return res;
}

async function call(targetUrl, method = 'GET') {
  const res = createRes();
  await handler({ method, query: targetUrl ? { targetUrl } : {} }, res);
  return res;
}

function upstreamAnswers(data, { ok = true, status = 200 } = {}) {
  global.fetch.mockResolvedValue({ ok, status, json: async () => data });
}

/** Everything a client can see of an answer */
const visible = res => JSON.stringify(res.headers) + JSON.stringify(res.body);

describe('lifetimeFor', () => {
  it.each([
    ['https://newsapi.org/v2/top-headlines?country=us', 15],
    ['https://gnews.io/api/v4/top-headlines?category=world', 15],
    ['https://newsapi.org/v2/everything?q=x', 30],
    ['https://gnews.io/api/v4/search?q=x', 30],
    ['https://newsapi.org/v2/top-headlines/sources', 15],
    ['https://gnews.io/', 15],
  ])('%s stays fresh for %i minutes', (url, minutes) => {
    expect(lifetimeFor(new URL(url))).toEqual({
      ttlMs: minutes * MINUTE,
      staleMs: 24 * HOUR,
    });
  });
});

describe('cacheKeyFor', () => {
  const keyOf = url => cacheKeyFor(new URL(url));

  it('is the host, the path and the sorted parameters', () => {
    expect(keyOf('https://newsapi.org/v2/everything?q=moon&page=2')).toBe(
      'newsapi.org/v2/everything?page=2&q=moon',
    );
    expect(keyOf('https://gnews.io/api/v4/top-headlines')).toBe(
      'gnews.io/api/v4/top-headlines',
    );
  });

  it('does not depend on parameter order', () => {
    expect(keyOf('https://gnews.io/api/v4/search?q=x&lang=en&max=10')).toBe(
      keyOf('https://gnews.io/api/v4/search?max=10&q=x&lang=en'),
    );
  });

  it('tells different requests apart', () => {
    const keys = [
      'https://gnews.io/api/v4/search?q=x',
      'https://gnews.io/api/v4/search?q=y',
      'https://gnews.io/api/v4/search?q=x&page=2',
      'https://gnews.io/api/v4/top-headlines?q=x',
      'https://newsapi.org/api/v4/search?q=x',
    ].map(keyOf);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('leaves out every key parameter, whatever its case', () => {
    const key = keyOf(
      `https://newsapi.org/v2/everything?apiKey=${NEWSAPI_KEY}&q=x&apikey=secret-a&APIKEY=secret-b&token=secret-c&Token=secret-d`,
    );
    expect(key).toBe('newsapi.org/v2/everything?q=x');
    expect(key).toBe(keyOf('https://newsapi.org/v2/everything?q=x'));
    expect(key).not.toContain(NEWSAPI_KEY);
    expect(key).not.toContain('secret');
  });
});

describe('createNewsCache', () => {
  it('reports an entry as fresh, then stale, then gone', () => {
    let time = 1000;
    const cache = createNewsCache({ now: () => time });
    expect(cache.get('a')).toBeNull();

    cache.set('a', { n: 1 }, 10 * MINUTE, HOUR);
    expect(cache.get('a')).toEqual({
      body: { n: 1 },
      status: 200,
      age: 0,
      fresh: true,
      stale: false,
    });

    time += 10 * MINUTE - 1;
    expect(cache.get('a')).toMatchObject({ fresh: true, stale: false });

    time += 1;
    expect(cache.get('a')).toMatchObject({
      age: 10 * MINUTE,
      fresh: false,
      stale: true,
    });

    time += HOUR - 1;
    expect(cache.get('a')).toMatchObject({ fresh: false, stale: true });

    time += 1;
    expect(cache.get('a')).toBeNull();
    expect(cache.size()).toBe(0);
  });

  it('evicts the least recently used entry at maxEntries', () => {
    const cache = createNewsCache({ now: () => 0, maxEntries: 3 });
    cache.set('a', 1, MINUTE, HOUR);
    cache.set('b', 2, MINUTE, HOUR);
    cache.set('c', 3, MINUTE, HOUR);
    cache.get('a'); // "b" is now the least recently used
    cache.set('d', 4, MINUTE, HOUR);

    expect(cache.size()).toBe(3);
    expect(cache.get('b')).toBeNull();
    expect(cache.get('a').body).toBe(1);
    expect(cache.get('c').body).toBe(3);
    expect(cache.get('d').body).toBe(4);
  });

  it('replaces an entry without growing, and holds 200 by default', () => {
    const cache = createNewsCache({ now: () => 0 });
    for (let i = 0; i < 250; i++) {
      cache.set(`k${i}`, i, MINUTE, HOUR);
    }
    expect(cache.size()).toBe(200);
    expect(cache.get('k49')).toBeNull();
    expect(cache.get('k50').body).toBe(50);

    cache.set('k50', 'new', MINUTE, HOUR);
    expect(cache.size()).toBe(200);
    expect(cache.get('k50').body).toBe('new');

    cache.clear();
    expect(cache.size()).toBe(0);
  });
});

describe('api/proxy cache', () => {
  const originalFetch = global.fetch;
  const originalEnv = process.env;
  let errorLog;
  let time;

  beforeEach(() => {
    process.env = { ...originalEnv, NEWSAPI_KEY, GNEWS_KEY };
    global.fetch = jest.fn();
    errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});
    __resetCacheForTests();
    time = Date.UTC(2026, 0, 1);
    __setClockForTests(() => time);
  });

  afterEach(() => {
    __resetCacheForTests();
    process.env = originalEnv;
    global.fetch = originalFetch;
    errorLog.mockRestore();
  });

  describe('a miss', () => {
    it('asks upstream and says how long the answer may be kept', async () => {
      upstreamAnswers({ articles: [1] });

      const res = await call(HEADLINES);

      expect(res.statusCode).toBe(200);
      expect(res.body).toEqual({ articles: [1] });
      expect(res.headers['x-pulse-cache']).toBe('MISS');
      expect(res.headers['cache-control']).toBe(
        'public, s-maxage=300, stale-while-revalidate=900',
      );
      expect(res.headers['vercel-cdn-cache-control']).toBe(
        's-maxage=900, stale-while-revalidate=86400',
      );
      expect(res.headers).not.toHaveProperty('age');
      expect(res.headers).not.toHaveProperty('warning');
    });

    it('gives a search the longer lifetime', async () => {
      upstreamAnswers({ articles: [] });

      const res = await call(SEARCH);

      expect(res.headers['cache-control']).toBe(
        'public, s-maxage=300, stale-while-revalidate=1800',
      );
      expect(res.headers['vercel-cdn-cache-control']).toBe(
        's-maxage=1800, stale-while-revalidate=86400',
      );
    });
  });

  describe('a fresh hit', () => {
    it('answers from memory without a second upstream call', async () => {
      upstreamAnswers({ articles: [1] });
      await call(HEADLINES);
      upstreamAnswers({ articles: [2] });
      time += 5 * MINUTE;

      const res = await call(HEADLINES);

      expect(global.fetch).toHaveBeenCalledTimes(1);
      expect(res.statusCode).toBe(200);
      expect(res.body).toEqual({ articles: [1] });
      expect(res.headers['x-pulse-cache']).toBe('HIT');
      expect(res.headers.age).toBe('300');
      expect(res.headers['cache-control']).toBe(
        'public, s-maxage=300, stale-while-revalidate=900',
      );
      // The edge keeps it only for what is left of its lifetime
      expect(res.headers['vercel-cdn-cache-control']).toBe(
        's-maxage=600, stale-while-revalidate=86400',
      );
      expect(res.headers['access-control-allow-origin']).toBe('*');
    });

    it('is shared by requests differing in parameter order or client key', async () => {
      upstreamAnswers({ articles: [1] });
      await call('https://gnews.io/api/v4/search?q=space&lang=en');

      const res = await call(
        'https://gnews.io/api/v4/search?lang=en&apikey=client-key&q=space',
      );

      expect(global.fetch).toHaveBeenCalledTimes(1);
      expect(res.headers['x-pulse-cache']).toBe('HIT');
    });

    it('keeps different requests apart', async () => {
      upstreamAnswers({ articles: [1] });
      await call('https://gnews.io/api/v4/search?q=space');
      upstreamAnswers({ articles: [2] });

      const res = await call('https://gnews.io/api/v4/search?q=ocean');

      expect(global.fetch).toHaveBeenCalledTimes(2);
      expect(res.headers['x-pulse-cache']).toBe('MISS');
      expect(res.body).toEqual({ articles: [2] });
    });

    it('still validates the request first', async () => {
      upstreamAnswers({ articles: [1] });
      await call(HEADLINES);

      expect((await call(HEADLINES, 'POST')).statusCode).toBe(405);

      delete process.env.NEWSAPI_KEY;
      const res = await call(HEADLINES);
      expect(res.statusCode).toBe(500);
      expect(res.headers).not.toHaveProperty('x-pulse-cache');
    });
  });

  describe('expiry', () => {
    it.each([
      ['headlines', HEADLINES, 15],
      ['a search', SEARCH, 30],
    ])('asks upstream again for %s after its lifetime', async (_, url, minutes) => {
      upstreamAnswers({ articles: [1] });
      await call(url);
      upstreamAnswers({ articles: [2] });

      time += minutes * MINUTE - 1;
      const before = await call(url);
      expect(before.headers['x-pulse-cache']).toBe('HIT');
      expect(before.body).toEqual({ articles: [1] });
      expect(global.fetch).toHaveBeenCalledTimes(1);

      time += 1;
      const after = await call(url);
      expect(after.headers['x-pulse-cache']).toBe('MISS');
      expect(after.body).toEqual({ articles: [2] });
      expect(global.fetch).toHaveBeenCalledTimes(2);

      // The new answer starts a new lifetime
      const again = await call(url);
      expect(again.headers['x-pulse-cache']).toBe('HIT');
      expect(again.headers.age).toBe('0');
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    it('follows Date.now when no clock is injected', async () => {
      __resetCacheForTests();
      const dateNow = jest.spyOn(Date, 'now').mockReturnValue(1000);
      try {
        upstreamAnswers({ articles: [1] });
        await call(HEADLINES);
        expect((await call(HEADLINES)).headers['x-pulse-cache']).toBe('HIT');

        dateNow.mockReturnValue(1000 + 15 * MINUTE);
        expect((await call(HEADLINES)).headers['x-pulse-cache']).toBe('MISS');
      } finally {
        dateNow.mockRestore();
      }
    });
  });

  describe('requests under way', () => {
    it('shares one upstream call between identical concurrent requests', async () => {
      let answer;
      global.fetch.mockReturnValue(
        new Promise(resolve => {
          answer = resolve;
        }),
      );

      const first = call(HEADLINES);
      const second = call('https://newsapi.org/v2/top-headlines?country=us');
      const other = call(SEARCH);
      answer({ ok: true, status: 200, json: async () => ({ articles: [1] }) });
      const [a, b] = await Promise.all([first, second, other]);

      // One for the two headline requests, one for the search
      expect(global.fetch).toHaveBeenCalledTimes(2);
      for (const res of [a, b]) {
        expect(res.statusCode).toBe(200);
        expect(res.body).toEqual({ articles: [1] });
        expect(res.headers['x-pulse-cache']).toBe('MISS');
      }
    });

    it('shares a failure too, then asks again', async () => {
      let fail;
      global.fetch.mockReturnValueOnce(
        new Promise((_, reject) => {
          fail = reject;
        }),
      );

      const first = call(HEADLINES);
      const second = call(HEADLINES);
      fail(new Error('offline'));
      const [a, b] = await Promise.all([first, second]);

      expect(global.fetch).toHaveBeenCalledTimes(1);
      expect(a.statusCode).toBe(502);
      expect(b.statusCode).toBe(502);

      upstreamAnswers({ articles: [1] });
      const res = await call(HEADLINES);
      expect(global.fetch).toHaveBeenCalledTimes(2);
      expect(res.statusCode).toBe(200);
    });
  });

  describe('stale if error', () => {
    const failures = [
      ['429', () => upstreamAnswers({ code: 'rateLimited' }, { ok: false, status: 429 })],
      ['500', () => upstreamAnswers({ code: 'down' }, { ok: false, status: 500 })],
      ['426', () => upstreamAnswers({ code: 'upgrade' }, { ok: false, status: 426 })],
      ['401', () => upstreamAnswers({ code: 'apiKeyInvalid' }, { ok: false, status: 401 })],
      ['403', () => upstreamAnswers({ errors: ['quota'] }, { ok: false, status: 403 })],
      ['a thrown fetch', () => global.fetch.mockRejectedValue(new Error('offline'))],
      [
        'an answer that is not JSON',
        () =>
          global.fetch.mockResolvedValue({
            ok: true,
            status: 200,
            json: async () => {
              throw new SyntaxError('Unexpected token <');
            },
          }),
      ],
    ];

    it.each(failures)('serves the stale copy on %s', async (_, upstreamFails) => {
      upstreamAnswers({ articles: [1] });
      await call(HEADLINES);
      time += 20 * MINUTE;
      upstreamFails();

      const res = await call(HEADLINES);

      // Upstream is tried first; the stale copy is the fallback
      expect(global.fetch).toHaveBeenCalledTimes(2);
      expect(res.statusCode).toBe(200);
      expect(res.body).toEqual({ articles: [1] });
      expect(res.headers['x-pulse-cache']).toBe('STALE');
      expect(res.headers.warning).toBe('110 - "Response is Stale"');
      expect(res.headers.age).toBe('1200');
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.headers).not.toHaveProperty('vercel-cdn-cache-control');
    });

    it('serves it until the stale window closes, and not after', async () => {
      upstreamAnswers({ articles: [1] });
      await call(HEADLINES);
      upstreamAnswers({ code: 'rateLimited' }, { ok: false, status: 429 });

      // Fresh for 15 minutes, then stale for 24 hours
      time += 15 * MINUTE + 24 * HOUR - 1;
      const inside = await call(HEADLINES);
      expect(inside.statusCode).toBe(200);
      expect(inside.headers['x-pulse-cache']).toBe('STALE');

      time += 1;
      const outside = await call(HEADLINES);
      expect(outside.statusCode).toBe(429);
      expect(outside.body).toEqual({ code: 'rateLimited' });
      expect(outside.headers['cache-control']).toBe('no-store');
      expect(outside.headers).not.toHaveProperty('x-pulse-cache');
      expect(outside.headers).not.toHaveProperty('warning');
    });

    it('does not let a failure refresh the stale copy', async () => {
      upstreamAnswers({ articles: [1] });
      await call(HEADLINES);
      time += 20 * MINUTE;
      upstreamAnswers({ code: 'rateLimited' }, { ok: false, status: 429 });
      await call(HEADLINES);

      // Still stale: the next request tries upstream again
      upstreamAnswers({ articles: [2] });
      const res = await call(HEADLINES);
      expect(global.fetch).toHaveBeenCalledTimes(3);
      expect(res.headers['x-pulse-cache']).toBe('MISS');
      expect(res.body).toEqual({ articles: [2] });
    });

    it('revalidates a stale entry when upstream works', async () => {
      upstreamAnswers({ articles: [1] });
      await call(SEARCH);
      time += 31 * MINUTE;
      upstreamAnswers({ articles: [2] });

      const res = await call(SEARCH);

      expect(res.headers['x-pulse-cache']).toBe('MISS');
      expect(res.body).toEqual({ articles: [2] });
      expect(res.headers).not.toHaveProperty('warning');
    });
  });

  describe('errors', () => {
    it.each([
      [429, { status: 'error', code: 'rateLimited' }],
      [426, { status: 'error', code: 'upgradeRequired' }],
      [401, { status: 'error', code: 'apiKeyInvalid' }],
      [403, { errors: ['forbidden'] }],
      [500, { status: 'error' }],
    ])('passes a %i through and never caches it', async (status, body) => {
      upstreamAnswers(body, { ok: false, status });

      const res = await call(HEADLINES);
      expect(res.statusCode).toBe(status);
      expect(res.body).toEqual(body);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.headers).not.toHaveProperty('x-pulse-cache');
      expect(res.headers).not.toHaveProperty('vercel-cdn-cache-control');

      // Not kept: the next request reaches upstream and gets its answer
      upstreamAnswers({ articles: [1] });
      const next = await call(HEADLINES);
      expect(global.fetch).toHaveBeenCalledTimes(2);
      expect(next.statusCode).toBe(200);
      expect(next.headers['x-pulse-cache']).toBe('MISS');
    });

    it('never caches a failed fetch', async () => {
      global.fetch.mockRejectedValue(new Error('offline'));

      const res = await call(SEARCH);
      expect(res.statusCode).toBe(502);
      expect(res.body).toEqual({ error: 'Failed to fetch from news service' });
      expect(res.headers['cache-control']).toBe('no-store');

      const again = await call(SEARCH);
      expect(again.statusCode).toBe(502);
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });
  });

  describe('the key', () => {
    it('reaches upstream and nothing else, on a miss, a hit and a stale answer', async () => {
      const keys = [NEWSAPI_KEY, GNEWS_KEY, 'client-secret'];
      const seen = [];
      const cases = [
        ['https://newsapi.org/v2/everything?q=x&apiKey=client-secret', NEWSAPI_KEY, 'apiKey'],
        ['https://gnews.io/api/v4/search?q=x&token=client-secret', GNEWS_KEY, 'apikey'],
      ];

      for (const [url, key, param] of cases) {
        global.fetch.mockReset();
        upstreamAnswers({ articles: [1] });
        const miss = await call(url);
        expect(miss.headers['x-pulse-cache']).toBe('MISS');
        const sent = new URL(global.fetch.mock.calls[0][0]);
        expect(sent.searchParams.getAll(param)).toEqual([key]);
        expect(sent.toString()).not.toContain('client-secret');

        const hit = await call(url);
        expect(hit.headers['x-pulse-cache']).toBe('HIT');

        time += 31 * MINUTE;
        global.fetch.mockRejectedValue(
          new Error(`request to ${sent.toString()} failed`),
        );
        const stale = await call(url);
        expect(stale.headers['x-pulse-cache']).toBe('STALE');

        seen.push(visible(miss), visible(hit), visible(stale));
      }

      const exposed = seen.join('') + JSON.stringify(errorLog.mock.calls);
      for (const key of keys) {
        expect(exposed).not.toContain(key);
      }
      expect(exposed.toLowerCase()).not.toContain('apikey');
    });
  });
});
