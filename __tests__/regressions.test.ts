/**
 * Behaviour fixed after the first round of tests found it wrong.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  cachedRequest,
  clearStoredCache,
  clearMemoryCache,
} from '../src/api/requestCache';
import { listToMarkdown } from '../src/utils/exportList';
import { hasMutedKeyword } from '../src/utils/personalization';
import { parseBackup, mergeBackup } from '../src/utils/backup';
import { toVersion1, toVersion2 } from '../src/store/migrations';
import collectionsReducer, {
  createList,
  deleteList,
  restoreList,
} from '../src/store/slices/collectionsSlice';
import { aboutTopic, assembleBriefing } from '../src/utils/briefing';

const article = (id: string, url: string) => ({
  id,
  title: 't',
  url,
  source: 'S',
  publishedAt: '2026-01-01T00:00:00Z',
});

describe('exported links', () => {
  it('leaves percent-escapes in a URL as they are', () => {
    const url = 'https://x.test/r?u=https%3A%2F%2Fy.test%2Fa%26b&c=1%2C2';
    expect(listToMarkdown('L', [article('1', url)])).toContain(`](${url})`);
  });

  it('encodes both brackets of a URL', () => {
    expect(
      listToMarkdown('L', [
        article('1', 'https://en.wikipedia.org/wiki/Foo_(bar)'),
      ]),
    ).toContain('](https://en.wikipedia.org/wiki/Foo_%28bar%29)');
  });
});

describe('muted keywords in scripts without spaces', () => {
  it('finds a keyword inside running Japanese text', () => {
    expect(hasMutedKeyword('東京で地震が発生', ['地震'])).toBe(true);
    expect(hasMutedKeyword('東京で会議が開催', ['地震'])).toBe(false);
  });
});

describe('backup repairs', () => {
  const file = (extra: object) =>
    JSON.stringify({ app: 'PulseNews', format: 1, ...extra });
  const saved = (id: string) => ({
    id,
    title: `T ${id}`,
    url: `https://example.test/${id}`,
  });

  it('keeps one of two lists that share an id', () => {
    const parsed = parseBackup(
      file({
        collections: {
          lists: [
            { id: 'l1', name: 'One' },
            { id: 'l1', name: 'Two' },
          ],
        },
      }),
    );
    expect(parsed.ok && parsed.data.collections.lists.map(l => l.name)).toEqual(
      ['One'],
    );
  });

  it('treats article ids as exact, not case-blind', () => {
    const parsed = parseBackup(
      file({
        savedArticles: [saved('Ab'), saved('ab')],
        collections: {
          lists: [{ id: 'l1', name: 'One', articleIds: ['Ab', 'ab'] }],
        },
      }),
    );
    expect(parsed.ok && parsed.data.collections.lists[0].articleIds).toEqual([
      'Ab',
      'ab',
    ]);
  });

  it('drops invalid topics before applying the cap', () => {
    const parsed = parseBackup(
      file({
        followedTopics: [...'abcdefghijklmnopqrst'.split(''), 'valid topic'],
      }),
    );
    expect(parsed.ok && parsed.data.followedTopics).toEqual(['valid topic']);
  });

  it('gives a colliding list a free id however many collide', () => {
    const base = {
      savedArticles: [],
      followedTopics: [],
      mutedSources: [],
      mutedKeywords: [],
      savedSearches: [],
      settings: {},
    };
    const list = (id: string, name: string) => ({
      id,
      name,
      createdAt: '',
      articleIds: [],
    });
    const merged = mergeBackup(
      {
        ...base,
        collections: { lists: [list('l1', 'A'), list('l1-2', 'B')], notes: {} },
      },
      { ...base, collections: { lists: [list('l1', 'C')], notes: {} } },
    );
    const ids = merged.collections.lists.map(l => l.id);
    expect(new Set(ids).size).toBe(3);
  });

  it('says a file without a format is incomplete, not newer', () => {
    const parsed = parseBackup(JSON.stringify({ app: 'PulseNews' }));
    expect(parsed).toEqual({
      ok: false,
      reason: 'This backup file is incomplete.',
    });
  });
});

describe('migrations repair damaged slices', () => {
  it('drops summaries and offline slices of the wrong type', () => {
    const next = toVersion2(
      toVersion1({ summaries: null, offline: 'x', bookmarks: {} }),
    );
    expect('summaries' in next).toBe(false);
    expect('offline' in next).toBe(false);
  });

  it('drops an offline slice whose entries are not a map', () => {
    expect('offline' in toVersion1({ offline: { entries: null } })).toBe(false);
  });

  it('keeps well-formed summaries and offline slices', () => {
    const next = toVersion1({
      summaries: { byUrl: {} },
      offline: { entries: {} },
    });
    expect(next.summaries).toEqual({ byUrl: {} });
    expect(next.offline).toEqual({ entries: {} });
  });

  it('gives a stored list its missing fields and drops a nameless one', () => {
    const next = toVersion2({
      collections: { lists: [{ id: 'a', name: 'A' }, { id: 'b' }] },
    }) as { collections: { lists: unknown[] } };
    expect(next.collections.lists).toEqual([
      { id: 'a', name: 'A', createdAt: '', articleIds: [] },
    ]);
  });
});

describe('request cache under concurrency', () => {
  beforeEach(async () => {
    await clearStoredCache();
  });

  it('indexes every answer written at the same time', async () => {
    await Promise.all(
      ['r1', 'r2', 'r3'].map(key =>
        cachedRequest(key, 1000, async () => key, { persist: true }),
      ),
    );
    const index = JSON.parse(
      (await AsyncStorage.getItem('@pulse_cache_index')) ?? '[]',
    );
    expect([...index].sort()).toEqual(['r1', 'r2', 'r3']);
  });

  it('tells a forced caller of a failure even when it joined another request', async () => {
    let now = 0;
    await cachedRequest('k', 10, async () => 'old', { now: () => now });
    now = 100;
    let fail!: (error: Error) => void;
    const fetcher = () =>
      new Promise<string>((_, reject) => {
        fail = reject;
      });
    const relaxed = cachedRequest('k', 10, fetcher, { now: () => now });
    await Promise.resolve();
    await Promise.resolve();
    const forced = cachedRequest('k', 10, fetcher, {
      now: () => now,
      force: true,
    });
    await Promise.resolve();
    fail(new Error('down'));
    await expect(forced).rejects.toThrow('down');
    await expect(relaxed).resolves.toMatchObject({
      from: 'stale',
      value: 'old',
    });
    clearMemoryCache();
  });
});

describe('restoring a deleted list', () => {
  it('does not bring back a list whose name has been taken since', () => {
    let state = collectionsReducer(undefined, createList('A', 'l1'));
    const removed = state.lists[0];
    state = collectionsReducer(state, deleteList('l1'));
    state = collectionsReducer(state, createList('a', 'l2'));
    state = collectionsReducer(state, restoreList({ list: removed, index: 0 }));
    expect(state.lists.map(l => l.name)).toEqual(['a']);
  });
});

describe('briefing topics', () => {
  it('matches a topic on words, not on letters inside other words', () => {
    expect(aboutTopic({ title: 'Rain delays the final' }, 'AI')).toBe(false);
    expect(aboutTopic({ title: 'AI firms face new rules' }, 'AI')).toBe(true);
    expect(aboutTopic({ title: 'Banks raise rates' }, 'bank')).toBe(true);
    expect(aboutTopic({ title: 'Aid convoy arrives' }, 'AI')).toBe(false);
  });

  it('does not repeat a top story under a topic from another publisher', () => {
    const at = '2026-03-01T10:00:00Z';
    const briefing = assembleBriefing({
      headlines: [
        {
          id: 'h1',
          title: 'Central bank raises interest rates again',
          source: 'Reuters',
          publishedAt: at,
        },
      ],
      topicArticles: [
        {
          id: 't1',
          title: 'Central bank raises interest rates again today',
          source: 'BBC',
          publishedAt: at,
        },
      ],
      topics: ['bank'],
    });
    expect(briefing.storyCount).toBe(1);
    expect(briefing.emptyTopics).toEqual(['bank']);
  });
});
