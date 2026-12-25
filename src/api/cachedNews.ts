/**
 * The feed and search requests as the slices make them: through the
 * client cache (requestCache), with what the screens need to say about the
 * answer: when it was fetched, and whether it is an older copy standing in
 * for a request that failed.
 */
import * as NewsAggregator from './newsAggregator';
import { cachedRequest, CACHE_TTL } from './requestCache';
import { API_CONFIG } from '../constants/config';
import { feedCacheKey, searchCacheKey } from '../utils/cacheKeys';
import { searchOptionsKey, type SearchOptions } from '../utils/searchOptions';
import { toFeedFailure, type FeedErrorKind } from '../utils/feedError';
import { reportConnectivity } from '../services/connectivity';
import type { Edition } from '../constants/regions';

type Aggregated = Awaited<ReturnType<typeof NewsAggregator.getTopHeadlines>>;

export interface LoadedNews {
  result: Aggregated;
  /** When the answer was fetched from the services (epoch ms) */
  fetchedAt: number;
  /** An older copy: the request itself failed for this reason */
  staleKind: FeedErrorKind | null;
}

async function load(
  key: string,
  ttl: number,
  page: number,
  force: boolean,
  fetcher: () => Promise<Aggregated>,
): Promise<LoadedNews> {
  try {
    const answer = await cachedRequest(key, ttl, fetcher, {
      force,
      persist: page === 1,
    });
    if (answer.from === 'network') {
      reportConnectivity(true);
    }
    let staleKind: FeedErrorKind | null = null;
    if (answer.from === 'stale') {
      staleKind = toFeedFailure(answer.error, '').kind;
      if (staleKind === 'offline') {
        reportConnectivity(false);
      }
    }
    // The proxy itself may have answered with an older copy
    const servedStale = answer.value.staleSeconds;
    if (staleKind === null && typeof servedStale === 'number') {
      return {
        result: answer.value,
        fetchedAt: answer.at - servedStale * 1000,
        staleKind: 'unavailable',
      };
    }
    // "Updated" is when the news services answered, not when the proxy's
    // cache did
    const age = answer.value.ageSeconds;
    if (staleKind === null && typeof age === 'number') {
      return {
        result: answer.value,
        fetchedAt: answer.at - age * 1000,
        staleKind,
      };
    }
    return { result: answer.value, fetchedAt: answer.at, staleKind };
  } catch (error) {
    if (toFeedFailure(error, '').kind === 'offline') {
      reportConnectivity(false);
    }
    throw error;
  }
}

export function loadHeadlines(
  category: string,
  page: number,
  edition?: Edition,
  force: boolean = false,
): Promise<LoadedNews> {
  return load(
    `${feedCacheKey(category, edition)}|p${page}`,
    CACHE_TTL.feed,
    page,
    force,
    () =>
      NewsAggregator.getTopHeadlines(
        category,
        page,
        API_CONFIG.PAGE_SIZE,
        edition,
      ),
  );
}

export function loadSearch(
  query: string,
  page: number,
  edition?: Edition,
  options?: SearchOptions,
  force: boolean = false,
): Promise<LoadedNews> {
  return load(
    `${searchCacheKey(query, edition)}${searchOptionsKey(options)}|p${page}`,
    CACHE_TTL.search,
    page,
    force,
    () =>
      // The options argument is left off when there are none, so the call
      // is the same as it was before options existed
      options && searchOptionsKey(options)
        ? NewsAggregator.searchArticles(
            query,
            page,
            API_CONFIG.PAGE_SIZE,
            edition,
            options,
          )
        : NewsAggregator.searchArticles(
            query,
            page,
            API_CONFIG.PAGE_SIZE,
            edition,
          ),
  );
}
