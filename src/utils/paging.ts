/**
 * Paging rules for the aggregated feed.
 *
 * Both services page: NewsAPI with `page` and `pageSize`, GNews with `page`
 * and `max` (confirmed against the live API: page 2 of top-headlines returns
 * ten different articles). These helpers decide whether another page is
 * worth asking for and merge a new page into the list without repeats.
 */
import type { Article } from '../types/article';
import { deduplicateArticles } from './deduplication';

/** What one service returned for one page */
export interface ServicePage {
  /** Articles in this page as the service sent them, before any filtering */
  received: number;
  /** The service's own count of matching articles */
  totalResults: number;
}

/**
 * NewsAPI's Developer plan stops at the first 100 results of any query and
 * answers 426 beyond them, so paging never asks past that point.
 */
export const NEWSAPI_RESULT_CAP = 100;

/**
 * Whether a service can have a further page: this one came back full, and
 * the service counts more articles than the pages so far have covered.
 */
export function serviceHasMore(
  result: ServicePage | null,
  page: number,
  pageSize: number,
  cap: number = Number.POSITIVE_INFINITY,
): boolean {
  if (!result || result.received < pageSize) {
    return false;
  }
  return page * pageSize < Math.min(result.totalResults, cap);
}

/**
 * Add a later page to the articles already shown. Existing articles keep
 * their place; an incoming article is dropped when its URL (id) or a
 * near-identical title is already in the list, which is how the two
 * services' copies of one story are recognised across pages.
 */
export function mergePage(
  existing: Article[],
  incoming: Article[],
): { articles: Article[]; added: number } {
  const merged = deduplicateArticles([...existing, ...incoming]) as Article[];
  const seenIds = new Set<string>();
  const articles = merged.filter(article => {
    if (seenIds.has(article.id)) {
      return false;
    }
    seenIds.add(article.id);
    return true;
  });
  return { articles, added: articles.length - existing.length };
}
