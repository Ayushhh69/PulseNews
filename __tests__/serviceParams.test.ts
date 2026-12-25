/**
 * What each news service is actually sent for a given edition: the two use
 * different parameter names and support different values.
 */
import { newsApiClient, gnewsClient } from '../src/api/apiClient';
import * as NewsApiService from '../src/api/newsApiService';
import * as GNewsService from '../src/api/gnewsService';

jest.mock('../src/api/apiClient', () => ({
  newsApiClient: { get: jest.fn() },
  gnewsClient: { get: jest.fn() },
  withRetry: (fn: () => unknown) => fn(),
}));

const newsApiGet = newsApiClient.get as jest.Mock;
const gnewsGet = gnewsClient.get as jest.Mock;

const paramsOf = (mock: jest.Mock) => mock.mock.calls[0][1].params;

beforeEach(() => {
  newsApiGet.mockReset().mockResolvedValue({
    data: { status: 'ok', totalResults: 0, articles: [] },
  });
  gnewsGet.mockReset().mockResolvedValue({
    data: { totalArticles: 0, articles: [] },
  });
});

describe('NewsAPI', () => {
  it('sends country for US-English headlines and no language', async () => {
    await NewsApiService.getTopHeadlines('science', 2, 10, {
      country: 'us',
      language: 'en',
    });
    expect(newsApiGet.mock.calls[0][0]).toBe('/top-headlines');
    expect(paramsOf(newsApiGet)).toEqual({
      category: 'science',
      country: 'us',
      page: 2,
      pageSize: 10,
    });
  });

  it('is not asked for headlines of an edition it cannot serve', async () => {
    const result = await NewsApiService.getTopHeadlines('general', 1, 10, {
      country: 'fr',
      language: 'fr',
    });
    expect(newsApiGet).not.toHaveBeenCalled();
    expect(result).toEqual({
      articles: [],
      totalResults: 0,
      received: 0,
      skipped: true,
    });
  });

  it('sends language, and no country, to search', async () => {
    await NewsApiService.searchArticles('wahl', 1, 10, {
      country: 'de',
      language: 'de',
    });
    expect(newsApiGet.mock.calls[0][0]).toBe('/everything');
    const params = paramsOf(newsApiGet);
    expect(params.language).toBe('de');
    expect(params.q).toBe('wahl');
    expect(params).not.toHaveProperty('country');
  });

  it('is not asked to search a language it does not document', async () => {
    const result = await NewsApiService.searchArticles('x', 1, 10, {
      country: 'jp',
      language: 'ja',
    });
    expect(newsApiGet).not.toHaveBeenCalled();
    expect(result.skipped).toBe(true);
  });
});

describe('GNews', () => {
  it('sends category, lang and country for headlines', async () => {
    await GNewsService.getTopHeadlines('sports', 3, 10, {
      country: 'br',
      language: 'pt',
    });
    expect(gnewsGet.mock.calls[0][0]).toBe('/top-headlines');
    expect(paramsOf(gnewsGet)).toEqual({
      category: 'sports',
      lang: 'pt',
      country: 'br',
      max: 10,
      page: 3,
    });
  });

  it('sends lang and country to search', async () => {
    await GNewsService.searchArticles('eleição', 1, 10, {
      country: 'br',
      language: 'pt',
    });
    expect(paramsOf(gnewsGet)).toEqual({
      q: 'eleição',
      lang: 'pt',
      country: 'br',
      max: 10,
      page: 1,
    });
  });

  it('defaults to US English', async () => {
    await GNewsService.getTopHeadlines();
    expect(paramsOf(gnewsGet)).toMatchObject({ lang: 'en', country: 'us' });
  });
});
