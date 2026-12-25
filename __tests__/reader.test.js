import { Buffer } from 'buffer';
import { Readable } from 'stream';
import zlib from 'zlib';
import {
  MAX_BYTES,
  MAX_REDIRECTS,
  ReaderError,
  isBlockedAddress,
  resolvePublicAddress,
  safeFetchHtml,
  validateTargetUrl,
} from '../api/_lib/safeFetch';
import {
  MAX_TEXT_CHARS,
  decodeEntities,
  extractArticle,
} from '../api/_lib/extract';
import { createReaderHandler } from '../api/reader';

const PUBLIC = [{ address: '93.184.216.34', family: 4 }];
const publicLookup = jest.fn(async () => PUBLIC);

const SENTENCE =
  'The city council voted on Tuesday to approve the new transit plan after months of debate and public hearings. ';
const paragraphs = count =>
  Array.from({ length: count }, (_, i) => `<p>${i + 1}. ${SENTENCE}</p>`).join('\n');

const page = body =>
  `<!doctype html><html><head><title>Transit plan approved - Example Times</title>
  <meta property="og:site_name" content="Example Times">
  <meta property="og:title" content="Transit plan approved"></head>
  <body><nav><p>${SENTENCE} navigation text that must not appear</p></nav>
  <article>${body}</article>
  <script>var secret = "script text that must not appear";</script>
  <footer><p>${SENTENCE} footer text that must not appear</p></footer></body></html>`;

function response(body, { status = 200, headers = {} } = {}) {
  const abort = jest.fn();
  return {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8', ...headers },
    stream: Readable.from(
      body === undefined ? [] : [Buffer.isBuffer(body) ? body : Buffer.from(body)],
    ),
    abort,
  };
}

/** A transport that answers from a map of url -> response factory */
function transportFor(routes) {
  return jest.fn(async url => {
    const make = routes[url.toString()];
    if (!make) {
      throw new Error(`unexpected request to ${url}`);
    }
    return make();
  });
}

async function rejection(promise) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected a rejection');
}

beforeEach(() => {
  publicLookup.mockClear();
});

describe('isBlockedAddress', () => {
  it.each([
    '127.0.0.1',
    '127.255.255.254',
    '10.0.0.1',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '224.0.0.1',
    '255.255.255.255',
    '::1',
    '::',
    'fe80::1',
    'fc00::1',
    'fd12:3456::1',
    '::ffff:127.0.0.1',
    '::ffff:10.0.0.1',
    '::ffff:7f00:1',
    '64:ff9b::7f00:1',
    'ff02::1',
    'not-an-address',
    '',
    undefined,
  ])('blocks %s', address => {
    expect(isBlockedAddress(address)).toBe(true);
  });

  it.each([
    '93.184.216.34',
    '8.8.8.8',
    '172.15.255.255',
    '172.32.0.1',
    '2606:4700:4700::1111',
    '::ffff:8.8.8.8',
  ])('allows %s', address => {
    expect(isBlockedAddress(address)).toBe(false);
  });
});

describe('validateTargetUrl', () => {
  it('accepts a plain https address', () => {
    expect(validateTargetUrl('https://news.example.com/story?id=1').hostname).toBe(
      'news.example.com',
    );
  });

  it.each([
    ['nothing', undefined, 400],
    ['an empty string', '', 400],
    ['not a URL', 'story', 400],
    ['an over-long address', `https://news.example.com/${'a'.repeat(2100)}`, 400],
    ['http', 'http://news.example.com/story', 403],
    ['a file address', 'file:///etc/passwd', 403],
    ['ftp', 'ftp://news.example.com/story', 403],
    ['a user name', 'https://user@news.example.com/story', 403],
    ['a password', 'https://user:pass@news.example.com/story', 403],
    ['a custom port', 'https://news.example.com:8443/story', 403],
    ['an IPv4 host', 'https://127.0.0.1/story', 403],
    ['a public IPv4 host', 'https://93.184.216.34/story', 403],
    ['a decimal IP host', 'https://2130706433/story', 403],
    ['a hex IP host', 'https://0x7f.0.0.1/story', 403],
    ['an IPv6 host', 'https://[::1]/story', 403],
    ['localhost', 'https://localhost/story', 403],
    ['a single-label host', 'https://intranet/story', 403],
    ['a .local host', 'https://printer.local/story', 403],
    ['a .internal host', 'https://metadata.google.internal/x', 403],
    ['a reserved .example host', 'https://news.example/story', 403],
  ])('refuses %s', (_label, raw, status) => {
    let error;
    try {
      validateTargetUrl(raw);
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(ReaderError);
    expect(error.status).toBe(status);
  });
});

describe('resolvePublicAddress', () => {
  it('returns a public address', async () => {
    await expect(resolvePublicAddress('news.example.com', publicLookup)).resolves.toEqual({
      address: '93.184.216.34',
      family: 4,
    });
  });

  it('refuses a host that resolves to a private address', async () => {
    const error = await rejection(
      resolvePublicAddress('news.example.com', async () => [
        { address: '10.0.0.5', family: 4 },
      ]),
    );
    expect(error.status).toBe(403);
  });

  it('refuses a host when only one of several addresses is private', async () => {
    const error = await rejection(
      resolvePublicAddress('news.example.com', async () => [
        ...PUBLIC,
        { address: '169.254.169.254', family: 4 },
      ]),
    );
    expect(error.status).toBe(403);
  });

  it('answers 502 when the name does not resolve', async () => {
    const failed = await rejection(
      resolvePublicAddress('news.example.com', async () => {
        throw new Error('ENOTFOUND');
      }),
    );
    expect(failed.status).toBe(502);
    const empty = await rejection(resolvePublicAddress('news.example.com', async () => []));
    expect(empty.status).toBe(502);
  });
});

describe('safeFetchHtml', () => {
  it('fetches a page from the checked address', async () => {
    const transport = transportFor({
      'https://news.example.com/story': () => response('<p>hello</p>'),
    });
    const result = await safeFetchHtml('https://news.example.com/story', {
      lookup: publicLookup,
      transport,
    });
    expect(result).toEqual({
      html: '<p>hello</p>',
      finalUrl: 'https://news.example.com/story',
      truncated: false,
    });
    // Connected to the address that was checked, with no cookies or auth
    const [, target, options] = transport.mock.calls[0];
    expect(target).toEqual({ address: '93.184.216.34', family: 4 });
    expect(Object.keys(options.headers).map(name => name.toLowerCase())).toEqual([
      'user-agent',
      'accept',
      'accept-encoding',
      'accept-language',
    ]);
  });

  it('never asks the network about a refused address', async () => {
    const transport = jest.fn();
    const error = await rejection(
      safeFetchHtml('https://127.0.0.1/admin', { lookup: publicLookup, transport }),
    );
    expect(error.status).toBe(403);
    expect(publicLookup).not.toHaveBeenCalled();
    expect(transport).not.toHaveBeenCalled();
  });

  it('does not connect when the host resolves to a private address', async () => {
    const transport = jest.fn();
    const error = await rejection(
      safeFetchHtml('https://rebind.example.com/x', {
        lookup: async () => [{ address: '192.168.0.10', family: 4 }],
        transport,
      }),
    );
    expect(error.status).toBe(403);
    expect(transport).not.toHaveBeenCalled();
  });

  it('follows a redirect to a public host after checking it', async () => {
    const first = response(undefined, {
      status: 301,
      headers: { location: 'https://www.news.example.com/story' },
    });
    const transport = transportFor({
      'https://news.example.com/story': () => first,
      'https://www.news.example.com/story': () => response('<p>moved</p>'),
    });
    const result = await safeFetchHtml('https://news.example.com/story', {
      lookup: publicLookup,
      transport,
    });
    expect(result.finalUrl).toBe('https://www.news.example.com/story');
    expect(result.html).toBe('<p>moved</p>');
    expect(first.abort).toHaveBeenCalled();
    // Each hop is resolved and checked
    expect(publicLookup).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['an IP address', 'https://169.254.169.254/latest/meta-data/'],
    ['plain http', 'http://news.example.com/story'],
    ['localhost', 'https://localhost/admin'],
    ['a custom port', 'https://news.example.com:8080/story'],
  ])('refuses a redirect to %s', async (_label, location) => {
    const transport = transportFor({
      'https://news.example.com/story': () =>
        response(undefined, { status: 302, headers: { location } }),
    });
    const error = await rejection(
      safeFetchHtml('https://news.example.com/story', { lookup: publicLookup, transport }),
    );
    expect(error.status).toBe(403);
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it('refuses a redirect to a host that resolves to a private address', async () => {
    const transport = transportFor({
      'https://news.example.com/story': () =>
        response(undefined, {
          status: 302,
          headers: { location: 'https://inside.example.com/secret' },
        }),
    });
    const lookup = jest.fn(async host =>
      host === 'inside.example.com' ? [{ address: '10.1.2.3', family: 4 }] : PUBLIC,
    );
    const error = await rejection(
      safeFetchHtml('https://news.example.com/story', { lookup, transport }),
    );
    expect(error.status).toBe(403);
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it('gives up after too many redirects', async () => {
    const transport = jest.fn(async url => {
      const hop = Number(url.searchParams.get('hop') || 0);
      return response(undefined, {
        status: 302,
        headers: { location: `https://news.example.com/story?hop=${hop + 1}` },
      });
    });
    const error = await rejection(
      safeFetchHtml('https://news.example.com/story', { lookup: publicLookup, transport }),
    );
    expect(error.status).toBe(502);
    expect(transport).toHaveBeenCalledTimes(MAX_REDIRECTS + 1);
  });

  it.each(['application/pdf', 'application/json', 'image/png', 'text/plain', ''])(
    'refuses content type "%s"',
    async type => {
      const made = response('%PDF', { headers: { 'content-type': type } });
      const transport = transportFor({ 'https://news.example.com/file': () => made });
      const error = await rejection(
        safeFetchHtml('https://news.example.com/file', { lookup: publicLookup, transport }),
      );
      expect(error.status).toBe(415);
      expect(made.abort).toHaveBeenCalled();
    },
  );

  it('answers 502 for an upstream error status', async () => {
    const transport = transportFor({
      'https://news.example.com/gone': () => response('nope', { status: 404 }),
    });
    const error = await rejection(
      safeFetchHtml('https://news.example.com/gone', { lookup: publicLookup, transport }),
    );
    expect(error.status).toBe(502);
  });

  it('stops reading at the size cap', async () => {
    const chunk = Buffer.alloc(512 * 1024, 'a');
    const made = {
      status: 200,
      headers: { 'content-type': 'text/html' },
      stream: Readable.from([chunk, chunk, chunk, chunk, chunk, chunk]),
      abort: jest.fn(),
    };
    const transport = transportFor({ 'https://news.example.com/big': () => made });
    const result = await safeFetchHtml('https://news.example.com/big', {
      lookup: publicLookup,
      transport,
    });
    expect(result.truncated).toBe(true);
    expect(result.html.length).toBe(MAX_BYTES);
    expect(made.abort).toHaveBeenCalled();
  });

  it('caps a compressed page by its decompressed size', async () => {
    const bomb = zlib.gzipSync(Buffer.alloc(MAX_BYTES * 3, 'a'));
    expect(bomb.length).toBeLessThan(64 * 1024);
    const transport = transportFor({
      'https://news.example.com/gz': () =>
        response(bomb, { headers: { 'content-encoding': 'gzip' } }),
    });
    const result = await safeFetchHtml('https://news.example.com/gz', {
      lookup: publicLookup,
      transport,
    });
    expect(result.truncated).toBe(true);
    expect(result.html.length).toBe(MAX_BYTES);
  });

  it('decodes gzip and the declared character set', async () => {
    const latin1 = Buffer.from('<p>caf\xe9</p>', 'latin1');
    const transport = transportFor({
      'https://news.example.com/fr': () =>
        response(zlib.gzipSync(latin1), {
          headers: {
            'content-type': 'text/html; charset=iso-8859-1',
            'content-encoding': 'gzip',
          },
        }),
    });
    const result = await safeFetchHtml('https://news.example.com/fr', {
      lookup: publicLookup,
      transport,
    });
    expect(result.html).toBe('<p>café</p>');
  });

  it('answers 504 when the publisher is too slow', async () => {
    const stream = new Readable({ read() {} });
    const made = {
      status: 200,
      headers: { 'content-type': 'text/html' },
      stream,
      abort: jest.fn(() => stream.destroy()),
    };
    const transport = transportFor({ 'https://news.example.com/slow': () => made });
    const error = await rejection(
      safeFetchHtml('https://news.example.com/slow', {
        lookup: publicLookup,
        transport,
        deadlineMs: 30,
      }),
    );
    expect(error.status).toBe(504);
    expect(made.abort).toHaveBeenCalled();
  });

  it('turns a transport failure into a 502', async () => {
    const error = await rejection(
      safeFetchHtml('https://news.example.com/x', {
        lookup: publicLookup,
        transport: async () => {
          throw new Error('ECONNRESET');
        },
      }),
    );
    expect(error.status).toBe(502);
  });
});

describe('extractArticle', () => {
  it('takes the paragraphs of the article and nothing around them', () => {
    const result = extractArticle(page(paragraphs(6)));
    expect(result.title).toBe('Transit plan approved');
    expect(result.siteName).toBe('Example Times');
    expect(result.complete).toBe(true);
    expect(result.text.split('\n\n')).toHaveLength(6);
    expect(result.text).not.toMatch(/must not appear/);
    expect(result.text).not.toMatch(/[<>]/);
  });

  it('prefers the articleBody of the page’s structured data', () => {
    const body = Array.from({ length: 6 }, (_, i) => `Structured ${i}. ${SENTENCE}`).join(
      '\n',
    );
    const html = `<html><head><script type="application/ld+json">${JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'WebSite', name: 'Example' },
        { '@type': 'NewsArticle', headline: 'From JSON-LD', articleBody: body },
      ],
    })}</script></head><body><article>${paragraphs(6)}</article></body></html>`;
    const result = extractArticle(html);
    expect(result.title).toBe('From JSON-LD');
    expect(result.text.startsWith('Structured 0.')).toBe(true);
    expect(result.text.split('\n\n')).toHaveLength(6);
  });

  it('survives broken structured data', () => {
    const html = `<html><head><script type="application/ld+json">{not json</script></head><body><article>${paragraphs(
      6,
    )}</article></body></html>`;
    expect(extractArticle(html).complete).toBe(true);
  });

  it('returns text only: no tags, scripts, handlers or links', () => {
    const html = page(
      `${paragraphs(5)}<p onclick="steal()">A <a href="https://evil.example.com/x">linked</a> word and <img src=x onerror=alert(1)> an image inside a long enough paragraph of text.</p><p>&lt;script&gt;alert(1)&lt;/script&gt; appears as harmless characters in this long paragraph of text.</p>`,
    );
    const { text } = extractArticle(html);
    expect(text).toContain('A linked word and an image inside');
    expect(text).not.toMatch(/<a |<img|onclick|onerror|href|evil\.example/);
    // Escaped markup stays text; the client renders it as characters
    expect(text).toContain('<script>alert(1)</script> appears as harmless');
  });

  it('skips link lists, boilerplate and repeats', () => {
    const html = page(
      `${paragraphs(5)}
       <p><a href="/a">Read this other story about something else entirely today</a></p>
       <p>Advertisement: buy the thing that is advertised here right now, today only.</p>
       <p>1. ${SENTENCE}</p>
       <ul><li>Home</li><li>World</li></ul>`,
    );
    const parts = extractArticle(html).text.split('\n\n');
    expect(parts).toHaveLength(5);
  });

  it('falls back to <main>, then the body', () => {
    const inMain = `<html><body><main>${paragraphs(6)}</main></body></html>`;
    expect(extractArticle(inMain).complete).toBe(true);
    const inBody = `<html><body><div>${paragraphs(6)}</div></body></html>`;
    expect(extractArticle(inBody).complete).toBe(true);
  });

  it('reports a teaser or an empty page as incomplete', () => {
    expect(extractArticle(page('<p>Subscribe to keep reading this story.</p>'))).toMatchObject({
      complete: false,
    });
    expect(extractArticle('<html><body><div id="root"></div></body></html>')).toMatchObject(
      { text: '', complete: false },
    );
    expect(extractArticle('')).toMatchObject({ text: '', title: '', siteName: '' });
  });

  it('caps very long text at a paragraph break', () => {
    const result = extractArticle(page(paragraphs(900)));
    expect(result.text.length).toBeLessThanOrEqual(MAX_TEXT_CHARS);
    expect(result.complete).toBe(false);
    expect(result.text.endsWith('public hearings.')).toBe(true);
  });

  it('keeps non-English text', () => {
    const russian =
      'Городской совет во вторник одобрил новый транспортный план после нескольких месяцев обсуждений и общественных слушаний. ';
    const html = `<html><body><article>${Array.from(
      { length: 6 },
      (_, i) => `<p>${i}. ${russian}</p>`,
    ).join('')}</article></body></html>`;
    const result = extractArticle(html);
    expect(result.complete).toBe(true);
    expect(result.text).toContain('Городской совет');
  });

  it('decodes entities', () => {
    expect(decodeEntities('A &amp; B &#8212; C &#x27;d&#x27; &nbsp;&unknown; &#0; &#99999999;')).toBe(
      "A & B — C 'd'  &unknown;    ",
    );
  });
});

describe('reader function', () => {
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

  const URL_OK = 'https://news.example.com/story';

  function setup(routes) {
    const transport = transportFor(
      routes ?? { [URL_OK]: () => response(page(paragraphs(6))) },
    );
    const handler = createReaderHandler({ lookup: publicLookup, transport });
    const call = async (query = { url: URL_OK }, method = 'GET', headers = {}) => {
      const res = createRes();
      await handler({ method, query, headers }, res);
      return res;
    };
    return { call, transport };
  }

  let errorSpy;
  beforeEach(() => {
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    errorSpy.mockRestore();
  });

  it('returns the text of the article as JSON', async () => {
    const { call } = setup();
    const res = await call();
    expect(res.statusCode).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual([
      'siteName',
      'text',
      'title',
      'truncated',
      'url',
      'wordCount',
    ]);
    expect(res.body).toMatchObject({
      url: URL_OK,
      title: 'Transit plan approved',
      siteName: 'Example Times',
      truncated: false,
    });
    expect(res.body.wordCount).toBeGreaterThan(100);
    expect(res.body.text).not.toMatch(/[<>]/);
    expect(res.headers['cache-control']).toMatch(/s-maxage=86400/);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['access-control-allow-origin']).toBe('*');
  });

  it('answers preflight and refuses other methods', async () => {
    const { call, transport } = setup();
    const preflight = await call({ url: URL_OK }, 'OPTIONS');
    expect(preflight.statusCode).toBe(204);
    expect(preflight.headers['access-control-allow-methods']).toBe('GET, OPTIONS');
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
      const res = await call({ url: URL_OK }, method);
      expect(res.statusCode).toBe(405);
      expect(res.headers.allow).toBe('GET, OPTIONS');
    }
    expect(transport).not.toHaveBeenCalled();
  });

  it.each([
    [{}, 400],
    [{ url: '' }, 400],
    [{ url: 'http://news.example.com/story' }, 403],
    [{ url: 'https://127.0.0.1/' }, 403],
    [{ url: 'https://169.254.169.254/latest/meta-data/' }, 403],
    [{ url: 'https://localhost/admin' }, 403],
    [{ url: 'https://user:pass@news.example.com/' }, 403],
    [{ url: 'https://news.example.com:8443/' }, 403],
  ])('refuses %j with %i and fetches nothing', async (query, status) => {
    const { call, transport } = setup();
    const res = await call(query);
    expect(res.statusCode).toBe(status);
    expect(res.body.error).toEqual(expect.any(String));
    expect(res.headers['cache-control']).toBe('no-store');
    expect(transport).not.toHaveBeenCalled();
    expect(publicLookup).not.toHaveBeenCalled();
  });

  it('uses only the first url when several are sent', async () => {
    const { call } = setup();
    const res = await call({ url: [URL_OK, 'https://127.0.0.1/'] });
    expect(res.statusCode).toBe(200);
  });

  it('answers 422 when no article text is found', async () => {
    const { call } = setup({
      [URL_OK]: () => response('<html><body><div id="app"></div></body></html>'),
    });
    const res = await call();
    expect(res.statusCode).toBe(422);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('passes on the status of a refused page', async () => {
    const { call } = setup({
      [URL_OK]: () => response('%PDF', { headers: { 'content-type': 'application/pdf' } }),
    });
    expect((await call()).statusCode).toBe(415);
  });

  it('serves a repeat from memory without fetching again', async () => {
    const { call, transport } = setup();
    const first = await call();
    const second = await call();
    expect(second.statusCode).toBe(200);
    expect(second.body).toEqual(first.body);
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it('limits how many pages one client can ask for', async () => {
    const routes = {};
    for (let i = 0; i < 31; i++) {
      routes[`https://news.example.com/story-${i}`] = () => response(page(paragraphs(6)));
    }
    const { call } = setup(routes);
    const headers = { 'x-forwarded-for': '203.0.113.9' };
    for (let i = 0; i < 30; i++) {
      const res = await call({ url: `https://news.example.com/story-${i}` }, 'GET', headers);
      expect(res.statusCode).toBe(200);
    }
    const blocked = await call({ url: 'https://news.example.com/story-30' }, 'GET', headers);
    expect(blocked.statusCode).toBe(429);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    // Another client is not affected
    const other = await call({ url: 'https://news.example.com/story-30' }, 'GET', {
      'x-forwarded-for': '203.0.113.10',
    });
    expect(other.statusCode).toBe(200);
  });

  it('does not leak details of an unexpected failure', async () => {
    const handler = createReaderHandler({
      lookup: publicLookup,
      transport: async () => ({
        status: 200,
        headers: { 'content-type': 'text/html' },
        get stream() {
          throw new TypeError('internal detail /var/task/secret');
        },
        abort() {},
      }),
    });
    const res = createRes();
    await handler({ method: 'GET', query: { url: URL_OK }, headers: {} }, res);
    expect(res.statusCode).toBe(502);
    expect(JSON.stringify(res.body)).not.toMatch(/secret|var\/task/);
  });
});
