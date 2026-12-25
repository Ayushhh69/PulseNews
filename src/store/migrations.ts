/**
 * Migrations of the persisted store (redux-persist, key "pulse_root").
 *
 * Stored shapes this app has shipped:
 *
 * - unversioned, the first release: `bookmarks`, `settings` (darkMode,
 *   lastCategory, lastScrollIndex), `history`, and the whole `search`
 *   slice, results and loading flags included.
 * - unversioned, later builds: the same plus `preferences` (followed
 *   topics, muted sources, notification state), `summaries`, `offline`,
 *   and more optional `settings` fields (textSize, country, language,
 *   aiSummaries, offlineReading). `search` holds recentSearches only.
 * - version 1: every slice present with the fields above filled in.
 * - version 2 (current): `preferences` gains mutedKeywords, savedSearches,
 *   onboarded, briefingTime and briefingSeenDay; `settings` gains
 *   dataSaver and hideRead; the `collections` slice is new.
 *
 * redux-persist treats an unversioned store as version -1 and runs every
 * step above it in order. A fresh install has no stored state and runs
 * none, which is how `onboarded` stays false only for new readers.
 *
 * Each step keeps whatever it does not understand and repairs what it
 * needs: a wrong type becomes the default instead of a crash later.
 */
import { createMigrate, type PersistedState } from 'redux-persist';
import { fromStoredSearch } from './searchPersist';

export const PERSIST_VERSION = 2;

type Bag = Record<string, unknown>;

const isRecord = (value: unknown): value is Bag =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const record = (value: unknown): Bag => (isRecord(value) ? { ...value } : {});

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

const stringList = (value: unknown): string[] =>
  list(value).filter((item): item is string => typeof item === 'string');

/** Unversioned -> 1: every slice the app reads is present and well-formed */
export function toVersion1(state: Bag): Bag {
  const bookmarks = record(state.bookmarks);
  const settings = record(state.settings);
  const history = record(state.history);
  const search = record(state.search);
  const preferences = record(state.preferences);

  const next: Bag = {
    ...state,
    bookmarks: {
      ...bookmarks,
      savedArticles: list(bookmarks.savedArticles).filter(
        a => isRecord(a) && typeof a.id === 'string',
      ),
    },
    settings: {
      ...settings,
      darkMode: ['light', 'dark', 'system'].includes(settings.darkMode as string)
        ? settings.darkMode
        : 'system',
      lastCategory:
        typeof settings.lastCategory === 'string'
          ? settings.lastCategory
          : 'general',
      lastScrollIndex:
        typeof settings.lastScrollIndex === 'number'
          ? settings.lastScrollIndex
          : 0,
    },
    history: {
      ...history,
      readArticleIds: stringList(history.readArticleIds),
      recentlyViewed: list(history.recentlyViewed).filter(
        a => isRecord(a) && typeof a.id === 'string',
      ),
    },
    // The first release stored results and a possibly stuck `loading`;
    // only the recent searches are kept, in an otherwise fresh slice
    search: fromStoredSearch(search),
    preferences: {
      ...preferences,
      followedTopics: stringList(preferences.followedTopics),
      mutedSources: stringList(preferences.mutedSources),
      notificationsEnabled: preferences.notificationsEnabled === true,
      pushTopics: stringList(preferences.pushTopics),
      lastNotifiedAt:
        typeof preferences.lastNotifiedAt === 'number'
          ? preferences.lastNotifiedAt
          : 0,
    },
  };
  // A slice of the wrong type is dropped, so its reducer starts afresh
  for (const key of ['summaries', 'offline'] as const) {
    if (key in next && !isRecord(next[key])) {
      delete next[key];
    }
  }
  if (isRecord(next.offline) && !isRecord(next.offline.entries)) {
    delete next.offline;
  }
  return next;
}

/** 1 -> 2: muted keywords, saved searches, the briefing, collections */
export function toVersion2(state: Bag): Bag {
  const preferences = record(state.preferences);
  const settings = record(state.settings);
  const collections = record(state.collections);

  return {
    ...state,
    preferences: {
      ...preferences,
      mutedKeywords: stringList(preferences.mutedKeywords),
      savedSearches: stringList(preferences.savedSearches),
      // Someone with stored state is not a new reader: no first-run step
      onboarded: true,
      briefingTime:
        typeof preferences.briefingTime === 'string'
          ? preferences.briefingTime
          : '07:00',
      briefingSeenDay:
        typeof preferences.briefingSeenDay === 'string'
          ? preferences.briefingSeenDay
          : null,
    },
    settings: {
      ...settings,
      dataSaver: settings.dataSaver === true,
      hideRead: settings.hideRead === true,
    },
    collections: {
      lists: list(collections.lists)
        .filter(
          (l): l is Bag =>
            isRecord(l) && typeof l.id === 'string' && typeof l.name === 'string',
        )
        .map(l => ({
          ...l,
          createdAt: typeof l.createdAt === 'string' ? l.createdAt : '',
          articleIds: stringList(l.articleIds),
        })),
      notes: isRecord(collections.notes) ? collections.notes : {},
    },
  };
}

export const migrations = {
  1: (state: PersistedState) =>
    toVersion1(state as unknown as Bag) as unknown as PersistedState,
  2: (state: PersistedState) =>
    toVersion2(state as unknown as Bag) as unknown as PersistedState,
};

export const migrate = createMigrate(migrations, { debug: false });
