/**
 * Utility to generate a stable ID from a URL string.
 * Also provides title-based deduplication.
 */

/**
 * Simple hash function to generate a deterministic ID from a string.
 */
export function generateArticleId(url: string): string {
  let hash = 0;
  for (let i = 0; i < url.length; i++) {
    const char = url.charCodeAt(i);
    // The classic 31x string hash, kept in 32 bits on purpose: `<< 5` is the
    // multiply by 32 and `|= 0` truncates to a signed 32-bit integer. Article
    // ids already stored in bookmarks and history depend on this exact result.
    // eslint-disable-next-line no-bitwise
    hash = (hash << 5) - hash + char;
    // eslint-disable-next-line no-bitwise
    hash |= 0; // Convert to 32-bit integer
  }
  return Math.abs(hash).toString(36);
}

/**
 * Normalize a title for comparison (lowercase, remove special chars).
 */
function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Check if two titles are similar enough to be considered duplicates.
 * Uses simple substring matching for performance.
 */
function areTitlesSimilar(titleA: string, titleB: string): boolean {
  const normA = normalizeTitle(titleA);
  const normB = normalizeTitle(titleB);

  // A title with no ASCII letters or digits (another script, only symbols)
  // normalizes to nothing; compare such titles as written rather than
  // calling every one of them a duplicate of the others.
  if (!normA || !normB) return titleA.trim() === titleB.trim();

  if (normA === normB) return true;

  // Check if one is a substring of the other (common with truncated titles)
  if (normA.length > 10 && normB.length > 10) {
    const shorter = normA.length < normB.length ? normA : normB;
    const longer = normA.length < normB.length ? normB : normA;
    if (longer.includes(shorter)) return true;
  }

  return false;
}

/** A publisher's name reduced to what identifies it: "The BBC News" -> "bbc" */
export function publisherKey(source: string | null | undefined): string {
  return (source ?? '')
    .toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/\.(com|org|net|co\.uk)$/, '')
    .replace(/\s+(news|online)$/, '')
    .replace(/[\s.,'’|:_-]+/g, '');
}

/**
 * Whether two articles come from the same publisher. An article with no
 * publisher named cannot be told apart, so it counts as the same.
 */
function samePublisher(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  const keyA = publisherKey(a);
  const keyB = publisherKey(b);
  return !keyA || !keyB || keyA === keyB;
}

/**
 * Remove duplicate articles: a repeated URL, or the same publisher's story
 * arriving twice (once from each news service) under a near-identical
 * title. The first copy is kept.
 *
 * The same story from different publishers is NOT a duplicate: those
 * articles are kept and grouped into one card by clusterArticles below.
 */
export function deduplicateArticles(
  articles: Array<{
    url: string;
    title: string;
    source?: string | null;
    imageUrl?: string | null;
    content?: string;
  }>,
): typeof articles {
  const seen = new Map<string, number>(); // URL -> index in result
  const seenTitles: { title: string; source?: string | null }[] = [];
  const result: typeof articles = [];

  for (const article of articles) {
    // Skip if we've seen this exact URL
    if (seen.has(article.url)) {
      continue;
    }

    // Check for similar titles from the same publisher
    let isDuplicate = false;
    for (const existing of seenTitles) {
      if (
        samePublisher(article.source, existing.source) &&
        areTitlesSimilar(article.title, existing.title)
      ) {
        isDuplicate = true;
        break;
      }
    }

    if (!isDuplicate) {
      seen.set(article.url, result.length);
      seenTitles.push({ title: article.title, source: article.source });
      result.push(article);
    }
  }

  return result;
}

// ─── Story clustering ───────────────────────────────────────────
//
// Different publishers report one story under different headlines. The
// functions below decide, from the headlines and publication times alone,
// whether two articles are the same story, and group a list accordingly.
// They are pure: the same list always gives the same clusters.

/** Words that say nothing about which story a headline belongs to */
const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'been', 'but', 'by', 'for',
  'from', 'has', 'have', 'he', 'her', 'his', 'how', 'in', 'into', 'is', 'it',
  'its', 'new', 'not', 'of', 'on', 'or', 'over', 'says', 'say', 'said', 'she',
  'that', 'the', 'their', 'they', 'this', 'to', 'up', 'was', 'were', 'what',
  'when', 'who', 'why', 'will', 'with', 'after', 'amid', 'about', 'than',
  'live', 'update', 'updates', 'report', 'reports', 'news', 'video', 'watch',
]);

/**
 * Everything that separates words: whitespace, ASCII punctuation and
 * symbols, and the general, CJK and full-width punctuation blocks. Written
 * as ranges because Unicode property escapes are not available on every
 * JavaScript engine the app runs on. Letters and digits of every script
 * fall outside these ranges and are kept.
 */
const SEPARATORS =
  /[\s\u0021-\u002f\u003a-\u0040\u005b-\u0060\u007b-\u00bf\u00d7\u00f7\u2000-\u206f\u2e00-\u2e7f\u3000-\u303f\uff00-\uff0f\uff1a-\uff20\uff3b-\uff40\uff5b-\uff65]+/;

/** Split text into words of any script, dropping punctuation and symbols */
export function splitWords(text: string): string[] {
  return text.split(SEPARATORS).filter(Boolean);
}

/** Scripts written without spaces between words (Han, kana, Thai) */
const UNSPACED_SCRIPT = /[\u0e00-\u0e7f\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/;

/**
 * Drop a trailing publisher credit ("Headline - Reuters", "Headline | BBC
 * News"): it differs between copies of one story and says nothing about it.
 */
export function stripPublisherSuffix(title: string): string {
  const match = title.match(/^(.*\S)\s+[-–—|]\s+([^-–—|]+)$/);
  if (!match) {
    return title;
  }
  const [, head, tail] = match;
  const tailWords = tail.trim().split(/\s+/).length;
  const headWords = head.trim().split(/\s+/).length;
  return tailWords <= 4 && headWords >= 3 ? head : title;
}

/**
 * The distinct significant tokens of a headline.
 * - Case, punctuation and a trailing publisher credit are ignored.
 * - English stop words and one-letter words are dropped, and a plural "s"
 *   is removed, so "rates" matches "rate".
 * - Text in a script without spaces (Chinese, Japanese, Thai) is cut into
 *   overlapping character pairs, the usual stand-in for words there.
 * - Every other script (Cyrillic, Arabic, Greek, Devanagari, accented
 *   Latin ...) is split on spaces and punctuation like English.
 * A headline of symbols only gives no tokens; isSameStory handles that.
 */
export function titleTokens(title: string): string[] {
  let text = stripPublisherSuffix(title).toLowerCase();
  if (typeof text.normalize === 'function') {
    text = text.normalize('NFKC');
  }
  // "Fed's" and "Feds" are one word
  text = text.replace(/(\w)['’](\w)/g, '$1$2');

  const tokens = new Set<string>();
  for (const word of text.split(SEPARATORS)) {
    if (!word) {
      continue;
    }
    if (UNSPACED_SCRIPT.test(word)) {
      const chars = Array.from(word);
      if (chars.length === 1) {
        tokens.add(chars[0]);
      }
      for (let i = 0; i < chars.length - 1; i++) {
        tokens.add(chars[i] + chars[i + 1]);
      }
      continue;
    }
    if (STOP_WORDS.has(word)) {
      continue;
    }
    // A single ASCII letter or digit carries no meaning; a single
    // character of another script can be a whole word.
    if (word.length === 1 && /[a-z0-9]/.test(word)) {
      continue;
    }
    const stem =
      /^[a-z]{4,}s$/.test(word) && !word.endsWith('ss')
        ? word.slice(0, -1)
        : word;
    tokens.add(stem);
  }
  return [...tokens];
}

function overlap(a: string[], b: string[]): number {
  const inB = new Set(b);
  let shared = 0;
  for (const token of a) {
    if (inB.has(token)) {
      shared++;
    }
  }
  return shared;
}

/**
 * How alike two headlines are, from 0 (no significant word in common) to 1
 * (the same significant words): shared tokens over all distinct tokens
 * (Jaccard). Two headlines with no tokens at all score 0, never 1.
 */
export function titleSimilarity(titleA: string, titleB: string): number {
  const a = titleTokens(titleA);
  const b = titleTokens(titleB);
  if (a.length === 0 || b.length === 0) {
    return 0;
  }
  const shared = overlap(a, b);
  return shared / (a.length + b.length - shared);
}

export interface StoryMatchOptions {
  /** Jaccard score from which two headlines are one story. Default 0.5 */
  threshold?: number;
  /** Articles published further apart than this are different stories */
  windowHours?: number;
}

export const STORY_MATCH_DEFAULTS: Required<StoryMatchOptions> = {
  threshold: 0.5,
  windowHours: 48,
};

/** Headlines shorter than this in tokens must match word for word */
const MIN_TOKENS_FOR_FUZZY = 3;

interface StoryLike {
  title: string;
  publishedAt?: string;
}

function timeOf(value: string | undefined): number | null {
  if (!value) {
    return null;
  }
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? null : time;
}

function tokensMatch(
  a: string[],
  b: string[],
  titleA: string,
  titleB: string,
  threshold: number,
): boolean {
  // Nothing to compare (symbols only): the same story only if written the
  // same. Without this every such headline would match every other.
  if (a.length === 0 || b.length === 0) {
    return titleA.trim() === titleB.trim();
  }
  const shared = overlap(a, b);
  const smaller = Math.min(a.length, b.length);
  if (smaller < MIN_TOKENS_FOR_FUZZY) {
    // Too short to judge by overlap: "Markets" is not "Markets rally ..."
    return shared === a.length && shared === b.length;
  }
  if (shared / (a.length + b.length - shared) >= threshold) {
    return true;
  }
  // One headline is the other cut short or extended with a clause
  return smaller >= 4 && shared / smaller >= 0.8;
}

/**
 * Whether two articles report the same story: their headlines share enough
 * significant words and they were published within the time window. When a
 * publication time is missing or unreadable the window is not applied.
 */
export function isSameStory(
  a: StoryLike,
  b: StoryLike,
  options: StoryMatchOptions = {},
): boolean {
  const { threshold, windowHours } = { ...STORY_MATCH_DEFAULTS, ...options };
  const timeA = timeOf(a.publishedAt);
  const timeB = timeOf(b.publishedAt);
  if (
    timeA !== null &&
    timeB !== null &&
    Math.abs(timeA - timeB) > windowHours * 3600 * 1000
  ) {
    return false;
  }
  return tokensMatch(
    titleTokens(a.title),
    titleTokens(b.title),
    a.title,
    b.title,
    threshold,
  );
}

export interface ClusterableArticle extends StoryLike {
  id: string;
  source: string;
}

/** One story and every article about it that is in the list */
export interface StoryCluster<T extends ClusterableArticle> {
  /** The id of the lead article; stable as later pages add sources */
  id: string;
  /** The first article of the story in the list: the one the card shows */
  primary: T;
  /** Every article of the story, the primary first, in list order */
  articles: T[];
  /** Distinct publishers, in order of appearance */
  sources: string[];
}

/**
 * Group a list of articles into stories.
 *
 * Each article joins the first cluster whose lead article it matches
 * (isSameStory), or starts a new one. Comparing with the lead only, never
 * with later members, keeps a cluster from drifting from story to story.
 *
 * The result depends only on the list and its order, and an article can
 * only join or start a cluster at its own position. So when infinite
 * scroll appends a page, every cluster already on screen keeps its id, its
 * lead and its place; it can only gain sources.
 */
export function clusterArticles<T extends ClusterableArticle>(
  articles: readonly T[],
  options: StoryMatchOptions = {},
): StoryCluster<T>[] {
  const { threshold, windowHours } = { ...STORY_MATCH_DEFAULTS, ...options };
  const windowMs = windowHours * 3600 * 1000;
  const clusters: StoryCluster<T>[] = [];
  const leads: { tokens: string[]; time: number | null }[] = [];
  const seenIds = new Set<string>();

  for (const article of articles) {
    if (seenIds.has(article.id)) {
      continue;
    }
    seenIds.add(article.id);

    const tokens = titleTokens(article.title);
    const time = timeOf(article.publishedAt);
    let home = -1;

    for (let i = 0; i < clusters.length; i++) {
      const lead = leads[i];
      if (
        time !== null &&
        lead.time !== null &&
        Math.abs(time - lead.time) > windowMs
      ) {
        continue;
      }
      if (
        tokensMatch(
          tokens,
          lead.tokens,
          article.title,
          clusters[i].primary.title,
          threshold,
        )
      ) {
        home = i;
        break;
      }
    }

    if (home === -1) {
      clusters.push({
        id: article.id,
        primary: article,
        articles: [article],
        sources: [article.source],
      });
      leads.push({ tokens, time });
    } else {
      const cluster = clusters[home];
      cluster.articles.push(article);
      const key = publisherKey(article.source);
      if (!cluster.sources.some(s => publisherKey(s) === key)) {
        cluster.sources.push(article.source);
      }
    }
  }

  return clusters;
}
