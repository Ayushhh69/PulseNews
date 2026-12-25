/**
 * NewsAPI.org service layer.
 * Endpoints: /v2/top-headlines, /v2/everything
 */
import { newsApiClient, withRetry } from './apiClient';
import { API_CONFIG } from '../constants/config';
import { cacheAgeOf, staleAgeOf } from './cacheHeaders';

/** Present only when the proxy served an older copy */
const staleField = (
  headers: unknown,
): { staleSeconds?: number; ageSeconds?: number } => {
  const stale = staleAgeOf(headers);
  const age = cacheAgeOf(headers);
  return {
    ...(stale === null ? {} : { staleSeconds: stale }),
    ...(age > 0 ? { ageSeconds: age } : {}),
  };
};
import type { Article } from '../types/article';
import type { NewsApiResponse } from '../types/api';
import { generateArticleId } from '../utils/deduplication';
import {
  newsApiSearchExtras,
  type SearchOptions,
} from '../utils/searchOptions';
import {
  DEFAULT_EDITION,
  newsApiHeadlineParams,
  newsApiSearchParams,
  type Edition,
} from '../constants/regions';

/** One page from a service. `skipped` marks a request that was not sent. */
export interface ServiceResult {
  articles: Article[];
  totalResults: number;
  received: number;
  /** Age of the answer when the proxy served an older copy of it */
  staleSeconds?: number;
  /** Age of the answer when it came from the proxy's cache at all */
  ageSeconds?: number;
  /** NewsAPI cannot serve this edition, so it was not asked */
  skipped?: boolean;
}

const SKIPPED: ServiceResult = {
  articles: [],
  totalResults: 0,
  received: 0,
  skipped: true,
};

/**
 * Map category names to NewsAPI-compatible values.
 */
function mapCategory(category: string): string {
  const categoryMap: Record<string, string> = {
    general: 'general',
    business: 'business',
    technology: 'technology',
    science: 'science',
    health: 'health',
    sports: 'sports',
    entertainment: 'entertainment',
  };
  return categoryMap[category] || 'general';
}

/**
 * Transform a NewsAPI article into our normalized Article format.
 */
function transformArticle(
  raw: NewsApiResponse['articles'][0],
  category: string,
): Article {
  return {
    id: generateArticleId(raw.url),
    title: raw.title || 'Untitled',
    description: raw.description || '',
    content: raw.content || raw.description || '',
    url: raw.url,
    imageUrl: raw.urlToImage || null,
    source: raw.source?.name || 'Unknown',
    author: raw.author || null,
    publishedAt: raw.publishedAt,
    category,
    apiSource: 'newsapi',
  };
}

/**
 * Fetch top headlines by category.
 */
export async function getTopHeadlines(
  category: string = 'general',
  page: number = 1,
  pageSize: number = API_CONFIG.PAGE_SIZE,
  edition: Edition = DEFAULT_EDITION,
): Promise<ServiceResult> {
  const region = newsApiHeadlineParams(edition);
  if (!region) {
    return SKIPPED;
  }
  return withRetry(async () => {
    const response = await newsApiClient.get<NewsApiResponse>(
      '/top-headlines',
      {
        params: {
          category: mapCategory(category),
          country: region.country,
          page,
          pageSize,
        },
      },
    );

    const articles = (response.data.articles || [])
      .filter(a => a.title && a.title !== '[Removed]')
      .map(a => transformArticle(a, category));

    return {
      articles,
      totalResults: response.data.totalResults || 0,
      received: (response.data.articles || []).length,
      ...staleField(response.headers),
    };
  });
}

/**
 * Search articles by query.
 */
export async function searchArticles(
  query: string,
  page: number = 1,
  pageSize: number = API_CONFIG.PAGE_SIZE,
  edition: Edition = DEFAULT_EDITION,
  options?: SearchOptions,
): Promise<ServiceResult> {
  const region = newsApiSearchParams(edition);
  if (!region) {
    return SKIPPED;
  }
  return withRetry(async () => {
    const response = await newsApiClient.get<NewsApiResponse>('/everything', {
      params: {
        q: query,
        ...newsApiSearchExtras(options),
        language: region.language,
        page,
        pageSize,
      },
    });

    const articles = (response.data.articles || [])
      .filter(a => a.title && a.title !== '[Removed]')
      .map(a => transformArticle(a, 'search'));

    return {
      articles,
      totalResults: response.data.totalResults || 0,
      received: (response.data.articles || []).length,
      ...staleField(response.headers),
    };
  });
}
