/**
 * GNews.io service layer.
 * Endpoints: /api/v4/top-headlines, /api/v4/search
 */
import { gnewsClient, withRetry } from './apiClient';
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
import type { GNewsResponse } from '../types/api';
import { generateArticleId } from '../utils/deduplication';
import {
  gnewsSearchExtras,
  type SearchOptions,
} from '../utils/searchOptions';
import {
  DEFAULT_EDITION,
  gnewsParams,
  type Edition,
} from '../constants/regions';

/**
 * Map category to GNews-compatible topic.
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
 * Transform a GNews article into our normalized Article format.
 */
function transformArticle(
  raw: GNewsResponse['articles'][0],
  category: string,
): Article {
  return {
    id: generateArticleId(raw.url),
    title: raw.title || 'Untitled',
    description: raw.description || '',
    content: raw.content || raw.description || '',
    url: raw.url,
    imageUrl: raw.image || null,
    source: raw.source?.name || 'Unknown',
    author: null, // GNews doesn't provide author
    publishedAt: raw.publishedAt,
    category,
    apiSource: 'gnews',
  };
}

/**
 * Fetch top headlines by category.
 * GNews uses `max` where NewsAPI uses `pageSize`, and pages with `page`.
 */
export async function getTopHeadlines(
  category: string = 'general',
  page: number = 1,
  max: number = API_CONFIG.PAGE_SIZE,
  edition: Edition = DEFAULT_EDITION,
): Promise<{
  articles: Article[];
  totalResults: number;
  received: number;
  staleSeconds?: number;
  ageSeconds?: number;
}> {
  return withRetry(async () => {
    const response = await gnewsClient.get<GNewsResponse>('/top-headlines', {
      params: {
        // GNews documents this parameter as `category`
        category: mapCategory(category),
        ...gnewsParams(edition),
        max,
        page,
      },
    });

    const articles = (response.data.articles || []).map(a =>
      transformArticle(a, category),
    );

    return {
      articles,
      totalResults: response.data.totalArticles || 0,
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
  max: number = API_CONFIG.PAGE_SIZE,
  edition: Edition = DEFAULT_EDITION,
  options?: SearchOptions,
): Promise<{
  articles: Article[];
  totalResults: number;
  received: number;
  staleSeconds?: number;
  ageSeconds?: number;
}> {
  return withRetry(async () => {
    const response = await gnewsClient.get<GNewsResponse>('/search', {
      params: {
        q: query,
        ...gnewsParams(edition),
        ...gnewsSearchExtras(options),
        max,
        page,
      },
    });

    const articles = (response.data.articles || []).map(a =>
      transformArticle(a, 'search'),
    );

    return {
      articles,
      totalResults: response.data.totalArticles || 0,
      received: (response.data.articles || []).length,
      ...staleField(response.headers),
    };
  });
}
