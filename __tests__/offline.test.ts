import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { configureStore } from '@reduxjs/toolkit';
import rootReducer from '../src/store/rootReducer';
import {
  BACKFILL_PER_LAUNCH,
  offlineListener,
  reconcileOfflineCopies,
  removeAllOfflineCopies,
  saveOfflineCopy,
} from '../src/store/offlineSync';
import {
  addBookmark,
  clearAllBookmarks,
  removeBookmark,
  restoreBookmarks,
} from '../src/store/slices/bookmarksSlice';
import {
  selectOfflineEntries,
  selectOfflineEntry,
  selectOfflineUsage,
} from '../src/store/slices/offlineSlice';
import {
  selectOfflineReading,
  setOfflineReading,
} from '../src/store/slices/settingsSlice';
import { fetchReaderText } from '../src/api/readerService';
import {
  NATIVE_LIMITS,
  WEB_LIMITS,
  formatSize,
  planEviction,
  totalSize,
  type OfflineEntry,
} from '../src/utils/offlineBudget';
import {
  fetchImageAsDataUri,
  readOfflineCopy,
} from '../src/utils/offlineStore';
import { offlineNote, suppliedText } from '../src/components/ArticleBody';
import type { Article } from '../src/types/article';

jest.mock('axios');
jest.mock('../src/api/apiClient', () => ({
  proxyOrigin: () => 'https://proxy.test',
}));
const get = axios.get as jest.Mock;

const TEXT = `${'A full paragraph of the article text for offline reading. '.repeat(
  10,
)}\n\n${'A second paragraph follows it. '.repeat(10)}`.trim();

const article = (n: number, over: Partial<Article> = {}): Article => ({
  id: `a${n}`,
  title: `Story ${n}`,
  description: `Description ${n}`,
  content: `Content ${n}… [+900 chars]`,
  url: `https://news.example.com/story-${n}`,
  imageUrl: null,
  source: 'Example Times',
  author: null,
  publishedAt: '2026-12-01T10:00:00Z',
  category: 'general',
  apiSource: 'gnews',
  ...over,
});

const entry = (
  id: string,
  savedAt: number,
  textChars: number,
  imageChars = 0,
  status: OfflineEntry['status'] = 'full',
): OfflineEntry => ({
  id,
  url: `https://news.example.com/${id}`,
  status,
  textChars,
  imageChars,
  savedAt,
});

function makeStore() {
  return configureStore({
    reducer: rootReducer,
    middleware: getDefault =>
      getDefault().prepend(offlineListener.middleware),
  });
}

/** Let the listener's async work finish */
const settle = async () => {
  for (let i = 0; i < 20; i++) {
    await new Promise<void>(resolve => setImmediate(resolve));
  }
};

const readerAnswers = (text: string = TEXT) =>
  get.mockImplementation(async () => ({ data: { text, truncated: false } }));

beforeEach(async () => {
  get.mockReset();
  await AsyncStorage.clear();
});

describe('planEviction', () => {
  const limits = { maxTotalChars: 1000, maxCopies: 3 };

  it('evicts nothing while everything fits', () => {
    expect(
      planEviction([entry('a', 1, 300), entry('b', 2, 300)], limits),
    ).toEqual([]);
    expect(planEviction([], limits)).toEqual([]);
  });

  it('evicts the copies saved longest ago until the total fits', () => {
    const entries = [
      entry('new', 30, 400),
      entry('old', 10, 400),
      entry('mid', 20, 400),
    ];
    expect(planEviction(entries, limits, 'new')).toEqual(['old']);
    expect(
      planEviction([...entries, entry('newest', 40, 700)], limits, 'newest'),
    ).toEqual(['old', 'mid', 'new']);
  });

  it('counts images toward the total', () => {
    const entries = [entry('old', 1, 100, 600), entry('new', 2, 100, 400)];
    expect(totalSize(entries)).toBe(1200);
    expect(planEviction(entries, limits, 'new')).toEqual(['old']);
  });

  it('enforces the number of copies as well as their size', () => {
    const entries = [1, 2, 3, 4, 5].map(n => entry(`e${n}`, n, 10));
    expect(planEviction(entries, limits, 'e5')).toEqual(['e1', 'e2']);
  });

  it('never evicts the copy just made unless it alone is too big', () => {
    expect(
      planEviction([entry('old', 1, 900), entry('new', 2, 900)], limits, 'new'),
    ).toEqual(['old']);
    // Too big on its own: it goes, and nothing else is sacrificed for it
    expect(
      planEviction([entry('old', 1, 900), entry('new', 2, 1500)], limits, 'new'),
    ).toEqual(['new']);
  });

  it('ignores entries that hold nothing', () => {
    const entries = [
      entry('gone', 1, 0, 0, 'removed'),
      entry('none', 2, 0, 0, 'unavailable'),
      entry('a', 3, 600),
      entry('b', 4, 600),
    ];
    expect(planEviction(entries, limits, 'b')).toEqual(['a']);
  });

  it('gives the same answer whatever the order', () => {
    const entries = [entry('b', 5, 600), entry('a', 5, 600), entry('c', 9, 600)];
    expect(planEviction(entries, limits, 'c')).toEqual(['a', 'b']);
    expect(planEviction([...entries].reverse(), limits, 'c')).toEqual(['a', 'b']);
  });

  it('has smaller limits on the web than on a phone', () => {
    expect(WEB_LIMITS.maxTotalChars).toBeLessThan(NATIVE_LIMITS.maxTotalChars);
    expect(NATIVE_LIMITS.maxTotalChars).toBeLessThan(6 * 1024 * 1024);
  });

  it('formats sizes', () => {
    expect(formatSize(0)).toBe('0 KB');
    expect(formatSize(12)).toBe('1 KB');
    expect(formatSize(340_400)).toBe('340 KB');
    expect(formatSize(1_250_000)).toBe('1.3 MB');
  });
});

describe('fetchReaderText', () => {
  it('asks the reader function for the address and nothing else', async () => {
    readerAnswers();
    const result = await fetchReaderText('https://news.example.com/story');
    expect(result).toEqual({ status: 'ok', text: TEXT, truncated: false });
    expect(get).toHaveBeenCalledWith('https://proxy.test/api/reader', {
      params: { url: 'https://news.example.com/story' },
      timeout: 20000,
    });
  });

  it('reports failures, short text and non-https addresses as unavailable', async () => {
    get.mockRejectedValueOnce(new Error('Network Error'));
    expect(await fetchReaderText('https://news.example.com/1')).toEqual({
      status: 'unavailable',
    });
    get.mockResolvedValueOnce({ data: { text: 'too short' } });
    expect(await fetchReaderText('https://news.example.com/2')).toEqual({
      status: 'unavailable',
    });
    get.mockResolvedValueOnce({ data: '<html>not json</html>' });
    expect(await fetchReaderText('https://news.example.com/3')).toEqual({
      status: 'unavailable',
    });
    get.mockClear();
    expect(await fetchReaderText('http://news.example.com/4')).toEqual({
      status: 'unavailable',
    });
    expect(get).not.toHaveBeenCalled();
  });

  it('asks once for an address that is already being fetched', async () => {
    readerAnswers();
    const [a, b] = await Promise.all([
      fetchReaderText('https://news.example.com/same'),
      fetchReaderText('https://news.example.com/same'),
    ]);
    expect(a).toEqual(b);
    expect(get).toHaveBeenCalledTimes(1);
  });
});

describe('fetchImageAsDataUri', () => {
  const blob = (size: number, type = 'image/jpeg') => ({ size, type });
  const deps = (b: object, ok = true) => ({
    fetch: jest.fn(async () => ({ ok, blob: async () => b })) as any,
    toDataUri: jest.fn(async () => 'data:image/jpeg;base64,AAAA'),
  });

  it('returns the image as a data URI, sending no credentials', async () => {
    const d = deps(blob(1000));
    expect(
      await fetchImageAsDataUri('https://img.example.com/a.jpg', 5000, d),
    ).toBe('data:image/jpeg;base64,AAAA');
    expect(d.fetch).toHaveBeenCalledWith('https://img.example.com/a.jpg', {
      credentials: 'omit',
    });
  });

  it('stores nothing for a missing, insecure, large or non-image file', async () => {
    const good = deps(blob(1000));
    expect(await fetchImageAsDataUri(null, 5000, good)).toBeNull();
    expect(
      await fetchImageAsDataUri('http://img.example.com/a.jpg', 5000, good),
    ).toBeNull();
    expect(good.fetch).not.toHaveBeenCalled();
    expect(
      await fetchImageAsDataUri('https://x.example.com/a', 5000, deps(blob(5001))),
    ).toBeNull();
    expect(
      await fetchImageAsDataUri(
        'https://x.example.com/a',
        5000,
        deps(blob(100, 'text/html')),
      ),
    ).toBeNull();
    expect(
      await fetchImageAsDataUri('https://x.example.com/a', 5000, deps(blob(100), false)),
    ).toBeNull();
    expect(
      await fetchImageAsDataUri('https://x.example.com/a', 5000, {
        fetch: jest.fn(async () => {
          throw new TypeError('Failed to fetch');
        }) as any,
      }),
    ).toBeNull();
  });
});

describe('saving an article for offline reading', () => {
  it('stores the full text on the device when an article is saved', async () => {
    readerAnswers();
    const store = makeStore();
    store.dispatch(addBookmark(article(1)));
    expect(selectOfflineEntry(store.getState(), 'a1')?.status).toBe('saving');
    await settle();

    const saved = selectOfflineEntry(store.getState(), 'a1');
    expect(saved).toMatchObject({
      status: 'full',
      url: 'https://news.example.com/story-1',
      textChars: TEXT.length,
      imageChars: 0,
    });
    expect(await readOfflineCopy('a1')).toEqual({ text: TEXT, image: null });
    expect(selectOfflineUsage(store.getState())).toEqual({
      fullCount: 1,
      chars: TEXT.length,
    });
    // The article text is not in the Redux state, only its size
    expect(JSON.stringify(store.getState().offline)).not.toContain('full paragraph');
  });

  it('keeps the description and says so when the page cannot be read', async () => {
    get.mockRejectedValue(new Error('422'));
    const store = makeStore();
    store.dispatch(addBookmark(article(1)));
    await settle();
    const saved = selectOfflineEntry(store.getState(), 'a1');
    expect(saved).toMatchObject({ status: 'unavailable', textChars: 0 });
    expect((await readOfflineCopy('a1')).text).toBeNull();
    // The article itself is still saved, with its link and description
    expect(store.getState().bookmarks.savedArticles[0]).toMatchObject({
      url: 'https://news.example.com/story-1',
      description: 'Description 1',
    });
    expect(offlineNote(saved, false, 'Example Times')).toMatch(
      /^Full text unavailable/,
    );
  });

  it('deletes the copy when the article is un-saved', async () => {
    readerAnswers();
    const store = makeStore();
    store.dispatch(addBookmark(article(1)));
    store.dispatch(addBookmark(article(2)));
    await settle();
    store.dispatch(removeBookmark('a1'));
    await settle();
    expect(selectOfflineEntry(store.getState(), 'a1')).toBeNull();
    expect((await readOfflineCopy('a1')).text).toBeNull();
    expect((await readOfflineCopy('a2')).text).toBe(TEXT);

    store.dispatch(clearAllBookmarks());
    await settle();
    expect(selectOfflineEntries(store.getState())).toEqual({});
    expect((await readOfflineCopy('a2')).text).toBeNull();
  });

  it('keeps nothing when the article is un-saved while its text is on the way', async () => {
    let release: (value: unknown) => void = () => {};
    get.mockImplementation(
      () => new Promise(resolve => (release = resolve)),
    );
    const store = makeStore();
    store.dispatch(addBookmark(article(1)));
    await settle();
    store.dispatch(removeBookmark('a1'));
    release({ data: { text: TEXT } });
    await settle();
    expect(selectOfflineEntry(store.getState(), 'a1')).toBeNull();
    expect((await readOfflineCopy('a1')).text).toBeNull();
  });

  it('makes the copy again when a removal is undone', async () => {
    readerAnswers();
    const store = makeStore();
    store.dispatch(addBookmark(article(1)));
    await settle();
    const bookmark = store.getState().bookmarks.savedArticles[0];
    store.dispatch(removeBookmark('a1'));
    await settle();
    store.dispatch(restoreBookmarks([{ article: bookmark, index: 0 }]));
    await settle();
    expect(selectOfflineEntry(store.getState(), 'a1')?.status).toBe('full');
    expect((await readOfflineCopy('a1')).text).toBe(TEXT);
  });

  it('asks for nothing when offline reading is turned off', async () => {
    readerAnswers();
    const store = makeStore();
    expect(selectOfflineReading(store.getState())).toBe(true);
    store.dispatch(setOfflineReading(false));
    store.dispatch(addBookmark(article(1)));
    await settle();
    expect(get).not.toHaveBeenCalled();
    expect(selectOfflineEntry(store.getState(), 'a1')).toBeNull();
  });

  it('evicts the oldest copies when the budget is exceeded', async () => {
    readerAnswers();
    const store = makeStore();
    const limits = {
      maxTotalChars: TEXT.length * 2 + 10,
      maxCopies: 10,
      maxImageBytes: 0,
    };
    for (const n of [1, 2, 3]) {
      store.dispatch(setOfflineReading(false)); // keep the listener out of it
      store.dispatch(addBookmark(article(n)));
      await store.dispatch(saveOfflineCopy(article(n), limits) as any);
      await new Promise<void>(resolve => setTimeout(resolve, 2));
    }
    const entries = selectOfflineEntries(store.getState());
    expect(entries.a1).toMatchObject({ status: 'removed', textChars: 0 });
    expect(entries.a2.status).toBe('full');
    expect(entries.a3.status).toBe('full');
    expect((await readOfflineCopy('a1')).text).toBeNull();
    expect((await readOfflineCopy('a3')).text).toBe(TEXT);
    // The evicted article is still saved
    expect(store.getState().bookmarks.savedArticles).toHaveLength(3);
    expect(offlineNote(entries.a1, false, 'Example Times')).toMatch(/removed/);
  });

  it('removes every copy on request and keeps the articles saved', async () => {
    readerAnswers();
    const store = makeStore();
    store.dispatch(addBookmark(article(1)));
    await settle();
    await store.dispatch(removeAllOfflineCopies() as any);
    expect(selectOfflineUsage(store.getState())).toEqual({ fullCount: 0, chars: 0 });
    expect((await readOfflineCopy('a1')).text).toBeNull();
    expect(store.getState().bookmarks.savedArticles).toHaveLength(1);
  });
});

describe('reconcileOfflineCopies (app start)', () => {
  it('copies saved articles that have none, a few per launch', async () => {
    readerAnswers();
    const store = makeStore();
    store.dispatch(setOfflineReading(false));
    for (let n = 1; n <= BACKFILL_PER_LAUNCH + 2; n++) {
      store.dispatch(addBookmark(article(n)));
    }
    store.dispatch(setOfflineReading(true));
    await store.dispatch(reconcileOfflineCopies() as any);
    expect(get).toHaveBeenCalledTimes(BACKFILL_PER_LAUNCH);
    expect(selectOfflineUsage(store.getState()).fullCount).toBe(BACKFILL_PER_LAUNCH);
  });

  it('does not fetch removed or unavailable copies again', async () => {
    get.mockRejectedValue(new Error('down'));
    const store = makeStore();
    store.dispatch(addBookmark(article(1)));
    await settle();
    get.mockClear();
    await store.dispatch(reconcileOfflineCopies() as any);
    expect(get).not.toHaveBeenCalled();
  });

  it('deletes copies whose article is no longer saved', async () => {
    readerAnswers();
    const store = makeStore();
    store.dispatch(addBookmark(article(1)));
    await settle();
    // A second store that has the entry but not the bookmark
    const orphaned = configureStore({
      reducer: rootReducer,
      preloadedState: {
        ...store.getState(),
        bookmarks: { savedArticles: [] },
      },
    });
    await orphaned.dispatch(reconcileOfflineCopies() as any);
    expect(selectOfflineEntries(orphaned.getState())).toEqual({});
    expect((await readOfflineCopy('a1')).text).toBeNull();
  });
});

describe('article body text', () => {
  it('drops the service’s truncation marker from supplied text', () => {
    expect(suppliedText(article(1))).toBe('Content 1…');
    expect(suppliedText({ content: '', description: 'Only this' })).toBe('Only this');
    expect(suppliedText({ content: '', description: '' })).toBe(
      'No content available.',
    );
  });

  it('notes where the offline text came from', () => {
    expect(offlineNote(null, false, 'X')).toBeNull();
    expect(offlineNote(entry('a', 1, 500), true, 'Example Times')).toMatch(
      /Text from Example Times; the original is linked below/,
    );
    expect(offlineNote(entry('a', 1, 0, 0, 'saving'), false, 'X')).toMatch(/Saving/);
  });
});
