/**
 * Keys under which fetched articles are kept. Every key carries the edition
 * (country and language), so a list loaded for one region is never shown,
 * merged or cached as another's.
 */
import { editionKey, type Edition } from '../constants/regions';

/** Home feed: one category in one edition */
export function feedCacheKey(
  category: string,
  edition?: Partial<Edition> | null,
): string {
  return `feed|${editionKey(edition)}|${category}`;
}

/** Search results: one query in one edition */
export function searchCacheKey(
  query: string,
  edition?: Partial<Edition> | null,
): string {
  return `search|${editionKey(edition)}|${query.trim().toLowerCase()}`;
}

/** For you: one set of followed topics in one edition */
export function forYouCacheKey(
  topics: readonly string[],
  edition?: Partial<Edition> | null,
): string {
  const list = [...topics].map(t => t.trim().toLowerCase()).sort();
  return `foryou|${editionKey(edition)}|${list.join(',')}`;
}

/** Widget headlines: the edition they were loaded for */
export function widgetCacheKey(edition?: Partial<Edition> | null): string {
  return `widget|${editionKey(edition)}`;
}
