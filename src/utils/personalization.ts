/**
 * Personalisation rules: the topics a reader follows and the publishers
 * they have muted. Pure functions; the preferences slice stores the lists
 * and the screens apply them.
 */
import {
  publisherKey,
  splitWords,
  stripPublisherSuffix,
} from './deduplication';
import { CATEGORIES } from '../constants/categories';

export const MAX_TOPICS = 20;
export const MAX_TOPIC_LENGTH = 60;
export const MIN_TOPIC_LENGTH = 2;

/**
 * GNews accepts a query of at most 200 characters (NewsAPI 500); the For
 * you query is built to fit the smaller limit.
 */
export const MAX_QUERY_LENGTH = 200;

/** A topic as typed, tidied: trimmed, single-spaced, no quotes */
export function normalizeTopic(input: string): string {
  return input
    .replace(/["“”]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TOPIC_LENGTH)
    .trim();
}

/** Two topics are the same if they only differ in case */
export function topicKey(topic: string): string {
  return normalizeTopic(topic).toLowerCase();
}

export function isValidTopic(topic: string): boolean {
  return normalizeTopic(topic).length >= MIN_TOPIC_LENGTH;
}

export function isFollowing(topics: readonly string[], topic: string): boolean {
  const key = topicKey(topic);
  return topics.some(t => topicKey(t) === key);
}

// ─── Muted sources ──────────────────────────────────────────────

export function isSourceMuted(
  source: string | null | undefined,
  muted: readonly string[],
): boolean {
  if (muted.length === 0) {
    return false;
  }
  const key = publisherKey(source);
  return key !== '' && muted.some(m => publisherKey(m) === key);
}

/**
 * Remove articles from muted publishers. Returns the same array when
 * nothing is muted, so memoized lists keep their identity.
 */
export function filterMuted<T extends { source: string }>(
  articles: T[],
  muted: readonly string[],
): T[] {
  if (muted.length === 0) {
    return articles;
  }
  const keys = new Set(muted.map(m => publisherKey(m)).filter(Boolean));
  if (keys.size === 0) {
    return articles;
  }
  return articles.filter(article => !keys.has(publisherKey(article.source)));
}

// ─── The For you query ──────────────────────────────────────────

function quoteForQuery(topic: string): string {
  // Both services read quotes as an exact phrase; GNews also requires
  // them around any word containing a character that is not a letter or
  // a digit. A plain ASCII word goes bare; everything else is quoted.
  return /^[A-Za-z0-9]+$/.test(topic) ? topic : `"${topic}"`;
}

/**
 * One search query matching any followed topic: `bitcoin OR "climate
 * change"`. Topics are taken in order until the query would pass the
 * services' length limit; the ones left out are returned so the screen can
 * say so instead of silently ignoring them.
 */
export function buildForYouQuery(
  topics: readonly string[],
  maxLength: number = MAX_QUERY_LENGTH,
): { query: string; used: string[]; dropped: string[] } {
  const used: string[] = [];
  const dropped: string[] = [];
  const seen = new Set<string>();
  let query = '';

  for (const raw of topics) {
    const topic = normalizeTopic(raw);
    const key = topic.toLowerCase();
    if (topic.length < MIN_TOPIC_LENGTH || seen.has(key)) {
      continue;
    }
    seen.add(key);
    const term = quoteForQuery(topic);
    const next = query ? `${query} OR ${term}` : term;
    if (next.length > maxLength) {
      dropped.push(topic);
      continue;
    }
    query = next;
    used.push(topic);
  }

  return { query, used, dropped };
}

/** Whether an article is about a topic: every word of it is in the text */
export function matchesTopic(
  article: { title: string; description?: string },
  topic: string,
): boolean {
  const words = topicKey(topic).split(' ').filter(Boolean);
  if (words.length === 0) {
    return false;
  }
  const text = `${article.title} ${article.description ?? ''}`.toLowerCase();
  return words.every(word => text.includes(word));
}

/** The followed topics an article matches */
export function matchingTopics(
  article: { title: string; description?: string },
  topics: readonly string[],
): string[] {
  return topics.filter(topic => matchesTopic(article, topic));
}

// ─── "Follow this topic" suggestions ────────────────────────────

const SUGGESTION_STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'what', 'when', 'will',
  'have', 'has', 'into', 'over', 'after', 'amid', 'says', 'said', 'about',
  'their', 'they', 'your', 'more', 'than', 'here', 'just', 'live', 'update',
  'updates', 'watch', 'video', 'news', 'breaking', 'first', 'could', 'would',
  'should', 'new', 'how', 'why', 'who', 'are', 'was', 'were', 'its', 'not',
]);

const CATEGORY_TOPICS = new Set(
  CATEGORIES.map(c => c.id).filter(id => id !== 'general'),
);

/** The words of a headline, without punctuation or a possessive "'s" */
function headlineWords(title: string): string[] {
  return splitWords(
    stripPublisherSuffix(title).replace(/(\S)['’]s(?=\s|$)/g, '$1'),
  );
}

function startsUpper(word: string): boolean {
  const first = word.charAt(0);
  return first !== first.toLowerCase() && first === first.toUpperCase();
}

/**
 * Up to three topics worth offering under an article, none of them already
 * followed: the names in its headline (runs of capitalised words), or for a
 * headline set in Title Case its longest words, then its section.
 */
export function suggestTopics(
  article: { title: string; category?: string },
  followed: readonly string[] = [],
  limit: number = 3,
): string[] {
  const words = headlineWords(article.title);
  const candidates: string[] = [];

  const significant = (word: string) =>
    word.length >= 3 && !SUGGESTION_STOP_WORDS.has(word.toLowerCase());

  const upperShare =
    words.length === 0 ? 0 : words.filter(startsUpper).length / words.length;

  if (upperShare < 0.7) {
    // Sentence case: capitalised runs are names. The first word of the
    // headline is capitalised anyway, so alone it proves nothing.
    let run: string[] = [];
    let runStart = 0;
    const flush = () => {
      const kept = run.filter(significant);
      if (kept.length > 0 && !(run.length === 1 && runStart === 0)) {
        candidates.push(run.slice(0, 3).join(' '));
      }
      run = [];
    };
    words.forEach((word, index) => {
      if (startsUpper(word) && significant(word)) {
        if (run.length === 0) {
          runStart = index;
        }
        run.push(word);
      } else {
        flush();
      }
    });
    flush();
  }

  if (candidates.length === 0) {
    // Title Case, or a script without capitals: the longest words
    const longest = words
      .filter(word => word.length >= 4 && significant(word))
      .sort((a, b) => b.length - a.length)
      .slice(0, 2);
    candidates.push(...longest);
  }

  if (article.category && CATEGORY_TOPICS.has(article.category)) {
    candidates.push(article.category);
  }

  const result: string[] = [];
  const seen = new Set(followed.map(topicKey));
  for (const candidate of candidates) {
    const topic = normalizeTopic(candidate);
    const key = topic.toLowerCase();
    if (topic.length >= MIN_TOPIC_LENGTH && !seen.has(key)) {
      seen.add(key);
      result.push(topic);
    }
    if (result.length >= limit) {
      break;
    }
  }
  return result;
}

// ─── Muted keywords ─────────────────────────────────────────────

/** Scripts written without spaces between words (Han, kana, Thai) */
const UNSPACED = /[\u0e00-\u0e7f\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/;

/** Whether a text holds a word or phrase as whole words (see below) */
export function hasPhrase(text: string, phrase: string): boolean {
  return hasMutedKeyword(text, [phrase]);
}

/**
 * Whether a text holds a muted word or phrase. The match is on whole
 * words, so muting "war" hides "War in the east" and leaves "Award season"
 * alone. A phrase matches when its words appear next to each other in order.
 */
export function hasMutedKeyword(
  text: string,
  keywords: readonly string[],
): boolean {
  if (keywords.length === 0) {
    return false;
  }
  const lowered = text.toLowerCase();
  const padded = ` ${splitWords(lowered).join(' ')} `;
  return keywords.some(keyword => {
    const words = splitWords(topicKey(keyword)).join(' ');
    if (words === '') {
      return false;
    }
    // Chinese, Japanese and Thai are written without spaces between
    // words, so there a keyword is found wherever its characters appear
    if (UNSPACED.test(words)) {
      return lowered.includes(words);
    }
    return padded.includes(` ${words} `);
  });
}

/**
 * Remove what the reader has asked not to see: articles from muted
 * publishers, and articles whose headline or description holds a muted
 * keyword. Returns the same array when nothing is muted.
 */
export function filterHidden<
  T extends { source: string; title: string; description?: string },
>(
  articles: T[],
  mutedSources: readonly string[],
  mutedKeywords: readonly string[],
): T[] {
  const bySource = filterMuted(articles, mutedSources);
  if (mutedKeywords.length === 0) {
    return bySource;
  }
  return bySource.filter(
    article =>
      !hasMutedKeyword(
        `${article.title} ${article.description ?? ''}`,
        mutedKeywords,
      ),
  );
}
