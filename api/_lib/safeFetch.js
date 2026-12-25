/**
 * Fetching a web page whose address a client supplied, safely.
 *
 * A function that fetches any URL it is given can be pointed at the
 * platform's own network (cloud metadata, internal services, localhost).
 * Everything here exists to make that impossible:
 *
 * - only https, on the default port, with no user name or password;
 * - no IP-address hosts and no internal host names;
 * - the host name is resolved first, and the request is refused if ANY of
 *   its addresses is private, loopback, link-local or otherwise not public;
 * - the connection is then made to the address that was checked (the
 *   lookup is pinned), so a second DNS answer cannot swap in another one;
 * - redirects are not followed automatically: each one is validated and
 *   resolved the same way, up to a small limit;
 * - the response must be HTML, its size is capped while it streams, and
 *   the whole operation has one deadline.
 */
import { Buffer } from 'node:buffer';
import dns from 'node:dns';
import https from 'node:https';
import net from 'node:net';
import { TextDecoder } from 'node:util';
import zlib from 'node:zlib';

export const MAX_URL_CHARS = 2000;
export const MAX_REDIRECTS = 4;
/** Decompressed bytes read from a page; the rest is not downloaded */
export const MAX_BYTES = 2 * 1024 * 1024;
export const DEADLINE_MS = 8000;

const USER_AGENT = 'Mozilla/5.0 (compatible; PulseNewsReader/1.0)';

/** An error with the HTTP status the function should answer with */
export class ReaderError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'ReaderError';
    this.status = status;
  }
}

// ─── Addresses ──────────────────────────────────────────────────

function ipv4ToInt(ip) {
  const parts = ip.split('.').map(Number);
  // eslint-disable-next-line no-bitwise
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

/** [network, prefix length] of every IPv4 range that is not public */
const BLOCKED_V4 = [
  ['0.0.0.0', 8], // "this" network
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local, cloud metadata
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // IETF protocol assignments
  ['192.0.2.0', 24], // documentation
  ['192.88.99.0', 24], // 6to4 relay
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // documentation
  ['203.0.113.0', 24], // documentation
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved, broadcast
].map(([network, bits]) => [ipv4ToInt(network), bits]);

function isBlockedV4(ip) {
  const value = ipv4ToInt(ip);
  return BLOCKED_V4.some(([network, bits]) => {
    // eslint-disable-next-line no-bitwise
    const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
    // eslint-disable-next-line no-bitwise
    return (value & mask) >>> 0 === network;
  });
}

/** An IPv6 address as eight 16-bit numbers, or null if it does not parse */
function expandV6(ip) {
  let text = ip.toLowerCase();
  const zone = text.indexOf('%');
  if (zone !== -1) {
    text = text.slice(0, zone);
  }
  // A trailing dotted IPv4 (::ffff:1.2.3.4) becomes two groups
  const lastColon = text.lastIndexOf(':');
  const tail = text.slice(lastColon + 1);
  if (tail.includes('.')) {
    if (!net.isIPv4(tail)) {
      return null;
    }
    const value = ipv4ToInt(tail);
    // eslint-disable-next-line no-bitwise
    const high = (value >>> 16).toString(16);
    // eslint-disable-next-line no-bitwise
    const low = (value & 0xffff).toString(16);
    text = `${text.slice(0, lastColon + 1)}${high}:${low}`;
  }
  const halves = text.split('::');
  if (halves.length > 2) {
    return null;
  }
  const head = halves[0] ? halves[0].split(':') : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - head.length - rest.length;
  if (halves.length === 1 ? missing !== 0 : missing < 0) {
    return null;
  }
  const groups = [...head, ...Array(Math.max(missing, 0)).fill('0'), ...rest].map(
    group => parseInt(group, 16),
  );
  return groups.length === 8 && groups.every(g => g >= 0 && g <= 0xffff)
    ? groups
    : null;
}

function isBlockedV6(ip) {
  const g = expandV6(ip);
  if (!g) {
    return true;
  }
  const embeddedV4 = () =>
    // eslint-disable-next-line no-bitwise
    `${g[6] >> 8}.${g[6] & 0xff}.${g[7] >> 8}.${g[7] & 0xff}`;

  // :: (unspecified) and ::1 (loopback)
  if (g.slice(0, 7).every(x => x === 0) && (g[7] === 0 || g[7] === 1)) {
    return true;
  }
  // ::ffff:a.b.c.d (IPv4-mapped) and ::a.b.c.d (IPv4-compatible)
  if (g.slice(0, 5).every(x => x === 0) && (g[5] === 0xffff || g[5] === 0)) {
    return isBlockedV4(embeddedV4());
  }
  // 64:ff9b::/96 (NAT64): judged by the IPv4 address it carries
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every(x => x === 0)) {
    return isBlockedV4(embeddedV4());
  }
  /* eslint-disable no-bitwise */
  if ((g[0] & 0xfe00) === 0xfc00) {
    return true; // fc00::/7 unique local
  }
  if ((g[0] & 0xffc0) === 0xfe80) {
    return true; // fe80::/10 link-local
  }
  if ((g[0] & 0xffc0) === 0xfec0) {
    return true; // fec0::/10 site-local (deprecated)
  }
  if ((g[0] & 0xff00) === 0xff00) {
    return true; // ff00::/8 multicast
  }
  /* eslint-enable no-bitwise */
  if (g[0] === 0x2001 && g[1] === 0x0db8) {
    return true; // documentation
  }
  if (g[0] === 0x2001 && g[1] === 0) {
    return true; // Teredo: carries an IPv4 address
  }
  if (g[0] === 0x2002) {
    return true; // 6to4: carries an IPv4 address
  }
  return false;
}

/**
 * Whether an address must never be fetched: anything that is not a public
 * unicast address, and anything that does not parse.
 */
export function isBlockedAddress(ip) {
  if (typeof ip !== 'string') {
    return true;
  }
  if (net.isIPv4(ip)) {
    return isBlockedV4(ip);
  }
  if (net.isIPv6(ip)) {
    return isBlockedV6(ip);
  }
  return true;
}

// ─── URLs ───────────────────────────────────────────────────────

const INTERNAL_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.intranet',
  '.lan',
  '.home',
  '.corp',
  '.home.arpa',
  '.test',
  '.invalid',
  '.example',
  '.onion',
];

/**
 * Parse and check an address a client asked for. Throws a ReaderError
 * (400 for something that is not a usable URL, 403 for one that is refused).
 * @returns {URL}
 */
export function validateTargetUrl(raw) {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_URL_CHARS) {
    throw new ReaderError(400, 'Missing or invalid url parameter');
  }
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new ReaderError(400, 'Missing or invalid url parameter');
  }
  if (url.protocol !== 'https:') {
    throw new ReaderError(403, 'Only https addresses can be read');
  }
  if (url.username !== '' || url.password !== '') {
    throw new ReaderError(403, 'Addresses with credentials are refused');
  }
  if (url.port !== '') {
    throw new ReaderError(403, 'Addresses with a port are refused');
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  // new URL() has already turned 0x7f.1, 2130706433 and the like into
  // dotted form, so one check covers every spelling of an IP address.
  if (net.isIP(host.replace(/^\[|\]$/g, '')) !== 0) {
    throw new ReaderError(403, 'Addresses given as an IP are refused');
  }
  if (
    !host.includes('.') ||
    host === 'localhost' ||
    INTERNAL_SUFFIXES.some(suffix => host.endsWith(suffix))
  ) {
    throw new ReaderError(403, 'Internal host names are refused');
  }
  return url;
}

/** dns.lookup for every address of a host, as a promise */
function defaultLookup(hostname) {
  return new Promise((resolve, reject) => {
    dns.lookup(hostname, { all: true, verbatim: true }, (error, addresses) => {
      if (error) {
        reject(error);
      } else {
        resolve(addresses);
      }
    });
  });
}

/**
 * Resolve a host and return one address to connect to. Refuses the host if
 * any of its addresses is not public: a name that answers with both a
 * public and a private address is not given the benefit of the doubt.
 */
export async function resolvePublicAddress(hostname, lookup = defaultLookup) {
  let addresses;
  try {
    addresses = await lookup(hostname);
  } catch {
    throw new ReaderError(502, 'The publisher’s address could not be resolved');
  }
  if (!Array.isArray(addresses) || addresses.length === 0) {
    throw new ReaderError(502, 'The publisher’s address could not be resolved');
  }
  if (addresses.some(entry => isBlockedAddress(entry?.address))) {
    throw new ReaderError(403, 'The address resolves to a private network');
  }
  const chosen = addresses.find(entry => entry.family === 4) ?? addresses[0];
  return { address: chosen.address, family: chosen.family === 6 ? 6 : 4 };
}

// ─── Transport ──────────────────────────────────────────────────

/**
 * One https GET to `url`, connected to the given (already checked) address.
 * Resolves with the status, the headers and the body stream; follows no
 * redirect and reads nothing.
 */
function defaultTransport(url, target, { timeoutMs, headers }) {
  return new Promise((resolve, reject) => {
    const request = https.request(
      {
        protocol: 'https:',
        hostname: url.hostname,
        port: 443,
        path: `${url.pathname}${url.search}`,
        method: 'GET',
        headers,
        agent: false,
        timeout: timeoutMs,
        // The pinned lookup: whatever name is asked for, the socket goes
        // to the address that passed the check. TLS still verifies the
        // certificate against the host name.
        lookup: (_hostname, options, callback) => {
          if (options && options.all) {
            callback(null, [{ address: target.address, family: target.family }]);
          } else {
            callback(null, target.address, target.family);
          }
        },
      },
      response => {
        resolve({
          status: response.statusCode ?? 0,
          headers: response.headers,
          stream: response,
          abort: () => request.destroy(),
        });
      },
    );
    request.on('timeout', () => {
      request.destroy(new Error('timeout'));
    });
    request.on('error', reject);
    request.end();
  });
}

function decoderFor(encoding) {
  switch ((encoding || 'identity').trim().toLowerCase()) {
    case '':
    case 'identity':
      return null;
    case 'gzip':
    case 'x-gzip':
      return zlib.createGunzip();
    case 'deflate':
      return zlib.createInflate();
    case 'br':
      return zlib.createBrotliDecompress();
    default:
      throw new ReaderError(502, 'The publisher used an unsupported encoding');
  }
}

/** Read a stream up to `limit` bytes, then stop downloading */
function readCapped(stream, decoder, limit, abort, deadlineAt) {
  return new Promise((resolve, reject) => {
    const source = decoder ? stream.pipe(decoder) : stream;
    const chunks = [];
    let size = 0;
    let done = false;

    const finish = truncated => {
      if (done) {
        return;
      }
      done = true;
      clearTimeout(timer);
      if (truncated) {
        abort();
      }
      resolve({ body: Buffer.concat(chunks), truncated });
    };
    const fail = error => {
      if (done) {
        return;
      }
      done = true;
      clearTimeout(timer);
      abort();
      reject(error);
    };
    const timer = setTimeout(
      () => fail(new ReaderError(504, 'The publisher took too long to answer')),
      Math.max(0, deadlineAt - Date.now()),
    );

    source.on('data', chunk => {
      if (done) {
        return;
      }
      const room = limit - size;
      if (chunk.length >= room) {
        chunks.push(chunk.subarray(0, room));
        size = limit;
        finish(true);
      } else {
        chunks.push(chunk);
        size += chunk.length;
      }
    });
    source.on('end', () => finish(false));
    source.on('error', () => {
      // A cut-short compressed stream still yields what was decoded
      if (size > 0) {
        finish(true);
      } else {
        fail(new ReaderError(502, 'The publisher’s page could not be read'));
      }
    });
    if (decoder) {
      stream.on('error', () =>
        fail(new ReaderError(502, 'The publisher’s page could not be read')),
      );
    }
  });
}

function charsetOf(contentType, body) {
  const fromHeader = /charset\s*=\s*["']?([\w.:-]+)/i.exec(contentType || '');
  if (fromHeader) {
    return fromHeader[1];
  }
  const head = body.subarray(0, 2048).toString('latin1');
  const fromMeta =
    /<meta[^>]+charset\s*=\s*["']?([\w.:-]+)/i.exec(head) ||
    /<\?xml[^>]+encoding\s*=\s*["']([\w.:-]+)/i.exec(head);
  return fromMeta ? fromMeta[1] : 'utf-8';
}

function decodeBody(body, contentType) {
  const charset = charsetOf(contentType, body);
  try {
    return new TextDecoder(charset).decode(body);
  } catch {
    return new TextDecoder('utf-8').decode(body);
  }
}

const HTML_TYPES = ['text/html', 'application/xhtml+xml'];

/**
 * Fetch a page as text.
 * @param {string} rawUrl the address the client asked for
 * @param {{ lookup?: Function, transport?: Function, now?: () => number }} deps
 *        injected in tests; the defaults use DNS and https
 * @returns {Promise<{ html: string, finalUrl: string, truncated: boolean }>}
 */
export async function safeFetchHtml(rawUrl, deps = {}) {
  const lookup = deps.lookup ?? defaultLookup;
  const transport = deps.transport ?? defaultTransport;
  const deadlineAt = Date.now() + (deps.deadlineMs ?? DEADLINE_MS);

  let url = validateTargetUrl(rawUrl);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const target = await resolvePublicAddress(url.hostname, lookup);
    const timeoutMs = deadlineAt - Date.now();
    if (timeoutMs <= 0) {
      throw new ReaderError(504, 'The publisher took too long to answer');
    }

    let response;
    try {
      response = await transport(url, target, {
        timeoutMs,
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'text/html,application/xhtml+xml;q=0.9',
          'Accept-Encoding': 'gzip, deflate, br',
          'Accept-Language': 'en,*;q=0.5',
        },
      });
    } catch (error) {
      if (error instanceof ReaderError) {
        throw error;
      }
      throw new ReaderError(
        error && error.message === 'timeout' ? 504 : 502,
        'The publisher’s page could not be fetched',
      );
    }

    const { status, headers, stream, abort } = response;

    if (status >= 300 && status < 400) {
      abort();
      const location = headers.location;
      if (!location || hop === MAX_REDIRECTS) {
        throw new ReaderError(502, 'The publisher redirected too many times');
      }
      let next;
      try {
        next = new URL(location, url).toString();
      } catch {
        throw new ReaderError(502, 'The publisher sent an invalid redirect');
      }
      // The redirect target gets the same checks as the first address
      url = validateTargetUrl(next);
      continue;
    }

    if (status !== 200) {
      abort();
      throw new ReaderError(
        502,
        `The publisher answered ${status} instead of the page`,
      );
    }

    const contentType = String(headers['content-type'] || '');
    const mediaType = contentType.split(';')[0].trim().toLowerCase();
    if (!HTML_TYPES.includes(mediaType)) {
      abort();
      throw new ReaderError(415, 'The address is not an HTML page');
    }

    let decoder;
    try {
      decoder = decoderFor(headers['content-encoding']);
    } catch (error) {
      abort();
      throw error;
    }

    const { body, truncated } = await readCapped(
      stream,
      decoder,
      MAX_BYTES,
      abort,
      deadlineAt,
    );
    return {
      html: decodeBody(body, contentType),
      finalUrl: url.toString(),
      truncated,
    };
  }

  throw new ReaderError(502, 'The publisher redirected too many times');
}
