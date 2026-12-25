/**
 * Decides which freshly fetched articles deserve a notification: those
 * published after the last one the reader was told about, that match a
 * topic they follow, from a publisher they have not muted.
 */
import { filterMuted, matchingTopics } from '../../utils/personalization';
import type { Article } from '../../types/article';

export interface TopicHit {
  article: Article;
  /** The followed topic it matched (the first, if several) */
  topic: string;
}

/** At most this many notifications from one check, newest first */
export const MAX_NOTIFICATIONS_PER_CHECK = 3;

const timeOf = (article: Article): number => {
  const time = new Date(article.publishedAt).getTime();
  return Number.isNaN(time) ? 0 : time;
};

export function pickArticlesToNotify(
  articles: Article[],
  options: {
    topics: readonly string[];
    mutedSources: readonly string[];
    /** Publication time (epoch ms) of the newest article already announced */
    since: number;
    max?: number;
  },
): TopicHit[] {
  const { topics, mutedSources, since, max = MAX_NOTIFICATIONS_PER_CHECK } =
    options;
  if (topics.length === 0) {
    return [];
  }
  const seen = new Set<string>();
  const hits: TopicHit[] = [];
  const newestFirst = filterMuted(articles, mutedSources)
    .filter(article => timeOf(article) > since)
    .sort((a, b) => timeOf(b) - timeOf(a));
  for (const article of newestFirst) {
    if (seen.has(article.id)) {
      continue;
    }
    seen.add(article.id);
    const matched = matchingTopics(article, topics);
    if (matched.length > 0) {
      hits.push({ article, topic: matched[0] });
    }
    if (hits.length >= max) {
      break;
    }
  }
  return hits;
}

/** Publication time of the newest of some articles, or `fallback` */
export function newestPublished(articles: Article[], fallback: number): number {
  return articles.reduce((latest, a) => Math.max(latest, timeOf(a)), fallback);
}
