/**
 * Serverless function: the readable text of one article, for offline
 * reading.
 *
 *   GET /api/reader?url=<https address of the article>
 *   -> 200 { url, title, siteName, text, wordCount, truncated }
 *
 * The news services return only the first couple of hundred characters of
 * an article. When a reader saves an article, the app asks this function
 * for the publisher's page and keeps the extracted text on the device as a
 * personal offline copy, next to the link to the original.
 *
 * The address comes from the client, so the fetch is the dangerous part;
 * every rule that makes it safe is in ./_lib/safeFetch.js. This file adds
 * the request checks, a per-client rate limit, caching, and the promise
 * that only plain text ever leaves the function. It needs no API key.
 */
import { ReaderError, safeFetchHtml, validateTargetUrl } from './_lib/safeFetch.js';
import { MIN_TEXT_CHARS, extractArticle } from './_lib/extract.js';
import { clientAddress, createRateLimiter } from './_lib/rateLimit.js';

/** An article's text rarely changes: let the edge keep it for a day */
const CACHE_CONTROL = 'public, s-maxage=86400, stale-while-revalidate=604800';

const MEMORY_MAX = 100;

function first(value) {
  return Array.isArray(value) ? value[0] : value;
}

function fail(res, status, error) {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(status).json({ error });
}

/**
 * Build the handler. `deps` replaces DNS and the https transport in tests
 * (see safeFetchHtml); production uses the default export below.
 */
export function createReaderHandler(deps = {}) {
  const limiter = createRateLimiter({ limit: 30, windowMs: 60 * 1000 });
  /** Pages already read by this instance, newest last */
  const memory = new Map();

  return async function handler(req, res) {
    // The same CORS and method rules as api/proxy.js
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    // Whatever is returned is data, never a page to render
    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET, OPTIONS');
      return fail(res, 405, 'Method not allowed');
    }

    let target;
    try {
      // Checked here first so a refused address costs no rate-limit turn
      // and no DNS query; safeFetchHtml checks it again, and every redirect.
      target = validateTargetUrl(first((req.query || {}).url));
    } catch (error) {
      return fail(res, error.status ?? 400, error.message);
    }
    const key = target.toString();

    const remembered = memory.get(key);
    if (remembered) {
      res.setHeader('Cache-Control', CACHE_CONTROL);
      return res.status(200).json(remembered);
    }

    const turn = limiter.take(clientAddress(req));
    if (!turn.allowed) {
      res.setHeader('Retry-After', String(turn.retryAfterSeconds));
      return fail(res, 429, 'Too many reader requests; try again shortly');
    }

    try {
      const page = await safeFetchHtml(key, deps);
      const article = extractArticle(page.html);

      if (article.text.length < MIN_TEXT_CHARS) {
        return fail(
          res,
          422,
          'The article text could not be extracted from the publisher’s page',
        );
      }

      const body = {
        url: page.finalUrl,
        title: article.title,
        siteName: article.siteName,
        text: article.text,
        wordCount: article.text.split(/\s+/).filter(Boolean).length,
        // The page or the text was cut at a size cap
        truncated: page.truncated || !article.complete,
      };

      if (memory.size >= MEMORY_MAX) {
        memory.delete(memory.keys().next().value);
      }
      memory.set(key, body);

      res.setHeader('Cache-Control', CACHE_CONTROL);
      return res.status(200).json(body);
    } catch (error) {
      if (error instanceof ReaderError) {
        return fail(res, error.status, error.message);
      }
      // Log the host only, as the proxy does
      console.error(
        `Reader error for ${target.hostname}:`,
        error instanceof Error ? error.name : 'unknown error',
      );
      return fail(res, 502, 'The publisher’s page could not be read');
    }
  };
}

export default createReaderHandler();
