/**
 * Decides which article, if any, the "Latest" banner should announce.
 *
 * The banner is only true when it points at something the reader has not
 * been shown: the newest article in the feed, and only if it was published
 * after everything they had already seen (the baseline) and they have not
 * dismissed it before.
 */
import type { Article } from '../types/article';

function timeOf(article: Article): number {
  const time = new Date(article.publishedAt).getTime();
  return Number.isNaN(time) ? 0 : time;
}

/** The most recently published article, or null for an empty feed */
export function newestArticle(articles: Article[]): Article | null {
  let newest: Article | null = null;
  for (const article of articles) {
    if (!newest || timeOf(article) > timeOf(newest)) {
      newest = article;
    }
  }
  return newest;
}

/** Publication time of the newest article (epoch ms), or null */
export function newestTime(articles: Article[]): number | null {
  const newest = newestArticle(articles);
  return newest ? timeOf(newest) : null;
}

/**
 * The article to announce, or null.
 * @param articles     the feed as it now stands
 * @param seenUntil    publication time of the newest article the reader has
 *                     already been shown; null means nothing yet, so the
 *                     first load announces nothing
 * @param dismissedIds articles already announced and dismissed or opened
 */
export function pickLatestToAnnounce(
  articles: Article[],
  seenUntil: number | null,
  dismissedIds: ReadonlySet<string>,
): Article | null {
  if (seenUntil === null) {
    return null;
  }
  const newest = newestArticle(articles);
  if (!newest || timeOf(newest) <= seenUntil || dismissedIds.has(newest.id)) {
    return null;
  }
  return newest;
}
