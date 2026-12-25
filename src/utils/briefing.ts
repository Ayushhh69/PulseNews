/**
 * The daily briefing: a short, finite digest assembled on the device from
 * articles the app has already loaded. It asks the news services for
 * nothing of its own.
 *
 * - "Top headlines": the first stories of the general feed, in the order
 *   the services returned them, one row per story (clustered).
 * - One section per followed topic: the stories from the For you feed and
 *   the headlines that match that topic, newest first.
 *
 * A story appears once, in the first section that claims it.
 */
import {
  clusterArticles,
  isSameStory,
  splitWords,
  type ClusterableArticle,
  type StoryCluster,
} from './deduplication';
import { hasPhrase } from './personalization';

export const BRIEFING_TOP_COUNT = 5;
export const BRIEFING_PER_TOPIC = 3;
export const BRIEFING_MAX_TOPICS = 6;

export interface BriefingArticle extends ClusterableArticle {
  description?: string;
  publishedAt: string;
}

export interface BriefingSection<T extends BriefingArticle> {
  key: string;
  title: string;
  stories: StoryCluster<T>[];
}

export interface Briefing<T extends BriefingArticle> {
  sections: BriefingSection<T>[];
  storyCount: number;
  /** Followed topics with no matching story among the loaded articles */
  emptyTopics: string[];
}

/**
 * Whether an article is about a topic: every word of the topic begins a
 * word of the headline or description, so "bank" finds "banks" and "AI"
 * does not find "rain". Words of three letters or fewer must match whole
 * ("AI" is not "aid"). Text in scripts written without spaces is matched
 * wherever the topic's characters appear.
 */
export function aboutTopic(
  article: { title: string; description?: string },
  topic: string,
): boolean {
  const text = `${article.title} ${article.description ?? ''}`;
  if (hasPhrase(text, topic)) {
    return true;
  }
  const textWords = splitWords(text.toLowerCase());
  const topicWords = splitWords(topic.toLowerCase());
  return (
    topicWords.length > 0 &&
    topicWords.every(word =>
      textWords.some(candidate =>
        word.length <= 3 ? candidate === word : candidate.startsWith(word),
      ),
    )
  );
}

function timeOf(article: BriefingArticle): number {
  const time = new Date(article.publishedAt).getTime();
  return Number.isNaN(time) ? 0 : time;
}

export function assembleBriefing<T extends BriefingArticle>(input: {
  /** The general feed, in the order it was loaded */
  headlines: readonly T[];
  /** Articles loaded for the followed topics */
  topicArticles: readonly T[];
  topics: readonly string[];
  topCount?: number;
  perTopic?: number;
}): Briefing<T> {
  const topCount = input.topCount ?? BRIEFING_TOP_COUNT;
  const perTopic = input.perTopic ?? BRIEFING_PER_TOPIC;
  const sections: BriefingSection<T>[] = [];
  const used = new Set<string>();

  const top = clusterArticles(input.headlines).slice(0, topCount);
  if (top.length > 0) {
    sections.push({ key: 'top', title: 'Top headlines', stories: top });
    top.forEach(story => story.articles.forEach(a => used.add(a.id)));
  }

  // Topic sections draw on everything loaded, newest first, once each
  const seen = new Set<string>();
  const pool: T[] = [];
  for (const article of [...input.topicArticles, ...input.headlines]) {
    if (!seen.has(article.id)) {
      seen.add(article.id);
      pool.push(article);
    }
  }
  pool.sort((a, b) => timeOf(b) - timeOf(a));

  const emptyTopics: string[] = [];
  const shown: T[] = top.map(story => story.primary);
  for (const topic of input.topics.slice(0, BRIEFING_MAX_TOPICS)) {
    const matching = pool.filter(
      article =>
        !used.has(article.id) &&
        aboutTopic(article, topic) &&
        // Another publisher's copy of a story already in the briefing
        !shown.some(lead => isSameStory(lead, article)),
    );
    const stories = clusterArticles(matching).slice(0, perTopic);
    if (stories.length === 0) {
      emptyTopics.push(topic);
      continue;
    }
    sections.push({ key: `topic:${topic.toLowerCase()}`, title: topic, stories });
    stories.forEach(story => {
      shown.push(story.primary);
      story.articles.forEach(a => used.add(a.id));
    });
  }

  return {
    sections,
    storyCount: sections.reduce((sum, s) => sum + s.stories.length, 0),
    emptyTopics,
  };
}

/** The local calendar day of a moment, "YYYY-MM-DD" */
export function localDay(now: Date): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/** Minutes after midnight of an "HH:MM" time; null when it is not one */
export function clockMinutes(time: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/**
 * Whether today's briefing should be offered: the set time has passed and
 * today's has not been read to its end.
 */
export function isBriefingDue(
  now: Date,
  time: string,
  seenDay: string | null,
): boolean {
  const due = clockMinutes(time);
  if (due === null) {
    return false;
  }
  if (seenDay === localDay(now)) {
    return false;
  }
  return now.getHours() * 60 + now.getMinutes() >= due;
}

/** The times offered in settings */
export const BRIEFING_TIMES = [
  '06:00',
  '07:00',
  '08:00',
  '12:00',
  '18:00',
  '21:00',
] as const;
