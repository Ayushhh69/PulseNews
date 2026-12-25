/**
 * What a search can ask the services for beyond the words: how far back to
 * look and in what order. Only parameters both services document are used:
 *
 * | | NewsAPI /v2/everything | GNews /api/v4/search |
 * |--|--|--|
 * | Since | `from` (ISO 8601) | `from` (ISO 8601 with time zone) |
 * | Order | `sortBy`: publishedAt, relevancy | `sortby`: publishedAt, relevance |
 *
 * Both free plans reach back about a month, so "Past month" is the widest
 * range offered next to "Any time" (which sends no date at all).
 */
export type SearchRange = 'any' | 'day' | 'week' | 'month';
export type SearchOrder = 'newest' | 'relevance';

export interface SearchOptions {
  range?: SearchRange;
  order?: SearchOrder;
}

export const SEARCH_RANGES: { value: SearchRange; label: string }[] = [
  { value: 'any', label: 'Any time' },
  { value: 'day', label: 'Past 24 hours' },
  { value: 'week', label: 'Past week' },
  { value: 'month', label: 'Past month' },
];

const RANGE_MS: Record<Exclude<SearchRange, 'any'>, number> = {
  day: 24 * 60 * 60 * 1000,
  week: 7 * 24 * 60 * 60 * 1000,
  month: 30 * 24 * 60 * 60 * 1000,
};

const HOUR = 60 * 60 * 1000;

/**
 * The start of a range as "YYYY-MM-DDTHH:00:00Z". It is rounded down to the
 * hour so the same search asked twice within the hour is the same request,
 * which the caches (here and in the proxy) can answer.
 */
export function rangeStart(
  range: SearchRange | undefined,
  now: number = Date.now(),
): string | undefined {
  if (!range || range === 'any') {
    return undefined;
  }
  const start = Math.floor((now - RANGE_MS[range]) / HOUR) * HOUR;
  return new Date(start).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function newsApiSearchExtras(
  options: SearchOptions | undefined,
  now?: number,
): { from?: string; sortBy: 'publishedAt' | 'relevancy' } {
  const from = rangeStart(options?.range, now);
  return {
    ...(from ? { from } : {}),
    sortBy: options?.order === 'relevance' ? 'relevancy' : 'publishedAt',
  };
}

export function gnewsSearchExtras(
  options: SearchOptions | undefined,
  now?: number,
): { from?: string; sortby?: 'relevance' } {
  const from = rangeStart(options?.range, now);
  return {
    ...(from ? { from } : {}),
    ...(options?.order === 'relevance' ? { sortby: 'relevance' as const } : {}),
  };
}

/** The options as part of a cache key; empty for the defaults */
export function searchOptionsKey(options?: SearchOptions): string {
  const range = options?.range && options.range !== 'any' ? options.range : '';
  const order = options?.order === 'relevance' ? 'relevance' : '';
  return range || order ? `|${range}|${order}` : '';
}
