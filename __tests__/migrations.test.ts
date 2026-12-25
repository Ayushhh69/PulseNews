/**
 * Every shape the persisted store has shipped in is brought forward without
 * losing what the reader saved, both by the migration steps on their own
 * and through redux-persist as the app runs them at launch.
 */
import {
  PERSIST_VERSION,
  migrate,
  migrations,
  toVersion1,
  toVersion2,
} from '../src/store/migrations';
import { searchInitialState } from '../src/store/slices/searchSlice';
import type { Article, BookmarkedArticle } from '../src/types/article';

// Launching the store starts the offline housekeeping for the saved
// articles; from a test it must not reach the network.
jest.mock('../src/api/readerService', () => ({
  fetchReaderText: jest.fn(async () => ({ status: 'unavailable' })),
}));
jest.mock('../src/utils/offlineStore', () => ({
  ...jest.requireActual('../src/utils/offlineStore'),
  fetchImageAsDataUri: jest.fn(async () => null),
}));

type Bag = Record<string, unknown>;

const article = (id: string, overrides: Partial<Article> = {}): Article => ({
  id,
  title: `Title ${id}`,
  description: `Description ${id}`,
  content: `Content ${id}`,
  url: `https://example.test/${id}`,
  imageUrl: `https://example.test/${id}.jpg`,
  source: `Source ${id}`,
  author: null,
  publishedAt: '2025-06-01T10:00:00Z',
  category: 'general',
  apiSource: 'newsapi',
  ...overrides,
});

const bookmark = (id: string): BookmarkedArticle => ({
  ...article(id),
  bookmarkedAt: '2025-06-02T08:00:00.000Z',
});

const BOOKMARKS = { savedArticles: [bookmark('b1'), bookmark('b2')] };
const HISTORY = {
  readArticleIds: ['b1', 'r1', 'r2'],
  recentlyViewed: [article('r2'), article('r1')],
};

/**
 * (a) The first release: no version, four slices, and the whole search
 * slice written out, here caught in the middle of a search.
 */
const firstRelease = (): Bag => ({
  bookmarks: BOOKMARKS,
  settings: { darkMode: 'dark', lastCategory: 'technology', lastScrollIndex: 7 },
  history: HISTORY,
  search: {
    query: 'budget',
    results: [article('s1'), article('s2')],
    page: 3,
    hasMore: false,
    loading: true,
    loadingMore: true,
    error: 'Network Error',
    recentSearches: ['budget', 'election'],
  },
});

const LATER_SETTINGS = {
  darkMode: 'light',
  lastCategory: 'science',
  lastScrollIndex: 3,
  textSize: 'large',
  country: 'de',
  language: 'de',
  aiSummaries: false,
  offlineReading: false,
};
const LATER_PREFERENCES = {
  followedTopics: ['Climate change', 'AI'],
  mutedSources: ['Daily Noise'],
  notificationsEnabled: true,
  pushTopics: ['topic_climate_change', 'topic_ai'],
  lastNotifiedAt: 1750000000000,
};
const SUMMARIES = {
  byUrl: {
    'https://example.test/b1': {
      bullets: ['First point', 'Second point'],
      at: 1749000000000,
    },
  },
  order: ['https://example.test/b1'],
};
const OFFLINE = {
  entries: {
    b1: {
      id: 'b1',
      url: 'https://example.test/b1',
      status: 'full',
      textChars: 5200,
      imageChars: 0,
      savedAt: 1749000000000,
    },
  },
};

/** (b) Later builds, still unversioned: more slices, more settings */
const laterUnversioned = (): Bag => ({
  bookmarks: BOOKMARKS,
  settings: LATER_SETTINGS,
  history: HISTORY,
  search: { recentSearches: ['budget', 'election'] },
  preferences: LATER_PREFERENCES,
  summaries: SUMMARIES,
  offline: OFFLINE,
});

/** (c) Version 1: every slice present, the fields of the time filled in */
const versionOne = (): Bag => ({
  bookmarks: BOOKMARKS,
  settings: LATER_SETTINGS,
  history: HISTORY,
  search: { ...searchInitialState, recentSearches: ['budget', 'election'] },
  preferences: LATER_PREFERENCES,
  summaries: SUMMARIES,
  offline: OFFLINE,
});

/** What version 2 adds, as a reader who had none of it gets it */
const NEW_PREFERENCES = {
  mutedKeywords: [],
  savedSearches: [],
  onboarded: true,
  briefingTime: '07:00',
  briefingSeenDay: null,
};
const NEW_SETTINGS = { dataSaver: false, hideRead: false };
const EMPTY_COLLECTIONS = { lists: [], notes: {} };

const toCurrent = (state: Bag): Bag => toVersion2(toVersion1(state));

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

describe('the version', () => {
  it('has a step for every version up to the current one', () => {
    expect(PERSIST_VERSION).toBe(2);
    expect(Object.keys(migrations).map(Number).sort()).toEqual(
      Array.from({ length: PERSIST_VERSION }, (_, i) => i + 1),
    );
  });
});

describe('the first release (unversioned)', () => {
  const migrated = toCurrent(firstRelease());

  it('keeps the bookmarks, whole', () => {
    expect(migrated.bookmarks).toEqual(BOOKMARKS);
  });

  it('keeps the reading history', () => {
    expect(migrated.history).toEqual(HISTORY);
  });

  it('keeps the settings and gives the new ones their defaults', () => {
    expect(migrated.settings).toEqual({
      darkMode: 'dark',
      lastCategory: 'technology',
      lastScrollIndex: 7,
      ...NEW_SETTINGS,
    });
  });

  it('keeps the recent searches and nothing else of the search', () => {
    expect(migrated.search).toEqual({
      ...searchInitialState,
      recentSearches: ['budget', 'election'],
    });
  });

  it('leaves no stuck loading state and no stored results', () => {
    const search = migrated.search as typeof searchInitialState;
    expect(search.loading).toBe(false);
    expect(search.loadingMore).toBe(false);
    expect(search.results).toEqual([]);
    expect(search.error).toBeNull();
    expect(search.query).toBe('');
    expect(search.page).toBe(1);
    expect(search.hasMore).toBe(true);
  });

  it('creates the preferences it never had, with nothing followed or muted', () => {
    expect(migrated.preferences).toEqual({
      followedTopics: [],
      mutedSources: [],
      notificationsEnabled: false,
      pushTopics: [],
      lastNotifiedAt: 0,
      ...NEW_PREFERENCES,
    });
  });

  it('does not send a returning reader through the first-run step', () => {
    expect((migrated.preferences as Bag).onboarded).toBe(true);
  });

  it('creates empty collections', () => {
    expect(migrated.collections).toEqual(EMPTY_COLLECTIONS);
  });

  it('invents no summaries or offline index: those slices start from their own defaults', () => {
    expect('summaries' in migrated).toBe(false);
    expect('offline' in migrated).toBe(false);
  });
});

describe('later unversioned builds', () => {
  const migrated = toCurrent(laterUnversioned());

  it('keeps bookmarks, history, summaries and the offline index as they were', () => {
    expect(migrated.bookmarks).toEqual(BOOKMARKS);
    expect(migrated.history).toEqual(HISTORY);
    expect(migrated.summaries).toEqual(SUMMARIES);
    expect(migrated.offline).toEqual(OFFLINE);
  });

  it('keeps every setting and adds the new ones', () => {
    expect(migrated.settings).toEqual({ ...LATER_SETTINGS, ...NEW_SETTINGS });
  });

  it('keeps topics, muted publishers and the notification state, and adds the new fields', () => {
    expect(migrated.preferences).toEqual({
      ...LATER_PREFERENCES,
      ...NEW_PREFERENCES,
    });
  });

  it('keeps the recent searches in an otherwise fresh search', () => {
    expect(migrated.search).toEqual({
      ...searchInitialState,
      recentSearches: ['budget', 'election'],
    });
  });

  it('creates empty collections and marks the reader as onboarded', () => {
    expect(migrated.collections).toEqual(EMPTY_COLLECTIONS);
    expect((migrated.preferences as Bag).onboarded).toBe(true);
  });
});

describe('version 1', () => {
  const migrated = toVersion2(versionOne());

  it('keeps everything it held', () => {
    expect(migrated.bookmarks).toEqual(BOOKMARKS);
    expect(migrated.history).toEqual(HISTORY);
    expect(migrated.summaries).toEqual(SUMMARIES);
    expect(migrated.offline).toEqual(OFFLINE);
    expect(migrated.search).toEqual({
      ...searchInitialState,
      recentSearches: ['budget', 'election'],
    });
  });

  it('adds muted keywords, saved searches, the briefing and onboarding to preferences', () => {
    expect(migrated.preferences).toEqual({
      ...LATER_PREFERENCES,
      ...NEW_PREFERENCES,
    });
  });

  it('adds data saver and hide read to settings, both off', () => {
    expect(migrated.settings).toEqual({ ...LATER_SETTINGS, ...NEW_SETTINGS });
  });

  it('adds empty collections', () => {
    expect(migrated.collections).toEqual(EMPTY_COLLECTIONS);
  });

  it('gives the same result as running both steps over the unversioned shape', () => {
    expect(migrated).toEqual(toCurrent(laterUnversioned()));
  });
});

describe('the steps in general', () => {
  it('give every earlier shape the same set of slices', () => {
    const slices = [
      'bookmarks',
      'collections',
      'history',
      'preferences',
      'search',
      'settings',
    ];
    for (const state of [
      toCurrent(firstRelease()),
      toCurrent(laterUnversioned()),
      toVersion2(versionOne()),
    ]) {
      expect(Object.keys(state).sort()).toEqual(
        expect.arrayContaining(slices),
      );
    }
  });

  it('do not change the stored state they are given', () => {
    for (const make of [firstRelease, laterUnversioned, versionOne]) {
      const stored = deepFreeze(clone(make()));
      const before = clone(stored);
      expect(() => toCurrent(stored)).not.toThrow();
      expect(stored).toEqual(before);
    }
  });

  it('change nothing when run a second time', () => {
    for (const make of [firstRelease, laterUnversioned, versionOne]) {
      const once = toCurrent(make());
      expect(toVersion1(once)).toEqual(once);
      expect(toVersion2(once)).toEqual(once);
      expect(toCurrent(once)).toEqual(once);
    }
  });

  it('keep keys they do not know, at the top and inside the slices', () => {
    const stored = laterUnversioned();
    const migrated = toCurrent({
      ...stored,
      experiments: { newReader: true },
      bookmarks: { ...BOOKMARKS, sortOrder: 'oldest' },
      settings: { ...LATER_SETTINGS, fontFamily: 'serif' },
      history: { ...HISTORY, lastOpenedAt: 1750000000000 },
      preferences: { ...LATER_PREFERENCES, digestEmail: 'weekly' },
      summaries: { ...SUMMARIES, model: 'v3' },
      offline: { ...OFFLINE, lastSweepAt: 1750000000000 },
    });
    expect(migrated.experiments).toEqual({ newReader: true });
    expect(migrated.bookmarks).toMatchObject({ sortOrder: 'oldest' });
    expect(migrated.settings).toMatchObject({ fontFamily: 'serif' });
    expect(migrated.history).toMatchObject({ lastOpenedAt: 1750000000000 });
    expect(migrated.preferences).toMatchObject({ digestEmail: 'weekly' });
    expect(migrated.summaries).toMatchObject({ model: 'v3' });
    expect(migrated.offline).toMatchObject({ lastSweepAt: 1750000000000 });
    // ...next to what they do know
    expect(migrated.bookmarks).toMatchObject(BOOKMARKS);
    expect(migrated.preferences).toMatchObject(LATER_PREFERENCES);
  });

  it('keep the bookkeeping redux-persist adds to the state', () => {
    const persist = { version: -1, rehydrated: true };
    expect(toCurrent({ ...firstRelease(), _persist: persist })._persist).toEqual(
      persist,
    );
  });

  it('keep values of the new fields that are already there', () => {
    const list = {
      id: 'list-1',
      name: 'Long reads',
      createdAt: '2026-01-04T09:00:00.000Z',
      articleIds: ['b1'],
    };
    const migrated = toVersion2({
      ...versionOne(),
      settings: { ...LATER_SETTINGS, dataSaver: true, hideRead: true },
      preferences: {
        ...LATER_PREFERENCES,
        mutedKeywords: ['celebrity'],
        savedSearches: ['budget'],
        briefingTime: '18:00',
        briefingSeenDay: '2026-03-10',
      },
      collections: { lists: [list], notes: { b1: 'Read twice' } },
    });
    expect(migrated.settings).toMatchObject({ dataSaver: true, hideRead: true });
    expect(migrated.preferences).toMatchObject({
      mutedKeywords: ['celebrity'],
      savedSearches: ['budget'],
      briefingTime: '18:00',
      briefingSeenDay: '2026-03-10',
      onboarded: true,
    });
    expect(migrated.collections).toEqual({
      lists: [list],
      notes: { b1: 'Read twice' },
    });
  });
});

describe('damaged stored state', () => {
  const REPAIRED = {
    bookmarks: { savedArticles: [] },
    settings: {
      darkMode: 'system',
      lastCategory: 'general',
      lastScrollIndex: 0,
      ...NEW_SETTINGS,
    },
    history: { readArticleIds: [], recentlyViewed: [] },
    search: searchInitialState,
    preferences: {
      followedTopics: [],
      mutedSources: [],
      notificationsEnabled: false,
      pushTopics: [],
      lastNotifiedAt: 0,
      ...NEW_PREFERENCES,
    },
    collections: EMPTY_COLLECTIONS,
  };

  it('fills in every slice of an empty stored state', () => {
    expect(toCurrent({})).toEqual(REPAIRED);
  });

  it('replaces slices that are null', () => {
    expect(
      toCurrent({
        bookmarks: null,
        settings: null,
        history: null,
        search: null,
        preferences: null,
        collections: null,
      }),
    ).toEqual(REPAIRED);
  });

  it('replaces slices of the wrong type', () => {
    expect(
      toCurrent({
        bookmarks: 'two articles',
        settings: ['dark'],
        history: 42,
        search: true,
        preferences: [],
        collections: 'none',
      }),
    ).toEqual(REPAIRED);
  });

  it('replaces fields of the wrong type inside the slices', () => {
    expect(
      toCurrent({
        bookmarks: { savedArticles: { b1: bookmark('b1') } },
        settings: { darkMode: 'sepia', lastCategory: 9, lastScrollIndex: '7' },
        history: { readArticleIds: 'b1,b2', recentlyViewed: null },
        search: { recentSearches: 'budget', loading: true },
        preferences: {
          followedTopics: 'Climate',
          mutedSources: null,
          notificationsEnabled: 'yes',
          pushTopics: {},
          lastNotifiedAt: 'yesterday',
          mutedKeywords: 'celebrity',
          savedSearches: 3,
          onboarded: 'no',
          briefingTime: 700,
          briefingSeenDay: 20260310,
        },
        collections: { lists: 'none', notes: ['a note'] },
      }),
    ).toEqual(REPAIRED);
  });

  it('keeps the good entries of a list and drops the unusable ones', () => {
    const migrated = toCurrent({
      bookmarks: {
        savedArticles: [bookmark('b1'), null, 'b2', { title: 'No id' }, { id: 5 }, bookmark('b3')],
      },
      history: {
        readArticleIds: ['b1', 7, null, 'r1', { id: 'x' }],
        recentlyViewed: [article('r1'), undefined, 12, { id: null }],
      },
      search: { recentSearches: ['budget', '', 4, '   ', 'election'] },
      preferences: {
        followedTopics: ['Climate', 3, null, 'AI'],
        mutedSources: [{ name: 'x' }, 'Daily Noise'],
        pushTopics: ['topic_ai', false],
        mutedKeywords: ['celebrity', 1],
        savedSearches: [null, 'budget'],
      },
      collections: {
        lists: [
          { id: 'list-1', name: 'Kept', createdAt: '', articleIds: [] },
          null,
          'list',
          { name: 'No id' },
        ],
        notes: { b1: 'Kept' },
      },
    });
    expect(migrated.bookmarks).toEqual({
      savedArticles: [bookmark('b1'), bookmark('b3')],
    });
    expect(migrated.history).toEqual({
      readArticleIds: ['b1', 'r1'],
      recentlyViewed: [article('r1')],
    });
    expect((migrated.search as Bag).recentSearches).toEqual([
      'budget',
      'election',
    ]);
    expect(migrated.preferences).toMatchObject({
      followedTopics: ['Climate', 'AI'],
      mutedSources: ['Daily Noise'],
      pushTopics: ['topic_ai'],
      mutedKeywords: ['celebrity'],
      savedSearches: ['budget'],
    });
    expect(migrated.collections).toEqual({
      lists: [{ id: 'list-1', name: 'Kept', createdAt: '', articleIds: [] }],
      notes: { b1: 'Kept' },
    });
  });

  it('keeps the valid settings next to a damaged one', () => {
    const migrated = toCurrent({
      ...firstRelease(),
      settings: { darkMode: 'light', lastCategory: null, lastScrollIndex: 5 },
    });
    expect(migrated.settings).toEqual({
      darkMode: 'light',
      lastCategory: 'general',
      lastScrollIndex: 5,
      ...NEW_SETTINGS,
    });
    expect(migrated.bookmarks).toEqual(BOOKMARKS);
  });

  it('does not let damage in one slice cost the reader another', () => {
    const migrated = toCurrent({
      ...laterUnversioned(),
      search: null,
      settings: 'broken',
    });
    expect(migrated.bookmarks).toEqual(BOOKMARKS);
    expect(migrated.history).toEqual(HISTORY);
    expect(migrated.preferences).toMatchObject(LATER_PREFERENCES);
    expect(migrated.search).toEqual(searchInitialState);
  });

  it('marks a reader with any stored state as onboarded, damaged or not', () => {
    for (const stored of [
      {},
      { preferences: null },
      { preferences: { onboarded: false } },
      firstRelease(),
      laterUnversioned(),
    ]) {
      expect((toCurrent(stored).preferences as Bag).onboarded).toBe(true);
    }
    expect(
      (
        toVersion2({ ...versionOne(), preferences: { onboarded: false } })
          .preferences as Bag
      ).onboarded,
    ).toBe(true);
  });
});

describe('migrate, as redux-persist calls it', () => {
  // redux-persist hands over the stored state with its own `_persist` entry
  const stored = (state: Bag, version: number) =>
    ({ ...state, _persist: { version, rehydrated: true } } as never);

  it('runs every step over a store without a version', async () => {
    for (const make of [firstRelease, laterUnversioned]) {
      const migrated = (await migrate(
        stored(make(), -1),
        PERSIST_VERSION,
      )) as unknown as Bag;
      expect(migrated).toEqual({
        ...toCurrent(make()),
        _persist: { version: -1, rehydrated: true },
      });
    }
  });

  it('brings the first release forward with nothing lost', async () => {
    const migrated = (await migrate(
      stored(firstRelease(), -1),
      PERSIST_VERSION,
    )) as unknown as Bag;
    expect(migrated.bookmarks).toEqual(BOOKMARKS);
    expect(migrated.history).toEqual(HISTORY);
    expect(migrated.settings).toMatchObject({
      darkMode: 'dark',
      lastCategory: 'technology',
      lastScrollIndex: 7,
      ...NEW_SETTINGS,
    });
    expect(migrated.search).toEqual({
      ...searchInitialState,
      recentSearches: ['budget', 'election'],
    });
    expect(migrated.preferences).toMatchObject(NEW_PREFERENCES);
    expect(migrated.collections).toEqual(EMPTY_COLLECTIONS);
  });

  it('brings a later unversioned store forward with nothing lost', async () => {
    const migrated = (await migrate(
      stored(laterUnversioned(), -1),
      PERSIST_VERSION,
    )) as unknown as Bag;
    expect(migrated.bookmarks).toEqual(BOOKMARKS);
    expect(migrated.history).toEqual(HISTORY);
    expect(migrated.summaries).toEqual(SUMMARIES);
    expect(migrated.offline).toEqual(OFFLINE);
    expect(migrated.settings).toEqual({ ...LATER_SETTINGS, ...NEW_SETTINGS });
    expect(migrated.preferences).toEqual({
      ...LATER_PREFERENCES,
      ...NEW_PREFERENCES,
    });
    expect(migrated.collections).toEqual(EMPTY_COLLECTIONS);
  });

  it('runs only the last step over version 1', async () => {
    const migrated = (await migrate(
      stored(versionOne(), 1),
      PERSIST_VERSION,
    )) as unknown as Bag;
    expect(migrated).toEqual({
      ...toVersion2(versionOne()),
      _persist: { version: 1, rehydrated: true },
    });
    expect(migrated.preferences).toEqual({
      ...LATER_PREFERENCES,
      ...NEW_PREFERENCES,
    });
    expect(migrated.settings).toEqual({ ...LATER_SETTINGS, ...NEW_SETTINGS });
    expect(migrated.collections).toEqual(EMPTY_COLLECTIONS);
    expect(migrated.bookmarks).toEqual(BOOKMARKS);
  });

  it('leaves a store of the current version alone', async () => {
    const current = stored(toVersion2(versionOne()), PERSIST_VERSION);
    expect(await migrate(current, PERSIST_VERSION)).toBe(current);
  });

  it('has nothing to do on a fresh install', async () => {
    expect(await migrate(undefined, PERSIST_VERSION)).toBeUndefined();
  });

  it('repairs a damaged store on the way', async () => {
    const migrated = (await migrate(
      stored({ bookmarks: null, search: 'x', preferences: 7 }, -1),
      PERSIST_VERSION,
    )) as unknown as Bag;
    expect(migrated.bookmarks).toEqual({ savedArticles: [] });
    expect(migrated.search).toEqual(searchInitialState);
    expect(migrated.preferences).toMatchObject({
      followedTopics: [],
      ...NEW_PREFERENCES,
    });
    expect(migrated.collections).toEqual(EMPTY_COLLECTIONS);
  });
});

describe('launching the app over an older stored state', () => {
  const STORAGE_KEY = 'persist:pulse_root';

  type StoreModule = typeof import('../src/store');
  type Storage = {
    getItem(key: string): Promise<string | null>;
    setItem(key: string, value: string): Promise<void>;
  };

  /** The state as redux-persist writes it: each slice a JSON text */
  function serialize(state: Bag, version: number): string {
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(state)) {
      out[key] = JSON.stringify(value);
    }
    out._persist = JSON.stringify({ version, rehydrated: true });
    return JSON.stringify(out);
  }

  function parseStored(raw: string | null): Bag {
    const outer = JSON.parse(raw ?? '{}') as Record<string, string>;
    return Object.fromEntries(
      Object.entries(outer).map(([key, value]) => [key, JSON.parse(value)]),
    );
  }

  /**
   * Start a fresh copy of the store module over the given stored text and
   * wait until it has read it. Storage is seeded before the module loads,
   * as redux-persist starts reading the moment the store is created.
   */
  async function launch(stored: string | null) {
    let loaded: StoreModule | undefined;
    let storage: Storage | undefined;
    // redux-persist arms a five-second rehydration timeout it never clears;
    // un-referenced, it does not keep the test process waiting
    const realSetTimeout = globalThis.setTimeout;
    const timeouts = jest.spyOn(globalThis, 'setTimeout').mockImplementation(((
      ...args: Parameters<typeof setTimeout>
    ) => {
      const timer = realSetTimeout(...args);
      (timer as unknown as { unref?: () => void }).unref?.();
      return timer;
    }) as typeof setTimeout);
    try {
      jest.isolateModules(() => {
        storage = require('@react-native-async-storage/async-storage').default;
        if (stored !== null) {
          storage?.setItem(STORAGE_KEY, stored);
        }
        loaded = require('../src/store');
      });
    } finally {
      timeouts.mockRestore();
    }
    if (!loaded || !storage) {
      throw new Error('The store module did not load');
    }
    const { store, persistor } = loaded;
    for (let i = 0; i < 400 && !persistor.getState().bootstrapped; i++) {
      await pause(5);
    }
    expect(persistor.getState().bootstrapped).toBe(true);
    // Let the start-up listeners (offline copies, notification topics) end
    await pause(40);
    return { store, persistor, storage };
  }

  const pause = (ms: number) =>
    new Promise<void>(resolve => setTimeout(resolve, ms));

  const running: { pause(): void; flush(): Promise<unknown> }[] = [];

  afterEach(async () => {
    for (const persistor of running.splice(0)) {
      await persistor.flush();
      persistor.pause();
    }
    await pause(20);
  });

  it('opens a first-release store with the bookmarks, the new defaults and no stuck search', async () => {
    const { store, persistor } = await launch(serialize(firstRelease(), -1));
    running.push(persistor);
    const state = store.getState();

    // What the reader saved
    expect(state.bookmarks.savedArticles).toEqual(BOOKMARKS.savedArticles);
    expect(state.history.readArticleIds).toEqual(HISTORY.readArticleIds);
    expect(state.history.recentlyViewed).toEqual(HISTORY.recentlyViewed);
    expect(state.settings).toMatchObject({
      darkMode: 'dark',
      lastCategory: 'technology',
      lastScrollIndex: 7,
    });
    expect(state.search.recentSearches).toEqual(['budget', 'election']);

    // No search left running, no results from the last session
    expect(state.search.loading).toBe(false);
    expect(state.search.loadingMore).toBe(false);
    expect(state.search.results).toEqual([]);
    expect(state.search.error).toBeNull();

    // The new fields
    expect(state.settings.dataSaver).toBe(false);
    expect(state.settings.hideRead).toBe(false);
    expect(state.preferences).toMatchObject({
      followedTopics: [],
      mutedSources: [],
      ...NEW_PREFERENCES,
    });
    expect(state.collections).toEqual(EMPTY_COLLECTIONS);

    // Slices the first release never stored start from their defaults
    expect(state.summaries).toEqual({ byUrl: {}, order: [] });
    expect(state.offline.entries).toBeDefined();
    expect(state.news).toBeDefined();
  });

  it('opens a later unversioned store with everything it held', async () => {
    const { store, persistor } = await launch(
      serialize(laterUnversioned(), -1),
    );
    running.push(persistor);
    const state = store.getState();

    expect(state.bookmarks.savedArticles).toEqual(BOOKMARKS.savedArticles);
    expect(state.history).toMatchObject(HISTORY);
    expect(state.settings).toEqual({ ...LATER_SETTINGS, ...NEW_SETTINGS });
    expect(state.preferences).toMatchObject({
      followedTopics: ['Climate change', 'AI'],
      mutedSources: ['Daily Noise'],
      ...NEW_PREFERENCES,
    });
    expect(state.summaries).toEqual(SUMMARIES);
    expect(state.search).toMatchObject({
      loading: false,
      results: [],
      recentSearches: ['budget', 'election'],
    });
    expect(state.collections).toEqual(EMPTY_COLLECTIONS);
  });

  it('opens a version 1 store with everything it held and the new defaults', async () => {
    const { store, persistor } = await launch(serialize(versionOne(), 1));
    running.push(persistor);
    const state = store.getState();

    expect(state.bookmarks.savedArticles).toEqual(BOOKMARKS.savedArticles);
    expect(state.settings).toEqual({ ...LATER_SETTINGS, ...NEW_SETTINGS });
    expect(state.preferences).toMatchObject({
      followedTopics: ['Climate change', 'AI'],
      ...NEW_PREFERENCES,
    });
    expect(state.collections).toEqual(EMPTY_COLLECTIONS);
    expect(state.search.loading).toBe(false);
  });

  it('writes the store back in the current version, without search results', async () => {
    const { persistor, storage } = await launch(
      serialize(firstRelease(), -1),
    );
    running.push(persistor);
    await persistor.flush();

    const written = parseStored(await storage.getItem(STORAGE_KEY));
    expect(written._persist).toMatchObject({ version: PERSIST_VERSION });
    expect(written.bookmarks).toEqual(BOOKMARKS);
    expect(written.search).toEqual({ recentSearches: ['budget', 'election'] });
    expect(written.collections).toEqual(EMPTY_COLLECTIONS);
    expect(written.preferences).toMatchObject(NEW_PREFERENCES);
  });

  it('opens with defaults over stored text that cannot be read', async () => {
    const { store, persistor } = await launch('{"bookmarks": not json');
    running.push(persistor);
    const state = store.getState();
    expect(state.bookmarks.savedArticles).toEqual([]);
    expect(state.search.loading).toBe(false);
    expect(state.collections).toEqual(EMPTY_COLLECTIONS);
  });

  it('shows the first-run step only on a fresh install', async () => {
    const fresh = await launch(null);
    running.push(fresh.persistor);
    expect(fresh.store.getState().preferences.onboarded).toBe(false);
    expect(fresh.store.getState().bookmarks.savedArticles).toEqual([]);
    expect(fresh.store.getState().collections).toEqual(EMPTY_COLLECTIONS);

    const returning = await launch(serialize(firstRelease(), -1));
    running.push(returning.persistor);
    expect(returning.store.getState().preferences.onboarded).toBe(true);
  });
});
