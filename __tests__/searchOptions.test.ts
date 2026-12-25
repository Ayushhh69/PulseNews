/**
 * What a search asks the services for beyond the words: how far back to
 * look, and in what order.
 */
import {
  SEARCH_RANGES,
  gnewsSearchExtras,
  newsApiSearchExtras,
  rangeStart,
  searchOptionsKey,
  type SearchOptions,
  type SearchRange,
} from '../src/utils/searchOptions';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** 10 March 2026, 14:37:25.123 UTC */
const NOW = Date.UTC(2026, 2, 10, 14, 37, 25, 123);

describe('rangeStart', () => {
  it('gives no date for "any time" or no range', () => {
    expect(rangeStart('any', NOW)).toBeUndefined();
    expect(rangeStart(undefined, NOW)).toBeUndefined();
    expect(rangeStart(undefined)).toBeUndefined();
  });

  it('goes back a day, a week or thirty days, rounded down to the hour', () => {
    expect(rangeStart('day', NOW)).toBe('2026-03-09T14:00:00Z');
    expect(rangeStart('week', NOW)).toBe('2026-03-03T14:00:00Z');
    expect(rangeStart('month', NOW)).toBe('2026-02-08T14:00:00Z');
  });

  it('is written as YYYY-MM-DDTHH:00:00Z, without milliseconds', () => {
    for (const range of ['day', 'week', 'month'] as const) {
      expect(rangeStart(range, NOW)).toMatch(
        /^\d{4}-\d{2}-\d{2}T\d{2}:00:00Z$/,
      );
    }
  });

  it('gives the same start all through one hour', () => {
    const top = Date.UTC(2026, 2, 10, 14, 0, 0, 0);
    const end = Date.UTC(2026, 2, 10, 14, 59, 59, 999);
    expect(rangeStart('day', top)).toBe('2026-03-09T14:00:00Z');
    expect(rangeStart('day', end)).toBe('2026-03-09T14:00:00Z');
    expect(rangeStart('day', end + 1)).toBe('2026-03-09T15:00:00Z');
  });

  it('never starts later than the range asked for', () => {
    for (const [range, length] of [
      ['day', DAY],
      ['week', 7 * DAY],
      ['month', 30 * DAY],
    ] as const) {
      const start = Date.parse(rangeStart(range, NOW) as string);
      expect(start).toBeLessThanOrEqual(NOW - length);
      expect(NOW - length - start).toBeLessThan(HOUR);
    }
  });

  it('crosses midnight, a month end and a year end', () => {
    expect(rangeStart('day', Date.UTC(2026, 0, 1, 0, 30))).toBe(
      '2025-12-31T00:00:00Z',
    );
    expect(rangeStart('week', Date.UTC(2026, 2, 3, 5, 10))).toBe(
      '2026-02-24T05:00:00Z',
    );
    expect(rangeStart('month', Date.UTC(2026, 0, 15, 23, 59))).toBe(
      '2025-12-16T23:00:00Z',
    );
  });

  it('uses the present time when none is given', () => {
    const before = Date.now();
    const start = Date.parse(rangeStart('day') as string);
    expect(start).toBeLessThanOrEqual(before - DAY);
    expect(start).toBeGreaterThan(before - DAY - HOUR - 1000);
  });
});

describe('newsApiSearchExtras', () => {
  it('sorts by publication time and sends no date by default', () => {
    for (const options of [
      undefined,
      {},
      { range: 'any' },
      { order: 'newest' },
      { range: 'any', order: 'newest' },
    ] as (SearchOptions | undefined)[]) {
      expect(newsApiSearchExtras(options, NOW)).toEqual({
        sortBy: 'publishedAt',
      });
      expect('from' in newsApiSearchExtras(options, NOW)).toBe(false);
    }
  });

  it('says "relevancy" for the relevance order', () => {
    expect(newsApiSearchExtras({ order: 'relevance' }, NOW)).toEqual({
      sortBy: 'relevancy',
    });
  });

  it('sends "from" only with a range', () => {
    expect(newsApiSearchExtras({ range: 'day' }, NOW)).toEqual({
      from: '2026-03-09T14:00:00Z',
      sortBy: 'publishedAt',
    });
    expect(newsApiSearchExtras({ range: 'month' }, NOW)).toEqual({
      from: '2026-02-08T14:00:00Z',
      sortBy: 'publishedAt',
    });
  });

  it('combines a range with the relevance order', () => {
    expect(
      newsApiSearchExtras({ range: 'week', order: 'relevance' }, NOW),
    ).toEqual({ from: '2026-03-03T14:00:00Z', sortBy: 'relevancy' });
  });
});

describe('gnewsSearchExtras', () => {
  it('sends nothing by default: GNews already sorts by publication time', () => {
    for (const options of [
      undefined,
      {},
      { range: 'any' },
      { order: 'newest' },
      { range: 'any', order: 'newest' },
    ] as (SearchOptions | undefined)[]) {
      expect(gnewsSearchExtras(options, NOW)).toEqual({});
      expect('sortby' in gnewsSearchExtras(options, NOW)).toBe(false);
    }
  });

  it('says "relevance" for the relevance order, in its own spelling', () => {
    const extras = gnewsSearchExtras({ order: 'relevance' }, NOW);
    expect(extras).toEqual({ sortby: 'relevance' });
    expect('sortBy' in extras).toBe(false);
  });

  it('sends "from" only with a range', () => {
    expect(gnewsSearchExtras({ range: 'week' }, NOW)).toEqual({
      from: '2026-03-03T14:00:00Z',
    });
  });

  it('combines a range with the relevance order', () => {
    expect(
      gnewsSearchExtras({ range: 'day', order: 'relevance' }, NOW),
    ).toEqual({ from: '2026-03-09T14:00:00Z', sortby: 'relevance' });
  });

  it('asks both services for the same start', () => {
    for (const range of ['day', 'week', 'month'] as const) {
      expect(gnewsSearchExtras({ range }, NOW).from).toBe(
        newsApiSearchExtras({ range }, NOW).from,
      );
    }
  });
});

describe('searchOptionsKey', () => {
  it('is empty for the defaults, however they are spelled', () => {
    expect(searchOptionsKey()).toBe('');
    expect(searchOptionsKey(undefined)).toBe('');
    expect(searchOptionsKey({})).toBe('');
    expect(searchOptionsKey({ range: 'any' })).toBe('');
    expect(searchOptionsKey({ order: 'newest' })).toBe('');
    expect(searchOptionsKey({ range: 'any', order: 'newest' })).toBe('');
    expect(searchOptionsKey({ range: undefined, order: undefined })).toBe('');
  });

  it('is not empty once a range or the relevance order is set', () => {
    expect(searchOptionsKey({ range: 'day' })).not.toBe('');
    expect(searchOptionsKey({ order: 'relevance' })).not.toBe('');
    expect(searchOptionsKey({ range: 'month', order: 'relevance' })).not.toBe(
      '',
    );
  });

  it('differs for every combination of range and order', () => {
    const keys: string[] = [];
    for (const range of ['any', 'day', 'week', 'month'] as SearchRange[]) {
      for (const order of ['newest', 'relevance'] as const) {
        keys.push(searchOptionsKey({ range, order }));
      }
    }
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('is the same whether a default is spelled out or left off', () => {
    expect(searchOptionsKey({ range: 'week' })).toBe(
      searchOptionsKey({ range: 'week', order: 'newest' }),
    );
    expect(searchOptionsKey({ order: 'relevance' })).toBe(
      searchOptionsKey({ range: 'any', order: 'relevance' }),
    );
  });

  it('cannot be mistaken for part of a query when appended to a cache key', () => {
    expect(searchOptionsKey({ range: 'week' }).startsWith('|')).toBe(true);
    expect(searchOptionsKey({ order: 'relevance' }).startsWith('|')).toBe(true);
  });
});

describe('SEARCH_RANGES', () => {
  it('offers any time first, then a day, a week and a month, each labelled', () => {
    expect(SEARCH_RANGES.map(r => r.value)).toEqual([
      'any',
      'day',
      'week',
      'month',
    ]);
    expect(SEARCH_RANGES.every(r => r.label.trim().length > 0)).toBe(true);
  });
});
