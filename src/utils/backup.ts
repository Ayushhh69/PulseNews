/**
 * Backup: everything the reader has made in the app, as one JSON text they
 * keep themselves. There is no account and no server copy, so this is the
 * way to move to another device or browser.
 *
 * In: saved articles, lists and notes, followed topics, muted sources and
 * keywords, saved searches, the briefing time and the reading settings.
 * Out: caches, offline copies, AI summaries and reading history.
 *
 * Reading a backup trusts nothing: every field is checked and anything
 * malformed is dropped, so a damaged or hand-edited file cannot put the
 * store into a shape the app does not expect.
 */
import type { BookmarkedArticle } from '../types/article';
import {
  MAX_LISTS,
  MAX_NOTE_LENGTH,
  normalizeListName,
  type Collection,
  type CollectionsState,
} from '../store/slices/collectionsSlice';
import {
  MAX_MUTED_KEYWORDS,
  MAX_SAVED_SEARCHES,
  isClockTime,
} from '../store/slices/preferencesSlice';
import { MAX_TOPICS, isValidTopic, normalizeTopic } from './personalization';

export const BACKUP_FORMAT = 1;
export const MAX_BACKUP_ARTICLES = 500;

export interface BackupData {
  savedArticles: BookmarkedArticle[];
  collections: CollectionsState;
  followedTopics: string[];
  mutedSources: string[];
  mutedKeywords: string[];
  savedSearches: string[];
  /** Absent when a backup file does not hold a valid one */
  briefingTime?: string;
  settings: {
    darkMode?: 'light' | 'dark' | 'system';
    textSize?: 'small' | 'default' | 'large' | 'larger';
    country?: string;
    language?: string;
  };
}

export interface BackupFile extends BackupData {
  app: 'PulseNews';
  format: number;
  exportedAt: string;
}

export function buildBackup(data: BackupData, now: Date = new Date()): string {
  const file: BackupFile = {
    app: 'PulseNews',
    format: BACKUP_FORMAT,
    exportedAt: now.toISOString(),
    ...data,
  };
  return JSON.stringify(file, null, 2);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const str = (value: unknown, fallback = ''): string =>
  typeof value === 'string' ? value : fallback;

function httpUrl(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? value : null;
  } catch {
    return null;
  }
}

function strings(
  value: unknown,
  max: number,
  tidy: (s: string) => string,
  valid: (s: string) => boolean = () => true,
  exact: boolean = false,
): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') {
      continue;
    }
    const clean = tidy(item);
    // Names compare without case; ids are exact
    const key = exact ? clean : clean.toLowerCase();
    if (clean && valid(clean) && !seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out.slice(0, max);
}

function readArticle(value: unknown): BookmarkedArticle | null {
  if (!isRecord(value)) {
    return null;
  }
  const url = httpUrl(value.url);
  const id = str(value.id);
  const title = str(value.title).trim();
  if (!url || !id || !title) {
    return null;
  }
  return {
    id,
    title: title.slice(0, 500),
    description: str(value.description).slice(0, 2000),
    content: str(value.content).slice(0, 4000),
    url,
    imageUrl: httpUrl(value.imageUrl),
    source: str(value.source, 'Unknown').slice(0, 200) || 'Unknown',
    author: typeof value.author === 'string' ? value.author.slice(0, 200) : null,
    publishedAt: str(value.publishedAt),
    category: str(value.category, 'general').slice(0, 40),
    apiSource: value.apiSource === 'newsapi' ? 'newsapi' : 'gnews',
    bookmarkedAt: str(value.bookmarkedAt) || new Date(0).toISOString(),
  };
}

export type ParsedBackup =
  | { ok: true; data: BackupData; exportedAt: string }
  | { ok: false; reason: string };

export function parseBackup(text: string): ParsedBackup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'This is not a backup file: it is not JSON.' };
  }
  if (!isRecord(raw) || raw.app !== 'PulseNews') {
    return { ok: false, reason: 'This is not a PulseNews backup.' };
  }
  if (typeof raw.format !== 'number') {
    return { ok: false, reason: 'This backup file is incomplete.' };
  }
  if (raw.format > BACKUP_FORMAT) {
    return {
      ok: false,
      reason: 'This backup was made by a newer version of PulseNews.',
    };
  }

  const savedArticles: BookmarkedArticle[] = [];
  const ids = new Set<string>();
  for (const item of Array.isArray(raw.savedArticles) ? raw.savedArticles : []) {
    const article = readArticle(item);
    if (article && !ids.has(article.id)) {
      ids.add(article.id);
      savedArticles.push(article);
    }
    if (savedArticles.length >= MAX_BACKUP_ARTICLES) {
      break;
    }
  }

  const rawCollections = isRecord(raw.collections) ? raw.collections : {};
  const lists: Collection[] = [];
  const names = new Set<string>();
  const listIds = new Set<string>();
  for (const item of Array.isArray(rawCollections.lists) ? rawCollections.lists : []) {
    if (!isRecord(item)) {
      continue;
    }
    const name = normalizeListName(str(item.name));
    const id = str(item.id);
    if (!name || !id || names.has(name.toLowerCase()) || listIds.has(id)) {
      continue;
    }
    names.add(name.toLowerCase());
    listIds.add(id);
    lists.push({
      id,
      name,
      createdAt: str(item.createdAt) || new Date(0).toISOString(),
      articleIds: strings(
        item.articleIds,
        MAX_BACKUP_ARTICLES,
        s => s,
        articleId => ids.has(articleId),
        true,
      ),
    });
    if (lists.length >= MAX_LISTS) {
      break;
    }
  }
  const notes: Record<string, string> = {};
  if (isRecord(rawCollections.notes)) {
    for (const [articleId, note] of Object.entries(rawCollections.notes)) {
      if (ids.has(articleId) && typeof note === 'string' && note.trim()) {
        notes[articleId] = note.slice(0, MAX_NOTE_LENGTH);
      }
    }
  }

  const rawSettings = isRecord(raw.settings) ? raw.settings : {};
  const settings: BackupData['settings'] = {};
  if (['light', 'dark', 'system'].includes(rawSettings.darkMode as string)) {
    settings.darkMode = rawSettings.darkMode as BackupData['settings']['darkMode'];
  }
  if (['small', 'default', 'large', 'larger'].includes(rawSettings.textSize as string)) {
    settings.textSize = rawSettings.textSize as BackupData['settings']['textSize'];
  }
  if (typeof rawSettings.country === 'string') {
    settings.country = rawSettings.country;
  }
  if (typeof rawSettings.language === 'string') {
    settings.language = rawSettings.language;
  }

  return {
    ok: true,
    exportedAt: str(raw.exportedAt),
    data: {
      savedArticles,
      collections: { lists, notes },
      followedTopics: strings(
        raw.followedTopics,
        MAX_TOPICS,
        normalizeTopic,
        isValidTopic,
      ),
      mutedSources: strings(raw.mutedSources, 200, s => s.trim().slice(0, 200)),
      mutedKeywords: strings(
        raw.mutedKeywords,
        MAX_MUTED_KEYWORDS,
        normalizeTopic,
        isValidTopic,
      ),
      savedSearches: strings(raw.savedSearches, MAX_SAVED_SEARCHES, s =>
        s.replace(/\s+/g, ' ').trim().slice(0, 200),
      ),
      ...(isClockTime(raw.briefingTime)
        ? { briefingTime: raw.briefingTime }
        : {}),
      settings,
    },
  };
}

const union = (
  mine: readonly string[],
  theirs: readonly string[],
  max: number,
  exact: boolean = false,
): string[] => {
  const keyOf = (s: string) => (exact ? s : s.toLowerCase());
  const seen = new Set(mine.map(keyOf));
  const out = [...mine];
  for (const item of theirs) {
    if (!seen.has(keyOf(item))) {
      seen.add(keyOf(item));
      out.push(item);
    }
  }
  return out.slice(0, max);
};

/**
 * Bring a backup into what is already on the device without losing either:
 * saved articles, topics, mutes and searches are combined; lists with the
 * same name are joined; a note already written here wins over the
 * backup's. Settings come from the backup only where it holds them.
 */
export function mergeBackup(current: BackupData, incoming: BackupData): BackupData {
  const savedIds = new Set(current.savedArticles.map(a => a.id));
  const savedArticles = [
    ...current.savedArticles,
    ...incoming.savedArticles.filter(a => !savedIds.has(a.id)),
  ].slice(0, MAX_BACKUP_ARTICLES);
  const kept = new Set(savedArticles.map(a => a.id));

  const lists: Collection[] = current.collections.lists.map(l => ({
    ...l,
    articleIds: [...l.articleIds],
  }));
  for (const theirs of incoming.collections.lists) {
    const mine = lists.find(
      l => l.name.toLowerCase() === theirs.name.toLowerCase(),
    );
    const ids = theirs.articleIds.filter(id => kept.has(id));
    if (mine) {
      mine.articleIds = union(mine.articleIds, ids, MAX_BACKUP_ARTICLES, true);
    } else if (lists.length < MAX_LISTS) {
      let id = theirs.id;
      for (let n = 2; lists.some(l => l.id === id); n += 1) {
        id = `${theirs.id}-${n}`;
      }
      lists.push({ ...theirs, id, articleIds: ids });
    }
  }

  const notes: Record<string, string> = {};
  for (const [id, note] of Object.entries(incoming.collections.notes)) {
    if (kept.has(id)) {
      notes[id] = note;
    }
  }
  Object.assign(notes, current.collections.notes);

  return {
    savedArticles,
    collections: { lists, notes },
    followedTopics: union(current.followedTopics, incoming.followedTopics, MAX_TOPICS),
    mutedSources: union(current.mutedSources, incoming.mutedSources, 200),
    mutedKeywords: union(
      current.mutedKeywords,
      incoming.mutedKeywords,
      MAX_MUTED_KEYWORDS,
    ),
    savedSearches: union(
      current.savedSearches,
      incoming.savedSearches,
      MAX_SAVED_SEARCHES,
    ),
    briefingTime: incoming.briefingTime || current.briefingTime,
    settings: { ...current.settings, ...incoming.settings },
  };
}
