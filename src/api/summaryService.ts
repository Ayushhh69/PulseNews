/**
 * Client for the summary function (api/summarize.js).
 *
 * The function holds the Anthropic key; the app only sends the article's
 * headline and the text it has. Any failure, a function that is not
 * configured (500), a rate limit, no network, comes back as "unavailable":
 * the article page then shows a quiet note, never an error screen.
 */
import axios from 'axios';
import { proxyOrigin } from './apiClient';
import type { Article } from '../types/article';

/** Caps the function enforces (api/summarize.js); longer input is refused */
const MAX_TITLE_CHARS = 300;
const MAX_SOURCE_CHARS = 100;
const MAX_TEXT_CHARS = 4000;
const MIN_TEXT_CHARS = 80;

/**
 * The text travels in the query string so the answer can be cached at the
 * edge; this keeps the encoded request well inside URL length limits.
 */
const MAX_ENCODED_TEXT = 6000;

export type SummaryResult =
  | { status: 'ok'; bullets: string[] }
  | { status: 'unavailable' };

export interface SummaryInput {
  url: string;
  title: string;
  source: string;
  text: string;
}

function tidy(text: string): string {
  return text
    .replace(/\s*(…|\.\.\.)?\s*\[\+?\d+ chars\]\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Cut text at a word boundary so its URL-encoded form fits the budget */
function fitEncoded(text: string, budget: number): string {
  let fitted = text;
  while (fitted.length > 0 && encodeURIComponent(fitted).length > budget) {
    const shorter = fitted.slice(0, Math.floor(fitted.length * 0.9));
    const lastSpace = shorter.lastIndexOf(' ');
    fitted = lastSpace > 0 ? shorter.slice(0, lastSpace) : shorter;
  }
  return fitted;
}

/**
 * What to send for an article, or null when there is too little text to
 * summarise. `fullText` is the reader text saved for offline use, when the
 * article has one; otherwise the description and the (truncated) content
 * the news service supplied.
 */
export function buildSummaryInput(
  article: Pick<
    Article,
    'url' | 'title' | 'source' | 'description' | 'content'
  >,
  fullText?: string | null,
): SummaryInput | null {
  if (!/^https:\/\//i.test(article.url)) {
    return null;
  }
  const description = tidy(article.description || '');
  const content = tidy(article.content || '');
  let text = tidy(fullText || '');
  if (!text) {
    // The content usually repeats the description's first words
    text =
      description && content && !content.startsWith(description.slice(0, 40))
        ? `${description} ${content}`
        : content.length >= description.length
        ? content
        : description;
  }
  text = fitEncoded(text.slice(0, MAX_TEXT_CHARS), MAX_ENCODED_TEXT);
  if (text.length < MIN_TEXT_CHARS) {
    return null;
  }
  return {
    url: article.url,
    title: tidy(article.title).slice(0, MAX_TITLE_CHARS),
    source: tidy(article.source || '').slice(0, MAX_SOURCE_CHARS),
    text,
  };
}

function isBullets(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every(item => typeof item === 'string' && item.trim() !== '')
  );
}

/** Requests in flight by article URL, so one article is asked for once */
const inFlight = new Map<string, Promise<SummaryResult>>();

export function fetchSummary(input: SummaryInput): Promise<SummaryResult> {
  const pending = inFlight.get(input.url);
  if (pending) {
    return pending;
  }
  const request = axios
    .get(`${proxyOrigin()}/api/summarize`, {
      params: input,
      timeout: 30000,
    })
    .then((response): SummaryResult => {
      const bullets = (response.data as { bullets?: unknown } | null)?.bullets;
      return isBullets(bullets)
        ? { status: 'ok', bullets }
        : { status: 'unavailable' };
    })
    .catch((): SummaryResult => ({ status: 'unavailable' }))
    .finally(() => {
      inFlight.delete(input.url);
    });
  inFlight.set(input.url, request);
  return request;
}
