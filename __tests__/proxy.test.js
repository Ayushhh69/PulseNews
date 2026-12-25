import handler from '../api/proxy';

const NEWSAPI_KEY = 'test-newsapi-key';
const GNEWS_KEY = 'test-gnews-key';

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

/** The URL the proxy asked the upstream service for */
const fetchedUrl = () => new URL(global.fetch.mock.calls[0][0]);

describe('api/proxy', () => {
  const originalFetch = global.fetch;
  const originalEnv = process.env;
  let errorLog;

  beforeEach(() => {
    process.env = { ...originalEnv, NEWSAPI_KEY, GNEWS_KEY };
    global.fetch = jest.fn();
    errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    process.env = originalEnv;
    global.fetch = originalFetch;
    errorLog.mockRestore();
  });

  describe('request validation', () => {
    it('answers OPTIONS without calling upstream', async () => {
      const res = await call('https://newsapi.org/v2/top-headlines', 'OPTIONS');
      expect(res.statusCode).toBe(204);
      expect(res.ended).toBe(true);
      expect(res.headers['access-control-allow-methods']).toBe('GET, OPTIONS');
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('rejects methods other than GET', async () => {
      const res = await call('https://newsapi.org/v2/top-headlines', 'POST');
      expect(res.statusCode).toBe(405);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('requires targetUrl', async () => {
      const res = await call(undefined);
      expect(res.statusCode).toBe(400);
      expect(res.body).toEqual({ error: 'Missing targetUrl parameter' });
    });

    it('rejects a targetUrl that is not a URL', async () => {
      const res = await call('not a url');
      expect(res.statusCode).toBe(400);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it.each([
      'https://example.com/v2/top-headlines',
      'https://newsapi.org.evil.com/v2/top-headlines',
      'https://evil.com/?x=https://newsapi.org/',
      'https://newsapi.org@evil.com/v2/top-headlines',
      'https://api.gnews.io/api/v4/search',
      'https://gnews.io:8443/api/v4/search',
      'https://user:pass@gnews.io/api/v4/search',
    ])('rejects the host of %s', async targetUrl => {
      const res = await call(targetUrl);
      expect(res.statusCode).toBe(403);
      expect(res.body).toEqual({ error: 'Forbidden target URL' });
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it.each([
      'http://newsapi.org/v2/top-headlines',
      'http://gnews.io/api/v4/search',
      'ftp://gnews.io/api/v4/search',
    ])('rejects non-https %s', async targetUrl => {
      const res = await call(targetUrl);
      expect(res.statusCode).toBe(403);
      expect(global.fetch).not.toHaveBeenCalled();
    });
  });

  describe('key handling', () => {
    it('adds the NewsAPI key and keeps the other parameters', async () => {
      upstreamAnswers({ status: 'ok', articles: [] });

      const res = await call(
        'https://newsapi.org/v2/top-headlines?category=science&page=2',
      );

      expect(global.fetch).toHaveBeenCalledTimes(1);
      const url = fetchedUrl();
      expect(url.origin + url.pathname).toBe(
        'https://newsapi.org/v2/top-headlines',
      );
      expect(url.searchParams.get('category')).toBe('science');
      expect(url.searchParams.get('page')).toBe('2');
      expect(url.searchParams.get('apiKey')).toBe(NEWSAPI_KEY);
      expect(res.statusCode).toBe(200);
      expect(res.body).toEqual({ status: 'ok', articles: [] });
    });

    it('adds the GNews key', async () => {
      upstreamAnswers({ totalArticles: 0, articles: [] });

      await call('https://gnews.io/api/v4/search?q=rock%20%26%20roll');

      const url = fetchedUrl();
      expect(url.hostname).toBe('gnews.io');
      expect(url.searchParams.get('q')).toBe('rock & roll');
      expect(url.searchParams.get('apikey')).toBe(GNEWS_KEY);
      expect(url.searchParams.has('apiKey')).toBe(false);
    });

    it('strips keys supplied by the client', async () => {
      upstreamAnswers({ articles: [] });

      await call(
        'https://newsapi.org/v2/everything?q=x&apiKey=client1&apikey=client2&APIKEY=client3&token=client4',
      );

      const url = fetchedUrl();
      expect(url.searchParams.getAll('apiKey')).toEqual([NEWSAPI_KEY]);
      expect(url.searchParams.has('apikey')).toBe(false);
      expect(url.searchParams.has('APIKEY')).toBe(false);
      expect(url.searchParams.has('token')).toBe(false);
      expect(url.toString()).not.toContain('client');
      expect(url.searchParams.get('q')).toBe('x');
    });

    it.each([
      ['https://newsapi.org/v2/top-headlines', 'NEWSAPI_KEY'],
      ['https://gnews.io/api/v4/top-headlines', 'GNEWS_KEY'],
    ])(
      'answers 500 naming the variable when %s has no key',
      async (targetUrl, envVar) => {
        delete process.env[envVar];

        const res = await call(targetUrl);

        expect(res.statusCode).toBe(500);
        expect(res.body.error).toContain(envVar);
        expect(global.fetch).not.toHaveBeenCalled();
        // The other service's key must not appear either
        const text = JSON.stringify(res.body);
        expect(text).not.toContain(NEWSAPI_KEY);
        expect(text).not.toContain(GNEWS_KEY);
      },
    );
  });

  describe('responses', () => {
    it('caches successful answers at the edge', async () => {
      upstreamAnswers({ articles: [] });
      const res = await call('https://gnews.io/api/v4/top-headlines');
      expect(res.headers['cache-control']).toMatch(/s-maxage=300/);
      expect(res.headers['cache-control']).toMatch(/stale-while-revalidate/);
      expect(res.headers['access-control-allow-origin']).toBe('*');
    });

    it('passes an upstream error through without caching it', async () => {
      upstreamAnswers(
        { status: 'error', code: 'rateLimited' },
        { ok: false, status: 429 },
      );
      const res = await call('https://newsapi.org/v2/top-headlines');
      expect(res.statusCode).toBe(429);
      expect(res.body).toEqual({ status: 'error', code: 'rateLimited' });
      expect(res.headers['cache-control']).toBe('no-store');
    });

    it('does not leak the key or upstream URL when the fetch fails', async () => {
      global.fetch.mockRejectedValue(
        new Error(`request to https://gnews.io/?apikey=${GNEWS_KEY} failed`),
      );

      const res = await call('https://gnews.io/api/v4/search?q=x');

      expect(res.statusCode).toBe(502);
      expect(res.headers['cache-control']).toBe('no-store');
      const exposed =
        JSON.stringify(res.body) + JSON.stringify(errorLog.mock.calls);
      expect(exposed).not.toContain(GNEWS_KEY);
      expect(exposed).not.toContain('apikey');
    });
  });
});
