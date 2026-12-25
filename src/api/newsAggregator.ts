/**
 * News Aggregator - Combines results from NewsAPI and GNews.
 *
 * Strategy:
 * - Fetches from both APIs in parallel
 * - If one fails, returns results from the other
 * - Deduplicates articles by URL and title similarity
 * - Prioritizes articles with images
 */
import * as NewsApiService from './newsApiService';
import * as GNewsService from './gnewsService';
import type { Article } from '../types/article';
import { deduplicateArticles } from '../utils/deduplication';
import { NewsFetchError, classifyFailures } from '../utils/feedError';
import {
  NEWSAPI_RESULT_CAP,
  serviceHasMore,
  type ServicePage,
} from '../utils/paging';
import { DEFAULT_EDITION, type Edition } from '../constants/regions';
import type { SearchOptions } from '../utils/searchOptions';

/** The rejection reasons of the services that failed */
function failureReasons(results: PromiseSettledResult<unknown>[]): unknown[] {
  return results
    .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
    .map(r => r.reason);
}

interface AggregatedResult {
  articles: Article[];
  totalResults: number;
  /** Which APIs successfully responded */
  sources: ('newsapi' | 'gnews')[];
  /** Services not asked because they cannot serve the chosen edition */
  skipped: ('newsapi' | 'gnews')[];
  /** Whether either service can have a further page */
  hasMore: boolean;
  /**
   * Set when the proxy answered with an older copy because a news service
   * failed: the age, in seconds, of the oldest copy used
   */
  staleSeconds?: number;
  /** Age, in seconds, of the oldest answer that came from the proxy's cache */
  ageSeconds?: number;
}

/** The ages of the oldest stale and oldest cached answers, where there are any */
function staleField(results: Settled[]): {
  staleSeconds?: number;
  ageSeconds?: number;
} {
  const pick = (key: 'staleSeconds' | 'ageSeconds'): number[] =>
    results
      .map(r => (r.status === 'fulfilled' ? r.value[key] : undefined))
      .filter((age): age is number => typeof age === 'number');
  const stale = pick('staleSeconds');
  const aged = pick('ageSeconds');
  return {
    ...(stale.length > 0 ? { staleSeconds: Math.max(...stale) } : {}),
    ...(aged.length > 0 ? { ageSeconds: Math.max(...aged) } : {}),
  };
}

type Settled = PromiseSettledResult<
  ServicePage & {
    skipped?: boolean;
    staleSeconds?: number;
    ageSeconds?: number;
  }
>;

/** A service that was deliberately not asked for this edition */
function wasSkipped(result: Settled): boolean {
  return result.status === 'fulfilled' && result.value.skipped === true;
}

/** Either service came back full and counts more than the pages so far */
function anyServiceHasMore(
  newsApiResult: Settled,
  gnewsResult: Settled,
  page: number,
  pageSize: number,
): boolean {
  return (
    serviceHasMore(
      newsApiResult.status === 'fulfilled' ? newsApiResult.value : null,
      page,
      pageSize,
      NEWSAPI_RESULT_CAP,
    ) ||
    serviceHasMore(
      gnewsResult.status === 'fulfilled' ? gnewsResult.value : null,
      page,
      pageSize,
    )
  );
}

/**
 * Fetch top headlines from both APIs, merge and deduplicate.
 */
export async function getTopHeadlines(
  category: string = 'general',
  page: number = 1,
  pageSize: number = 10,
  edition: Edition = DEFAULT_EDITION,
): Promise<AggregatedResult> {
  const sources: AggregatedResult['sources'] = [];
  const skipped: AggregatedResult['skipped'] = [];
  const allArticles: Article[] = [];
  let totalResults = 0;

  // Fetch from both APIs in parallel
  const [newsApiResult, gnewsResult] = await Promise.allSettled([
    NewsApiService.getTopHeadlines(category, page, pageSize, edition),
    GNewsService.getTopHeadlines(category, page, pageSize, edition),
  ]);

  // Process NewsAPI results
  if (wasSkipped(newsApiResult)) {
    skipped.push('newsapi');
  } else if (newsApiResult.status === 'fulfilled') {
    allArticles.push(...newsApiResult.value.articles);
    totalResults += newsApiResult.value.totalResults;
    sources.push('newsapi');
  } else if (__DEV__) {
    console.warn('[Aggregator] NewsAPI failed:', newsApiResult.reason);
  }

  // Process GNews results
  if (gnewsResult.status === 'fulfilled') {
    allArticles.push(...gnewsResult.value.articles);
    totalResults += gnewsResult.value.totalResults;
    sources.push('gnews');
  } else if (__DEV__) {
    console.warn('[Aggregator] GNews failed:', gnewsResult.reason);
  }

  // If both failed, throw an error
  if (sources.length === 0) {
    throw new NewsFetchError(
      classifyFailures(failureReasons([newsApiResult, gnewsResult])),
      'Unable to fetch news. Please check your internet connection and API keys.',
    );
  }

  // Deduplicate and sort by date (newest first)
  const deduplicated = deduplicateArticles(allArticles) as Article[];
  deduplicated.sort(
    (a, b) =>
      new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime(),
  );

  return {
    articles: deduplicated,
    totalResults,
    sources,
    skipped,
    hasMore: anyServiceHasMore(newsApiResult, gnewsResult, page, pageSize),
    ...staleField([newsApiResult, gnewsResult]),
  };
}

/**
 * Search articles across both APIs.
 */
export async function searchArticles(
  query: string,
  page: number = 1,
  pageSize: number = 10,
  edition: Edition = DEFAULT_EDITION,
  options?: SearchOptions,
): Promise<AggregatedResult> {
  const sources: AggregatedResult['sources'] = [];
  const skipped: AggregatedResult['skipped'] = [];
  const allArticles: Article[] = [];
  let totalResults = 0;

  const [newsApiResult, gnewsResult] = await Promise.allSettled(
    options
      ? [
          NewsApiService.searchArticles(query, page, pageSize, edition, options),
          GNewsService.searchArticles(query, page, pageSize, edition, options),
        ]
      : [
          NewsApiService.searchArticles(query, page, pageSize, edition),
          GNewsService.searchArticles(query, page, pageSize, edition),
        ],
  );

  if (wasSkipped(newsApiResult)) {
    skipped.push('newsapi');
  } else if (newsApiResult.status === 'fulfilled') {
    allArticles.push(...newsApiResult.value.articles);
    totalResults += newsApiResult.value.totalResults;
    sources.push('newsapi');
  } else if (__DEV__) {
    console.warn('[Aggregator] NewsAPI search failed:', newsApiResult.reason);
  }

  if (gnewsResult.status === 'fulfilled') {
    allArticles.push(...gnewsResult.value.articles);
    totalResults += gnewsResult.value.totalResults;
    sources.push('gnews');
  } else if (__DEV__) {
    console.warn('[Aggregator] GNews search failed:', gnewsResult.reason);
  }

  if (sources.length === 0) {
    throw new NewsFetchError(
      classifyFailures(failureReasons([newsApiResult, gnewsResult])),
      'Search failed. Please check your connection and try again.',
    );
  }

  const deduplicated = deduplicateArticles(allArticles) as Article[];
  if (options?.order === 'relevance') {
    // Each service's own order is its ranking: keep it, taking the two
    // lists in turn, instead of re-sorting by date.
    const newsApiOrder =
      newsApiResult.status === 'fulfilled' ? newsApiResult.value.articles : [];
    const gnewsOrder =
      gnewsResult.status === 'fulfilled' ? gnewsResult.value.articles : [];
    const position = (article: Article): number => {
      const a = newsApiOrder.findIndex(x => x.id === article.id);
      if (a >= 0) {
        return a * 2;
      }
      const b = gnewsOrder.findIndex(x => x.id === article.id);
      return b >= 0 ? b * 2 + 1 : Number.MAX_SAFE_INTEGER;
    };
    deduplicated.sort((a, b) => position(a) - position(b));
  } else {
    deduplicated.sort(
      (a, b) =>
        new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime(),
    );
  }

  return {
    articles: deduplicated,
    totalResults,
    sources,
    skipped,
    hasMore: anyServiceHasMore(newsApiResult, gnewsResult, page, pageSize),
    ...staleField([newsApiResult, gnewsResult]),
  };
}
