/**
 * Sorting and source filtering for search results that are already loaded.
 * Pure functions: the search slice keeps the results as the services
 * returned them and the screen derives what it shows.
 */
import type { Article } from '../types/article';

export type SearchSortOrder = 'newest' | 'oldest';

function timeOf(article: Article): number {
  const time = new Date(article.publishedAt).getTime();
  return Number.isNaN(time) ? 0 : time;
}

/** Publisher names in the results, most frequent first, then by name */
export function listSources(results: Article[]): string[] {
  const counts = new Map<string, number>();
  for (const article of results) {
    counts.set(article.source, (counts.get(article.source) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([source]) => source);
}

/** Apply the source filter (null shows every source) and the sort order */
export function refineResults(
  results: Article[],
  order: SearchSortOrder,
  source: string | null,
): Article[] {
  const filtered = source
    ? results.filter(article => article.source === source)
    : results;

  return [...filtered].sort((a, b) =>
    order === 'newest' ? timeOf(b) - timeOf(a) : timeOf(a) - timeOf(b),
  );
}

/**
 * The articles whose headline, publisher, description or note holds every
 * word typed (any case). An empty filter returns the list itself.
 */
export function filterByText<
  T extends { id: string; title: string; source: string; description?: string },
>(
  articles: T[],
  text: string,
  notes: Readonly<Record<string, string>> = {},
): T[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return articles;
  }
  return articles.filter(article => {
    const haystack = `${article.title} ${article.source} ${
      article.description ?? ''
    } ${notes[article.id] ?? ''}`.toLowerCase();
    return words.every(word => haystack.includes(word));
  });
}
