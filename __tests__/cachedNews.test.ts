/**
 * The feed and search requests as the slices make them: through the client
 * cache, saying when the answer was fetched and whether it is an older copy.
 */
import * as NewsAggregator from '../src/api/newsAggregator';
import { loadHeadlines, loadSearch } from '../src/api/cachedNews';
import { clearStoredCache, clearMemoryCache } from '../src/api/requestCache';
import { API_CONFIG } from '../src/constants/config';
import { NewsFetchError } from '../src/utils/feedError';
import { isOnline, reportConnectivity } from '../src/services/connectivity';
import type { Article } from '../src/types/article';

type Aggregated = Awaited<ReturnType<typeof NewsAggregator.getTopHeadlines>>;

const getTopHeadlines = jest.mocked(NewsAggregator.getTopHeadlines);
const searchArticles = jest.mocked(NewsAggregator.searchArticles);

const us = { country: 'us', language: 'en' };
const de = { country: 'de', language: 'de' };

const article = (id: string): Article => ({
  id,
  title: `Title ${id}`,
  description: '',
  content: '',
  url: `https://example.test/${id}`,
  imageUrl: null,
  source: `Source ${id}`,
  author: null,
  publishedAt: '2026-01-01T10:00:00Z',
  category: 'general',
  apiSource: 'gnews',
});

const answer = (...ids: string[]): Aggregated => ({
  articles: ids.map(article),
  totalResults: ids.length,
  sources: ['gnews'],
  skipped: [],
  hasMore: false,
});

beforeEach(async () => {
  await clearStoredCache();
  getTopHeadlines.mockReset();
  searchArticles.mockReset();
  getTopHeadlines.mockResolvedValue(answer('a', 'b'));
  searchArticles.mockResolvedValue(answer('s1'));
  reportConnectivity(true);
});

describe('loadHeadlines', () => {
  it('asks the services with the category, page, page size and edition', async () => {
    const loaded = await loadHeadlines('technology', 2, de);
    expect(getTopHeadlines).toHaveBeenCalledTimes(1);
    expect(getTopHeadlines).toHaveBeenCalledWith(
      'technology',
      2,
      API_CONFIG.PAGE_SIZE,
      de,
    );
    expect(loaded.result).toEqual(answer('a', 'b'));
    expect(loaded.staleKind).toBeNull();
  });

  it('says when the answer was fetched', async () => {
    const before = Date.now();
    const loaded = await loadHeadlines('general', 1, us);
    expect(loaded.fetchedAt).toBeGreaterThanOrEqual(before);
    expect(loaded.fetchedAt).toBeLessThanOrEqual(Date.now());
  });

  it('asks the services once for the same feed loaded twice', async () => {
    const first = await loadHeadlines('general', 1, us);
    const second = await loadHeadlines('general', 1, us);
    expect(getTopHeadlines).toHaveBeenCalledTimes(1);
    expect(second.result).toEqual(first.result);
    expect(second.fetchedAt).toBe(first.fetchedAt);
    expect(second.staleKind).toBeNull();
  });

  it('asks once for two screens loading the same feed at the same time', async () => {
    const [first, second] = await Promise.all([
      loadHeadlines('general', 1, us),
      loadHeadlines('general', 1, us),
    ]);
    expect(getTopHeadlines).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);
  });

  it('asks separately for another category, edition or page', async () => {
    await loadHeadlines('general', 1, us);
    await loadHeadlines('business', 1, us);
    expect(getTopHeadlines).toHaveBeenCalledTimes(2);
    await loadHeadlines('general', 1, de);
    expect(getTopHeadlines).toHaveBeenCalledTimes(3);
    await loadHeadlines('general', 2, us);
    expect(getTopHeadlines).toHaveBeenCalledTimes(4);

    // ...and each of them is then held
    await loadHeadlines('general', 1, us);
    await loadHeadlines('business', 1, us);
    await loadHeadlines('general', 1, de);
    await loadHeadlines('general', 2, us);
    expect(getTopHeadlines).toHaveBeenCalledTimes(4);
  });

  it('never answers one edition with the articles of another', async () => {
    getTopHeadlines.mockResolvedValueOnce(answer('us-story'));
    getTopHeadlines.mockResolvedValueOnce(answer('de-story'));
    await loadHeadlines('general', 1, us);
    const german = await loadHeadlines('general', 1, de);
    expect(german.result.articles.map(a => a.id)).toEqual(['de-story']);
  });

  it('treats a missing edition as the default one', async () => {
    await loadHeadlines('general', 1);
    await loadHeadlines('general', 1, us);
    expect(getTopHeadlines).toHaveBeenCalledTimes(1);
  });

  it('asks again when forced, and keeps the newer answer', async () => {
    getTopHeadlines.mockResolvedValueOnce(answer('old'));
    getTopHeadlines.mockResolvedValueOnce(answer('new'));
    await loadHeadlines('general', 1, us);
    const forced = await loadHeadlines('general', 1, us, true);
    expect(getTopHeadlines).toHaveBeenCalledTimes(2);
    expect(forced.result.articles.map(a => a.id)).toEqual(['new']);
    expect(forced.staleKind).toBeNull();

    const later = await loadHeadlines('general', 1, us);
    expect(getTopHeadlines).toHaveBeenCalledTimes(2);
    expect(later.result.articles.map(a => a.id)).toEqual(['new']);
  });

  it('keeps the first page across a restart, and not the later pages', async () => {
    await loadHeadlines('general', 1, us);
    await loadHeadlines('general', 2, us);
    clearMemoryCache();
    await loadHeadlines('general', 1, us);
    expect(getTopHeadlines).toHaveBeenCalledTimes(2);
    await loadHeadlines('general', 2, us);
    expect(getTopHeadlines).toHaveBeenCalledTimes(3);
  });
});

describe('loadHeadlines: when the request fails', () => {
  /** Load once, then let the copy grow older than its lifetime */
  async function loadThenExpire(): Promise<number> {
    const realNow = Date.now();
    const first = await loadHeadlines('general', 1, us);
    jest.spyOn(Date, 'now').mockReturnValue(realNow + 11 * 60 * 1000);
    return first.fetchedAt;
  }

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns the kept copy with the reason the request failed', async () => {
    getTopHeadlines.mockResolvedValueOnce(answer('kept'));
    const fetchedAt = await loadThenExpire();
    getTopHeadlines.mockRejectedValueOnce(
      new NewsFetchError('offline', 'No connection'),
    );

    const loaded = await loadHeadlines('general', 1, us);

    expect(getTopHeadlines).toHaveBeenCalledTimes(2);
    expect(loaded.result.articles.map(a => a.id)).toEqual(['kept']);
    expect(loaded.fetchedAt).toBe(fetchedAt);
    expect(loaded.staleKind).toBe('offline');
  });

  it('marks the app offline, and online again after the next answer from the network', async () => {
    await loadThenExpire();
    expect(isOnline()).toBe(true);

    getTopHeadlines.mockRejectedValueOnce(
      new NewsFetchError('offline', 'No connection'),
    );
    await loadHeadlines('general', 1, us);
    expect(isOnline()).toBe(false);

    getTopHeadlines.mockResolvedValueOnce(answer('fresh'));
    const recovered = await loadHeadlines('general', 1, us);
    expect(recovered.staleKind).toBeNull();
    expect(recovered.result.articles.map(a => a.id)).toEqual(['fresh']);
    expect(isOnline()).toBe(true);
  });

  it('does not call the app online because of an answer from the cache', async () => {
    await loadHeadlines('general', 1, us);
    reportConnectivity(false);
    await loadHeadlines('general', 1, us);
    expect(getTopHeadlines).toHaveBeenCalledTimes(1);
    expect(isOnline()).toBe(false);
  });

  it('passes on a rate limit as the reason and leaves the app online', async () => {
    await loadThenExpire();
    getTopHeadlines.mockRejectedValueOnce(
      new NewsFetchError('rateLimited', 'Too many requests'),
    );
    const loaded = await loadHeadlines('general', 1, us);
    expect(loaded.staleKind).toBe('rateLimited');
    expect(isOnline()).toBe(true);
  });

  it('calls any other failure "unavailable"', async () => {
    await loadThenExpire();
    getTopHeadlines.mockRejectedValueOnce(new Error('boom'));
    const loaded = await loadHeadlines('general', 1, us);
    expect(loaded.staleKind).toBe('unavailable');
    expect(isOnline()).toBe(true);
  });

  it('rejects when nothing was kept, and marks the app offline for an offline failure', async () => {
    const failure = new NewsFetchError('offline', 'No connection');
    getTopHeadlines.mockRejectedValueOnce(failure);
    await expect(loadHeadlines('science', 1, us)).rejects.toBe(failure);
    expect(isOnline()).toBe(false);
  });

  it('rejects a failed forced request even though a copy is kept', async () => {
    await loadHeadlines('general', 1, us);
    const failure = new NewsFetchError('rateLimited', 'Too many requests');
    getTopHeadlines.mockRejectedValueOnce(failure);
    await expect(loadHeadlines('general', 1, us, true)).rejects.toBe(failure);
    expect(isOnline()).toBe(true);

    // The copy is still there for the next ordinary load
    const later = await loadHeadlines('general', 1, us);
    expect(later.staleKind).toBeNull();
    expect(later.result).toEqual(answer('a', 'b'));
  });

  it('does not fall back to another feed’s copy', async () => {
    await loadThenExpire();
    const failure = new NewsFetchError('offline', 'No connection');
    getTopHeadlines.mockRejectedValueOnce(failure);
    await expect(loadHeadlines('sports', 1, us)).rejects.toBe(failure);
  });
});

describe('loadSearch', () => {
  it('passes no options argument for a plain search', async () => {
    await loadSearch('budget', 1, us);
    expect(searchArticles).toHaveBeenCalledTimes(1);
    expect(searchArticles.mock.calls[0]).toEqual([
      'budget',
      1,
      API_CONFIG.PAGE_SIZE,
      us,
    ]);
  });

  it('passes no options argument when the options are the defaults', async () => {
    await loadSearch('one', 1, us, {});
    await loadSearch('two', 1, us, { range: 'any' });
    await loadSearch('three', 1, us, { order: 'newest' });
    await loadSearch('four', 1, us, { range: 'any', order: 'newest' });
    await loadSearch('five', 1, us, undefined);
    expect(searchArticles).toHaveBeenCalledTimes(5);
    for (const call of searchArticles.mock.calls) {
      expect(call).toHaveLength(4);
    }
  });

  it('passes the options when a range is set', async () => {
    const options = { range: 'week' as const };
    await loadSearch('budget', 1, us, options);
    expect(searchArticles.mock.calls[0]).toEqual([
      'budget',
      1,
      API_CONFIG.PAGE_SIZE,
      us,
      options,
    ]);
  });

  it('passes the options when the order is by relevance', async () => {
    const options = { order: 'relevance' as const };
    await loadSearch('budget', 3, de, options);
    expect(searchArticles.mock.calls[0]).toEqual([
      'budget',
      3,
      API_CONFIG.PAGE_SIZE,
      de,
      options,
    ]);
  });

  it('asks once for the same search made twice', async () => {
    const first = await loadSearch('budget', 1, us);
    const second = await loadSearch('budget', 1, us);
    expect(searchArticles).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);
  });

  it('takes the query without regard to case or surrounding spaces', async () => {
    await loadSearch('Budget', 1, us);
    await loadSearch('  budget ', 1, us);
    expect(searchArticles).toHaveBeenCalledTimes(1);
  });

  it('holds the default options and no options as the same search', async () => {
    await loadSearch('budget', 1, us);
    await loadSearch('budget', 1, us, {});
    await loadSearch('budget', 1, us, { range: 'any', order: 'newest' });
    expect(searchArticles).toHaveBeenCalledTimes(1);
  });

  it('asks separately for each range and order', async () => {
    await loadSearch('budget', 1, us);
    await loadSearch('budget', 1, us, { range: 'day' });
    await loadSearch('budget', 1, us, { range: 'week' });
    await loadSearch('budget', 1, us, { range: 'month' });
    await loadSearch('budget', 1, us, { order: 'relevance' });
    await loadSearch('budget', 1, us, { range: 'week', order: 'relevance' });
    expect(searchArticles).toHaveBeenCalledTimes(6);

    await loadSearch('budget', 1, us, { range: 'week' });
    await loadSearch('budget', 1, us, { order: 'relevance' });
    await loadSearch('budget', 1, us, { range: 'week', order: 'relevance' });
    expect(searchArticles).toHaveBeenCalledTimes(6);
  });

  it('asks separately for another query, edition or page', async () => {
    await loadSearch('budget', 1, us);
    await loadSearch('election', 1, us);
    await loadSearch('budget', 1, de);
    await loadSearch('budget', 2, us);
    expect(searchArticles).toHaveBeenCalledTimes(4);
  });

  it('keeps searches and feeds apart', async () => {
    await loadHeadlines('general', 1, us);
    await loadSearch('general', 1, us);
    expect(getTopHeadlines).toHaveBeenCalledTimes(1);
    expect(searchArticles).toHaveBeenCalledTimes(1);
  });

  it('asks again when forced, with the same arguments', async () => {
    const options = { range: 'day' as const };
    await loadSearch('budget', 1, us, options);
    await loadSearch('budget', 1, us, options, true);
    expect(searchArticles).toHaveBeenCalledTimes(2);
    expect(searchArticles.mock.calls[1]).toEqual(searchArticles.mock.calls[0]);
  });

  it('holds a search for fifteen minutes, longer than a feed', async () => {
    const realNow = Date.now();
    await loadSearch('budget', 1, us);
    await loadHeadlines('general', 1, us);
    const spy = jest.spyOn(Date, 'now').mockReturnValue(realNow + 12 * 60 * 1000);
    await loadSearch('budget', 1, us);
    await loadHeadlines('general', 1, us);
    expect(searchArticles).toHaveBeenCalledTimes(1);
    expect(getTopHeadlines).toHaveBeenCalledTimes(2);
    spy.mockReturnValue(realNow + 16 * 60 * 1000);
    await loadSearch('budget', 1, us);
    expect(searchArticles).toHaveBeenCalledTimes(2);
    spy.mockRestore();
  });

  it('returns the kept results with the reason when a later search fails', async () => {
    const realNow = Date.now();
    searchArticles.mockResolvedValueOnce(answer('kept'));
    const first = await loadSearch('budget', 1, us);
    const spy = jest.spyOn(Date, 'now').mockReturnValue(realNow + 16 * 60 * 1000);
    searchArticles.mockRejectedValueOnce(
      new NewsFetchError('offline', 'No connection'),
    );
    const loaded = await loadSearch('budget', 1, us);
    spy.mockRestore();
    expect(loaded.result.articles.map(a => a.id)).toEqual(['kept']);
    expect(loaded.fetchedAt).toBe(first.fetchedAt);
    expect(loaded.staleKind).toBe('offline');
    expect(isOnline()).toBe(false);
  });
});
