import * as NewsApiService from '../src/api/newsApiService';
import * as GNewsService from '../src/api/gnewsService';
import { getTopHeadlines, searchArticles } from '../src/api/newsAggregator';
import { NewsFetchError } from '../src/utils/feedError';
import type { Article } from '../src/types/article';
import { DEFAULT_EDITION } from '../src/constants/regions';

// jest.setup.js replaces the aggregator for every other suite; this one
// tests the real module against mocked services.
jest.unmock('../src/api/newsAggregator');
jest.mock('../src/api/newsApiService');
jest.mock('../src/api/gnewsService');

const newsApi = NewsApiService as jest.Mocked<typeof NewsApiService>;
const gnews = GNewsService as jest.Mocked<typeof GNewsService>;

function article(
  id: string,
  title: string,
  publishedAt: string,
  apiSource: Article['apiSource'],
): Article {
  return {
    id,
    title,
    description: '',
    content: '',
    url: `https://example.com/${id}`,
    imageUrl: null,
    source: 'Example',
    author: null,
    publishedAt,
    category: 'general',
    apiSource,
  };
}

const page = (articles: Article[], totalResults = articles.length) => ({
  articles,
  totalResults,
  received: articles.length,
});

const older = article(
  'n1',
  'Markets rally after rate decision',
  '2025-05-14T08:00:00Z',
  'newsapi',
);
const newest = article(
  'g1',
  'New telescope images released today',
  '2025-05-14T12:00:00Z',
  'gnews',
);
const middle = article(
  'n2',
  'City council approves transit plan',
  '2025-05-14T10:00:00Z',
  'newsapi',
);

describe('newsAggregator', () => {
  let warn: jest.SpyInstance;

  beforeEach(() => {
    jest.resetAllMocks();
    warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warn.mockRestore();
  });

  describe('getTopHeadlines', () => {
    it('merges both services, newest first', async () => {
      newsApi.getTopHeadlines.mockResolvedValue(page([older, middle], 40));
      gnews.getTopHeadlines.mockResolvedValue(page([newest], 7));

      const result = await getTopHeadlines('technology', 2, 5);

      expect(newsApi.getTopHeadlines).toHaveBeenCalledWith(
        'technology',
        2,
        5,
        DEFAULT_EDITION,
      );
      expect(gnews.getTopHeadlines).toHaveBeenCalledWith(
        'technology',
        2,
        5,
        DEFAULT_EDITION,
      );
      expect(result.articles.map(a => a.id)).toEqual(['g1', 'n2', 'n1']);
      expect(result.totalResults).toBe(47);
      expect(result.sources).toEqual(['newsapi', 'gnews']);
    });

    it('removes the same story reported by both services', async () => {
      const sameUrl = { ...older, id: 'g2', apiSource: 'gnews' as const };
      const sameTitle = article(
        'g3',
        'City Council approves transit plan!',
        '2025-05-14T11:00:00Z',
        'gnews',
      );
      newsApi.getTopHeadlines.mockResolvedValue(page([older, middle]));
      gnews.getTopHeadlines.mockResolvedValue(
        page([newest, sameUrl, sameTitle]),
      );

      const result = await getTopHeadlines();

      // The NewsAPI copies came first, so they are the ones kept
      expect(result.articles.map(a => a.id)).toEqual(['g1', 'n2', 'n1']);
    });

    it('returns GNews alone when NewsAPI fails', async () => {
      newsApi.getTopHeadlines.mockRejectedValue({ code: '429' });
      gnews.getTopHeadlines.mockResolvedValue(page([newest], 3));

      const result = await getTopHeadlines();

      expect(result.articles).toEqual([newest]);
      expect(result.totalResults).toBe(3);
      expect(result.sources).toEqual(['gnews']);
    });

    it('returns NewsAPI alone when GNews fails', async () => {
      newsApi.getTopHeadlines.mockResolvedValue(page([older]));
      gnews.getTopHeadlines.mockRejectedValue({ code: 'NETWORK_ERROR' });

      const result = await getTopHeadlines();

      expect(result.articles).toEqual([older]);
      expect(result.sources).toEqual(['newsapi']);
    });

    it('throws an offline NewsFetchError when neither service is reachable', async () => {
      newsApi.getTopHeadlines.mockRejectedValue({ code: 'NETWORK_ERROR' });
      gnews.getTopHeadlines.mockRejectedValue({ code: 'NETWORK_ERROR' });

      const error = await getTopHeadlines().catch(e => e);

      expect(error).toBeInstanceOf(NewsFetchError);
      expect(error.kind).toBe('offline');
    });

    it('throws a rate-limited NewsFetchError when a service answers 429', async () => {
      newsApi.getTopHeadlines.mockRejectedValue({ code: '429' });
      gnews.getTopHeadlines.mockRejectedValue({ code: '500' });

      await expect(getTopHeadlines()).rejects.toMatchObject({
        name: 'NewsFetchError',
        kind: 'rateLimited',
      });
    });
  });

  describe('edition (country and language)', () => {
    const german = { country: 'de', language: 'de' };

    it('passes the edition to both services', async () => {
      newsApi.getTopHeadlines.mockResolvedValue(page([older]));
      gnews.getTopHeadlines.mockResolvedValue(page([newest]));

      await getTopHeadlines('general', 1, 10, german);

      expect(newsApi.getTopHeadlines).toHaveBeenCalledWith(
        'general',
        1,
        10,
        german,
      );
      expect(gnews.getTopHeadlines).toHaveBeenCalledWith(
        'general',
        1,
        10,
        german,
      );
    });

    it('reports a service that was not asked as skipped, not as a source or a failure', async () => {
      newsApi.getTopHeadlines.mockResolvedValue({
        articles: [],
        totalResults: 0,
        received: 0,
        skipped: true,
      });
      gnews.getTopHeadlines.mockResolvedValue(page([newest], 30));

      const result = await getTopHeadlines('general', 1, 1, german);

      expect(result.sources).toEqual(['gnews']);
      expect(result.skipped).toEqual(['newsapi']);
      expect(result.articles).toEqual([newest]);
      expect(result.hasMore).toBe(true);
    });

    it('fails when the only service asked fails', async () => {
      newsApi.searchArticles.mockResolvedValue({
        articles: [],
        totalResults: 0,
        received: 0,
        skipped: true,
      });
      gnews.searchArticles.mockRejectedValue({ code: '429' });

      await expect(
        searchArticles('x', 1, 10, { country: 'jp', language: 'ja' }),
      ).rejects.toMatchObject({ kind: 'rateLimited' });
    });
  });

  describe('searchArticles', () => {
    it('merges, deduplicates and sorts newest first', async () => {
      const duplicate = { ...newest, id: 'n9', apiSource: 'newsapi' as const };
      newsApi.searchArticles.mockResolvedValue(page([older, duplicate], 20));
      gnews.searchArticles.mockResolvedValue(page([middle, newest], 5));

      const result = await searchArticles('transit', 1, 10);

      expect(newsApi.searchArticles).toHaveBeenCalledWith(
        'transit',
        1,
        10,
        DEFAULT_EDITION,
      );
      expect(gnews.searchArticles).toHaveBeenCalledWith(
        'transit',
        1,
        10,
        DEFAULT_EDITION,
      );
      expect(result.articles.map(a => a.id)).toEqual(['n9', 'n2', 'n1']);
      expect(result.totalResults).toBe(25);
      expect(result.sources).toEqual(['newsapi', 'gnews']);
    });

    it('returns the service that answered when the other fails', async () => {
      newsApi.searchArticles.mockRejectedValue({ code: '401' });
      gnews.searchArticles.mockResolvedValue(page([middle]));

      const result = await searchArticles('transit');

      expect(result.articles).toEqual([middle]);
      expect(result.sources).toEqual(['gnews']);
    });

    it('throws an unavailable NewsFetchError when both services refuse', async () => {
      newsApi.searchArticles.mockRejectedValue({ code: '401' });
      gnews.searchArticles.mockRejectedValue({ code: '403' });

      await expect(searchArticles('transit')).rejects.toMatchObject({
        name: 'NewsFetchError',
        kind: 'unavailable',
      });
    });
  });
});
