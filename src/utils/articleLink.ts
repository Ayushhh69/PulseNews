/**
 * Links that open one article in the app from outside it: a tap on the
 * home-screen widget (pulsenews://article?...) or on a push notification
 * (the same fields, delivered as the message's data).
 *
 * The link carries what the article page needs to draw itself, because the
 * app may be started cold with an empty feed. Everything in a link is
 * untrusted input: only an https article address is accepted, the image
 * must be https too, and every text is trimmed and capped.
 */
import { generateArticleId } from './deduplication';
import type { Article } from '../types/article';

export const LINK_SCHEME = 'pulsenews';
const LINK_PREFIX = `${LINK_SCHEME}://article`;

const MAX_URL = 2000;
const MAX_TITLE = 300;
const MAX_SOURCE = 100;
const MAX_DESCRIPTION = 500;

export interface ArticleLinkFields {
  url?: unknown;
  title?: unknown;
  source?: unknown;
  description?: unknown;
  image?: unknown;
  publishedAt?: unknown;
}

const text = (value: unknown, max: number): string =>
  typeof value === 'string'
    ? value.replace(/\s+/g, ' ').trim().slice(0, max)
    : '';

function httpsUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > MAX_URL) {
    return null;
  }
  const trimmed = value.trim();
  // No spaces, quotes or angle brackets: a plain https address only
  return /^https:\/\/[^\s"'<>\\]+$/i.test(trimmed) ? trimmed : null;
}

/** An article from the fields of a link or notification, or null */
export function articleFromFields(fields: ArticleLinkFields | null | undefined): Article | null {
  if (!fields || typeof fields !== 'object') {
    return null;
  }
  const url = httpsUrl(fields.url);
  const title = text(fields.title, MAX_TITLE);
  if (!url || !title) {
    return null;
  }
  const published = text(fields.publishedAt, 40);
  const time = published ? new Date(published).getTime() : NaN;
  return {
    id: generateArticleId(url),
    title,
    description: text(fields.description, MAX_DESCRIPTION),
    content: '',
    url,
    imageUrl: httpsUrl(fields.image),
    source: text(fields.source, MAX_SOURCE) || 'News',
    author: null,
    publishedAt: Number.isNaN(time)
      ? new Date().toISOString()
      : new Date(time).toISOString(),
    category: 'general',
    // Unknown here; the page's "Source:" line is the only reader of it
    apiSource: 'gnews',
  };
}

function decode(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '));
  } catch {
    return '';
  }
}

/** The article a pulsenews://article?... link points at, or null */
export function parseArticleLink(link: unknown): Article | null {
  if (typeof link !== 'string' || link.length > MAX_URL * 3) {
    return null;
  }
  if (!link.toLowerCase().startsWith(LINK_PREFIX)) {
    return null;
  }
  const rest = link.slice(LINK_PREFIX.length);
  if (rest !== '' && rest[0] !== '?' && rest !== '/' && !rest.startsWith('/?')) {
    return null;
  }
  const query = rest.includes('?') ? rest.slice(rest.indexOf('?') + 1) : '';
  const fields: Record<string, string> = {};
  for (const pair of query.split('&')) {
    if (!pair) {
      continue;
    }
    const equals = pair.indexOf('=');
    const name = decode(equals < 0 ? pair : pair.slice(0, equals));
    if (!(name in fields)) {
      fields[name] = equals < 0 ? '' : decode(pair.slice(equals + 1));
    }
  }
  return articleFromFields(fields);
}

/** The link the widget uses for an article */
export function buildArticleLink(
  article: Pick<Article, 'url' | 'title' | 'source' | 'imageUrl' | 'publishedAt'> & {
    description?: string;
  },
): string {
  const fields: [string, string | null | undefined][] = [
    ['url', article.url],
    ['title', article.title.slice(0, MAX_TITLE)],
    ['source', article.source.slice(0, MAX_SOURCE)],
    ['description', article.description?.slice(0, MAX_DESCRIPTION)],
    ['image', article.imageUrl],
    ['publishedAt', article.publishedAt],
  ];
  const query = fields
    .filter(([, value]) => typeof value === 'string' && value !== '')
    .map(([name, value]) => `${name}=${encodeURIComponent(value as string)}`)
    .join('&');
  return `${LINK_PREFIX}?${query}`;
}
