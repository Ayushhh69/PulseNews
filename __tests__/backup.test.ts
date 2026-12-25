/**
 * Backup: writing everything the reader has made as one JSON text, reading
 * such a text back without trusting it, and merging it into what is here.
 */
import {
  BACKUP_FORMAT,
  MAX_BACKUP_ARTICLES,
  buildBackup,
  mergeBackup,
  parseBackup,
  type BackupData,
} from '../src/utils/backup';
import {
  MAX_LISTS,
  MAX_LIST_NAME,
  MAX_NOTE_LENGTH,
  type Collection,
} from '../src/store/slices/collectionsSlice';
import {
  DEFAULT_BRIEFING_TIME,
  MAX_MUTED_KEYWORDS,
  MAX_SAVED_SEARCHES,
} from '../src/store/slices/preferencesSlice';
import { MAX_TOPICS, MAX_TOPIC_LENGTH } from '../src/utils/personalization';
import type { BookmarkedArticle } from '../src/types/article';

const saved = (
  id: string,
  overrides: Partial<BookmarkedArticle> = {},
): BookmarkedArticle => ({
  id,
  title: `Title ${id}`,
  description: `Description ${id}`,
  content: `Content ${id}`,
  url: `https://example.test/${id}`,
  imageUrl: `https://example.test/${id}.jpg`,
  source: `Source ${id}`,
  author: `Author ${id}`,
  publishedAt: '2026-01-02T10:00:00Z',
  category: 'technology',
  apiSource: 'newsapi',
  bookmarkedAt: '2026-01-03T08:00:00.000Z',
  ...overrides,
});

const list = (
  id: string,
  name: string,
  articleIds: string[] = [],
): Collection => ({
  id,
  name,
  createdAt: '2026-01-04T09:00:00.000Z',
  articleIds,
});

/** An address that would run script if it were ever opened */
const SCRIPT_URL = ['javascript', 'alert(1)'].join(':');

const EMPTY: BackupData = {
  savedArticles: [],
  collections: { lists: [], notes: {} },
  followedTopics: [],
  mutedSources: [],
  mutedKeywords: [],
  savedSearches: [],
  briefingTime: DEFAULT_BRIEFING_TIME,
  settings: {},
};

const data = (overrides: Partial<BackupData> = {}): BackupData => ({
  ...EMPTY,
  ...overrides,
});

const FULL: BackupData = {
  savedArticles: [saved('a1'), saved('a2', { imageUrl: null, author: null })],
  collections: {
    lists: [list('l1', 'Long reads', ['a2', 'a1']), list('l2', 'Empty')],
    notes: { a1: 'Read this twice\nthen share it' },
  },
  followedTopics: ['Climate change', 'AI'],
  mutedSources: ['Daily Noise'],
  mutedKeywords: ['celebrity', 'royal family'],
  savedSearches: ['budget 2026', 'election'],
  briefingTime: '18:00',
  settings: {
    darkMode: 'dark',
    textSize: 'large',
    country: 'de',
    language: 'de',
  },
};

/** A backup file as text, with whatever fields are given */
const file = (fields: Record<string, unknown>): string =>
  JSON.stringify({ app: 'PulseNews', format: BACKUP_FORMAT, ...fields });

/** Parse, failing the test when the text is refused */
function read(text: string): BackupData {
  const parsed = parseBackup(text);
  if (!parsed.ok) {
    throw new Error(`Backup refused: ${parsed.reason}`);
  }
  return parsed.data;
}

describe('buildBackup', () => {
  it('writes JSON naming the app, the format and the time', () => {
    const text = buildBackup(FULL, new Date('2026-03-01T12:00:00Z'));
    const raw = JSON.parse(text);
    expect(raw.app).toBe('PulseNews');
    expect(raw.format).toBe(BACKUP_FORMAT);
    expect(raw.exportedAt).toBe('2026-03-01T12:00:00.000Z');
    expect(raw.savedArticles).toHaveLength(2);
    expect(raw.followedTopics).toEqual(['Climate change', 'AI']);
  });

  it('is indented, so the reader can look into the file', () => {
    expect(buildBackup(EMPTY)).toContain('\n  "app": "PulseNews"');
  });

  it('stamps the present time when none is given', () => {
    const before = Date.now();
    const raw = JSON.parse(buildBackup(EMPTY));
    expect(Date.parse(raw.exportedAt)).toBeGreaterThanOrEqual(before);
    expect(Date.parse(raw.exportedAt)).toBeLessThanOrEqual(Date.now());
  });
});

describe('parseBackup: a backup the app wrote', () => {
  it('reads back exactly what was written', () => {
    const parsed = parseBackup(
      buildBackup(FULL, new Date('2026-03-01T12:00:00Z')),
    );
    expect(parsed).toEqual({
      ok: true,
      exportedAt: '2026-03-01T12:00:00.000Z',
      data: FULL,
    });
  });

  it('reads back an empty backup', () => {
    expect(read(buildBackup(EMPTY))).toEqual(EMPTY);
  });

  it('survives a second round trip unchanged', () => {
    const once = read(buildBackup(FULL));
    expect(read(buildBackup(once))).toEqual(FULL);
  });

  it('accepts a file holding nothing but the app and format', () => {
    const parsed = parseBackup(file({}));
    // No briefing time in the file: none in the data, so a merge keeps
    // the reader's own
    const rest: Partial<BackupData> = { ...EMPTY };
    delete rest.briefingTime;
    expect(parsed).toEqual({ ok: true, exportedAt: '', data: rest });
  });
});

describe('parseBackup: files it refuses', () => {
  it('refuses text that is not JSON', () => {
    for (const text of ['', 'hello', '{"app": "PulseNews"', '<html></html>']) {
      const parsed = parseBackup(text);
      expect(parsed.ok).toBe(false);
      expect(parsed).toHaveProperty('reason');
      expect((parsed as { reason: string }).reason).toMatch(/not JSON/);
    }
  });

  it('refuses JSON that is not a PulseNews backup', () => {
    for (const text of [
      'null',
      '42',
      '"PulseNews"',
      '[]',
      '[{"app":"PulseNews","format":1}]',
      '{}',
      '{"format":1}',
      '{"app":"OtherReader","format":1,"savedArticles":[]}',
      '{"app":"pulsenews","format":1}',
    ]) {
      const parsed = parseBackup(text);
      expect(parsed.ok).toBe(false);
      expect((parsed as { reason: string }).reason).toMatch(
        /not a PulseNews backup/,
      );
    }
  });

  it('refuses a backup in a newer format', () => {
    const parsed = parseBackup(
      JSON.stringify({ app: 'PulseNews', format: BACKUP_FORMAT + 1 }),
    );
    expect(parsed.ok).toBe(false);
    expect((parsed as { reason: string }).reason).toMatch(/newer version/);
  });

  it('refuses a backup with no readable format number', () => {
    for (const format of [undefined, null, '1', [1]]) {
      expect(
        parseBackup(JSON.stringify({ app: 'PulseNews', format })).ok,
      ).toBe(false);
    }
  });

  it('gives a reason a reader can be shown', () => {
    for (const text of ['nope', '{}', '{"app":"PulseNews","format":99}']) {
      const parsed = parseBackup(text) as { ok: false; reason: string };
      expect(parsed.reason.length).toBeGreaterThan(10);
    }
  });
});

describe('parseBackup: saved articles', () => {
  it('drops entries without an id, a title or a web address', () => {
    const backup = read(
      file({
        savedArticles: [
          saved('good'),
          { ...saved('no-id'), id: undefined },
          { ...saved('empty-id'), id: '' },
          { ...saved('number-id'), id: 7 },
          { ...saved('no-title'), title: undefined },
          { ...saved('blank-title'), title: '   ' },
          { ...saved('no-url'), url: undefined },
          { ...saved('number-url'), url: 12 },
          null,
          'text',
          42,
          ['a'],
        ],
      }),
    );
    expect(backup.savedArticles.map(a => a.id)).toEqual(['good']);
  });

  it('drops entries whose address is not http or https', () => {
    const backup = read(
      file({
        savedArticles: [
          saved('js', { url: SCRIPT_URL }),
          saved('data', { url: 'data:text/html,<script>alert(1)</script>' }),
          saved('file', { url: 'file:///etc/passwd' }),
          saved('ftp', { url: 'ftp://example.test/a' }),
          saved('relative', { url: '/news/story' }),
          saved('words', { url: 'not a url' }),
          saved('empty', { url: '' }),
          saved('http', { url: 'http://example.test/plain' }),
          saved('https', { url: 'https://example.test/secure' }),
        ],
      }),
    );
    expect(backup.savedArticles.map(a => a.id)).toEqual(['http', 'https']);
  });

  it('drops an image address that is not http or https, keeping the article', () => {
    const backup = read(
      file({
        savedArticles: [
          saved('a', { imageUrl: SCRIPT_URL }),
          saved('b', { imageUrl: 'data:image/png;base64,AAAA' }),
          { ...saved('c'), imageUrl: 5 },
          saved('d'),
        ],
      }),
    );
    expect(backup.savedArticles.map(a => a.imageUrl)).toEqual([
      null,
      null,
      null,
      'https://example.test/d.jpg',
    ]);
  });

  it('keeps the first of two articles with the same id', () => {
    const backup = read(
      file({
        savedArticles: [
          saved('a', { title: 'First' }),
          saved('b'),
          saved('a', { title: 'Second' }),
        ],
      }),
    );
    expect(backup.savedArticles.map(a => a.title)).toEqual(['First', 'Title b']);
  });

  it('keeps no more than the most articles a backup may hold', () => {
    const many = Array.from({ length: MAX_BACKUP_ARTICLES + 25 }, (_, i) =>
      saved(`a${i}`),
    );
    const backup = read(file({ savedArticles: many }));
    expect(backup.savedArticles).toHaveLength(MAX_BACKUP_ARTICLES);
    expect(backup.savedArticles[0].id).toBe('a0');
    expect(backup.savedArticles[MAX_BACKUP_ARTICLES - 1].id).toBe(
      `a${MAX_BACKUP_ARTICLES - 1}`,
    );
  });

  it('counts only usable articles towards that limit', () => {
    const broken = Array.from({ length: 30 }, (_, i) =>
      saved(`bad${i}`, { url: SCRIPT_URL }),
    );
    const good = Array.from({ length: MAX_BACKUP_ARTICLES }, (_, i) =>
      saved(`a${i}`),
    );
    const backup = read(file({ savedArticles: [...broken, ...good] }));
    expect(backup.savedArticles).toHaveLength(MAX_BACKUP_ARTICLES);
  });

  it('fills in what an article is missing', () => {
    const backup = read(
      file({
        savedArticles: [
          { id: 'bare', title: '  Bare article  ', url: 'https://example.test/bare' },
        ],
      }),
    );
    expect(backup.savedArticles).toEqual([
      {
        id: 'bare',
        title: 'Bare article',
        description: '',
        content: '',
        url: 'https://example.test/bare',
        imageUrl: null,
        source: 'Unknown',
        author: null,
        publishedAt: '',
        category: 'general',
        apiSource: 'gnews',
        bookmarkedAt: '1970-01-01T00:00:00.000Z',
      },
    ]);
  });

  it('replaces fields of the wrong type with their defaults', () => {
    const backup = read(
      file({
        savedArticles: [
          {
            id: 'odd',
            title: 'Odd',
            url: 'https://example.test/odd',
            description: { text: 'x' },
            content: 12,
            source: '',
            author: 7,
            publishedAt: 1767261600000,
            category: null,
            apiSource: 'somewhere-else',
            bookmarkedAt: false,
          },
        ],
      }),
    );
    expect(backup.savedArticles[0]).toMatchObject({
      description: '',
      content: '',
      source: 'Unknown',
      author: null,
      publishedAt: '',
      category: 'general',
      apiSource: 'gnews',
      bookmarkedAt: '1970-01-01T00:00:00.000Z',
    });
  });

  it('cuts overlong text', () => {
    const backup = read(
      file({
        savedArticles: [
          saved('big', {
            title: 't'.repeat(5000),
            description: 'd'.repeat(50000),
            content: 'c'.repeat(50000),
            source: 's'.repeat(5000),
            author: 'a'.repeat(5000),
            category: 'k'.repeat(500),
          }),
        ],
      }),
    );
    const [article] = backup.savedArticles;
    expect(article.title.length).toBeLessThanOrEqual(500);
    expect(article.description.length).toBeLessThanOrEqual(2000);
    expect(article.content.length).toBeLessThanOrEqual(4000);
    expect(article.source.length).toBeLessThanOrEqual(200);
    expect(article.author?.length).toBeLessThanOrEqual(200);
    expect(article.category.length).toBeLessThanOrEqual(40);
  });

  it('drops fields the app does not know', () => {
    const backup = read(
      file({
        savedArticles: [{ ...saved('a'), extra: 'x', html: '<b>' }],
      }),
    );
    expect(Object.keys(backup.savedArticles[0]).sort()).toEqual(
      Object.keys(saved('a')).sort(),
    );
  });

  it('treats a list of saved articles of the wrong type as none', () => {
    for (const savedArticles of [null, 'all', 5, { a: saved('a') }]) {
      expect(read(file({ savedArticles })).savedArticles).toEqual([]);
    }
  });
});

describe('parseBackup: lists and notes', () => {
  const articles = [saved('a1'), saved('a2'), saved('a3')];

  it('drops list entries for articles the backup does not hold', () => {
    const backup = read(
      file({
        savedArticles: articles,
        collections: {
          lists: [list('l1', 'Mixed', ['a3', 'ghost', 'a1', 'another-ghost'])],
        },
      }),
    );
    expect(backup.collections.lists[0].articleIds).toEqual(['a3', 'a1']);
  });

  it('drops list entries for articles that were themselves dropped', () => {
    const backup = read(
      file({
        savedArticles: [saved('ok'), saved('bad', { url: SCRIPT_URL })],
        collections: {
          lists: [list('l1', 'Mixed', ['bad', 'ok'])],
          notes: { bad: 'note on a dropped article', ok: 'kept' },
        },
      }),
    );
    expect(backup.collections.lists[0].articleIds).toEqual(['ok']);
    expect(backup.collections.notes).toEqual({ ok: 'kept' });
  });

  it('keeps an article once in a list, and skips ids that are not text', () => {
    const backup = read(
      file({
        savedArticles: articles,
        collections: {
          lists: [
            { ...list('l1', 'Repeats'), articleIds: ['a1', 'a2', 'a1', 7, null, 'a2'] },
            { ...list('l2', 'No ids'), articleIds: 'a1' },
            { id: 'l3', name: 'Missing ids' },
          ],
        },
      }),
    );
    expect(backup.collections.lists.map(l => l.articleIds)).toEqual([
      ['a1', 'a2'],
      [],
      [],
    ]);
  });

  it('tidies list names and cuts them to the longest allowed', () => {
    const backup = read(
      file({
        collections: {
          lists: [
            list('l1', '  Long    reads  '),
            list('l2', 'n'.repeat(MAX_LIST_NAME + 40)),
          ],
        },
      }),
    );
    expect(backup.collections.lists.map(l => l.name)).toEqual([
      'Long reads',
      'n'.repeat(MAX_LIST_NAME),
    ]);
  });

  it('drops lists without a name or an id, and repeats of a name in any case', () => {
    const backup = read(
      file({
        collections: {
          lists: [
            list('l1', 'Weekend'),
            list('l2', 'WEEKEND'),
            list('l3', '  weekend '),
            list('', 'No id'),
            list('l5', '   '),
            { id: 5, name: 'Numeric id' },
            { id: 'l7', name: 9 },
            null,
            'text',
            list('l8', 'Other'),
          ],
        },
      }),
    );
    expect(backup.collections.lists.map(l => [l.id, l.name])).toEqual([
      ['l1', 'Weekend'],
      ['l8', 'Other'],
    ]);
  });

  it('keeps no more lists than the app allows', () => {
    const lists = Array.from({ length: MAX_LISTS + 10 }, (_, i) =>
      list(`l${i}`, `List ${i}`),
    );
    const backup = read(file({ collections: { lists } }));
    expect(backup.collections.lists).toHaveLength(MAX_LISTS);
    expect(backup.collections.lists[0].name).toBe('List 0');
  });

  it('gives a list without a creation time the earliest one', () => {
    const backup = read(
      file({ collections: { lists: [{ id: 'l1', name: 'Old' }] } }),
    );
    expect(backup.collections.lists).toEqual([
      {
        id: 'l1',
        name: 'Old',
        createdAt: '1970-01-01T00:00:00.000Z',
        articleIds: [],
      },
    ]);
  });

  it('keeps notes only for saved articles, and only notes that say something', () => {
    const backup = read(
      file({
        savedArticles: articles,
        collections: {
          notes: {
            a1: 'A real note',
            a2: '   ',
            a3: 42,
            ghost: 'For an article that is not here',
          },
        },
      }),
    );
    expect(backup.collections.notes).toEqual({ a1: 'A real note' });
  });

  it('cuts a note to the longest allowed', () => {
    const backup = read(
      file({
        savedArticles: articles,
        collections: { notes: { a1: 'n'.repeat(MAX_NOTE_LENGTH * 2) } },
      }),
    );
    expect(backup.collections.notes.a1).toHaveLength(MAX_NOTE_LENGTH);
  });

  it('treats collections of the wrong shape as none', () => {
    for (const collections of [
      null,
      'lists',
      [],
      { lists: 'none', notes: ['a note'] },
      { lists: { l1: list('l1', 'Keyed') }, notes: null },
    ]) {
      expect(
        read(file({ savedArticles: articles, collections })).collections,
      ).toEqual({ lists: [], notes: {} });
    }
  });
});

describe('parseBackup: settings', () => {
  it('keeps the settings it knows', () => {
    expect(
      read(
        file({
          settings: {
            darkMode: 'light',
            textSize: 'larger',
            country: 'jp',
            language: 'ja',
          },
        }),
      ).settings,
    ).toEqual({
      darkMode: 'light',
      textSize: 'larger',
      country: 'jp',
      language: 'ja',
    });
  });

  it('ignores values the app does not offer', () => {
    expect(
      read(
        file({
          settings: {
            darkMode: 'sepia',
            textSize: 'enormous',
            country: 44,
            language: ['en'],
          },
        }),
      ).settings,
    ).toEqual({});
  });

  it('ignores values of the wrong type and settings it does not know', () => {
    expect(
      read(
        file({
          settings: {
            darkMode: true,
            textSize: 2,
            country: null,
            language: {},
            aiSummaries: false,
            lastScrollIndex: 99,
            anything: 'else',
          },
        }),
      ).settings,
    ).toEqual({});
  });

  it('keeps the valid settings next to invalid ones', () => {
    expect(
      read(file({ settings: { darkMode: 'dark', textSize: 'huge' } })).settings,
    ).toEqual({ darkMode: 'dark' });
  });

  it('treats settings of the wrong shape as none', () => {
    for (const settings of [null, 'dark', 3, ['dark']]) {
      expect(read(file({ settings })).settings).toEqual({});
    }
  });
});

describe('parseBackup: topics, mutes, searches and the briefing time', () => {
  it('tidies topics: quotes off, single spaces, trimmed', () => {
    expect(
      read(
        file({ followedTopics: ['  Climate   "change" ', '“AI”', 'bitcoin'] }),
      ).followedTopics,
    ).toEqual(['Climate change', 'AI', 'bitcoin']);
  });

  it('drops repeats in any case, entries too short and entries that are not text', () => {
    expect(
      read(
        file({
          followedTopics: ['Climate', 'climate', 'CLIMATE', 'x', '', '  ', 5, null, ['ai'], 'AI'],
        }),
      ).followedTopics,
    ).toEqual(['Climate', 'AI']);
  });

  it('cuts a topic to the longest allowed', () => {
    const [topic] = read(file({ followedTopics: ['t'.repeat(300)] }))
      .followedTopics;
    expect(topic).toHaveLength(MAX_TOPIC_LENGTH);
  });

  it('keeps no more topics than the app allows', () => {
    const topics = Array.from({ length: MAX_TOPICS + 15 }, (_, i) => `topic ${i}`);
    const backup = read(file({ followedTopics: topics }));
    expect(backup.followedTopics).toEqual(topics.slice(0, MAX_TOPICS));
  });

  it('treats muted keywords like topics, with their own limit', () => {
    const keywords = Array.from(
      { length: MAX_MUTED_KEYWORDS + 15 },
      (_, i) => `keyword ${i}`,
    );
    expect(read(file({ mutedKeywords: keywords })).mutedKeywords).toEqual(
      keywords.slice(0, MAX_MUTED_KEYWORDS),
    );
    expect(
      read(file({ mutedKeywords: ['  Royal   "family" ', 'royal family', 'x', 3] }))
        .mutedKeywords,
    ).toEqual(['Royal family']);
  });

  it('trims muted publishers and drops repeats and empty entries', () => {
    expect(
      read(
        file({
          mutedSources: ['  Daily Noise ', 'daily noise', '', '   ', 9, 'The Other'],
        }),
      ).mutedSources,
    ).toEqual(['Daily Noise', 'The Other']);
  });

  it('caps muted publishers and the length of each name', () => {
    const many = Array.from({ length: 260 }, (_, i) => `Publisher ${i}`);
    const backup = read(
      file({ mutedSources: ['p'.repeat(900), ...many] }),
    );
    expect(backup.mutedSources).toHaveLength(200);
    expect(backup.mutedSources[0]).toHaveLength(200);
  });

  it('tidies saved searches, drops repeats and keeps within the limit', () => {
    expect(
      read(
        file({
          savedSearches: ['  budget   2026 ', 'Budget 2026', '', 4, 'election'],
        }),
      ).savedSearches,
    ).toEqual(['budget 2026', 'election']);

    const many = Array.from(
      { length: MAX_SAVED_SEARCHES + 9 },
      (_, i) => `search ${i}`,
    );
    expect(read(file({ savedSearches: many })).savedSearches).toEqual(
      many.slice(0, MAX_SAVED_SEARCHES),
    );
    expect(
      read(file({ savedSearches: ['q'.repeat(900)] })).savedSearches[0],
    ).toHaveLength(200);
  });

  it('treats lists of the wrong type as empty', () => {
    const backup = read(
      file({
        followedTopics: 'climate',
        mutedSources: { a: 'Daily Noise' },
        mutedKeywords: null,
        savedSearches: 12,
      }),
    );
    expect(backup.followedTopics).toEqual([]);
    expect(backup.mutedSources).toEqual([]);
    expect(backup.mutedKeywords).toEqual([]);
    expect(backup.savedSearches).toEqual([]);
  });

  it('keeps a valid briefing time', () => {
    expect(read(file({ briefingTime: '21:00' })).briefingTime).toBe('21:00');
    expect(read(file({ briefingTime: '00:05' })).briefingTime).toBe('00:05');
  });

  it('holds no briefing time when the stored one is not a time', () => {
    for (const briefingTime of ['25:00', '7:00', 'morning', '', 700, null]) {
      expect(read(file({ briefingTime })).briefingTime).toBeUndefined();
    }
  });

  it('a backup without a briefing time leaves the reader’s own in a merge', () => {
    const parsed = parseBackup(file({}));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(
        mergeBackup(data({ briefingTime: '21:00' }), parsed.data).briefingTime,
      ).toBe('21:00');
    }
  });

  it('reads the time the backup was made, or nothing', () => {
    const made = parseBackup(file({ exportedAt: '2026-03-01T12:00:00.000Z' }));
    expect(made.ok && made.exportedAt).toBe('2026-03-01T12:00:00.000Z');
    const odd = parseBackup(file({ exportedAt: 12345 }));
    expect(odd.ok && odd.exportedAt).toBe('');
  });
});

describe('mergeBackup', () => {
  it('gives back what is here when the backup is empty', () => {
    expect(mergeBackup(FULL, EMPTY)).toEqual({
      ...FULL,
      briefingTime: EMPTY.briefingTime,
    });
  });

  it('gives back the backup when nothing is here', () => {
    expect(mergeBackup(EMPTY, FULL)).toEqual(FULL);
  });

  it('keeps every local saved article first and adds the new ones after', () => {
    const merged = mergeBackup(
      data({ savedArticles: [saved('a1'), saved('a2')] }),
      data({ savedArticles: [saved('b1'), saved('a2'), saved('b2')] }),
    );
    expect(merged.savedArticles.map(a => a.id)).toEqual([
      'a1',
      'a2',
      'b1',
      'b2',
    ]);
  });

  it('keeps the local copy of an article both sides hold', () => {
    const merged = mergeBackup(
      data({ savedArticles: [saved('a1', { title: 'Local title' })] }),
      data({ savedArticles: [saved('a1', { title: 'Backup title' })] }),
    );
    expect(merged.savedArticles).toEqual([saved('a1', { title: 'Local title' })]);
  });

  it('never drops a local article to make room for one from the backup', () => {
    const local = Array.from({ length: MAX_BACKUP_ARTICLES - 2 }, (_, i) =>
      saved(`local${i}`),
    );
    const incoming = Array.from({ length: 10 }, (_, i) => saved(`new${i}`));
    const merged = mergeBackup(
      data({ savedArticles: local }),
      data({
        savedArticles: incoming,
        collections: {
          lists: [list('l1', 'Incoming', incoming.map(a => a.id))],
          notes: { new0: 'fits', new9: 'does not fit' },
        },
      }),
    );
    expect(merged.savedArticles).toHaveLength(MAX_BACKUP_ARTICLES);
    expect(merged.savedArticles.slice(0, local.length)).toEqual(local);
    expect(merged.savedArticles.slice(-2).map(a => a.id)).toEqual([
      'new0',
      'new1',
    ]);
    // What did not fit is not left dangling in a list or a note
    expect(merged.collections.lists[0].articleIds).toEqual(['new0', 'new1']);
    expect(merged.collections.notes).toEqual({ new0: 'fits' });
  });

  it('keeps local lists as they are and adds the backup’s new lists after them', () => {
    const merged = mergeBackup(
      data({
        savedArticles: [saved('a1')],
        collections: { lists: [list('l1', 'Mine', ['a1'])], notes: {} },
      }),
      data({
        savedArticles: [saved('b1')],
        collections: { lists: [list('l2', 'Theirs', ['b1'])], notes: {} },
      }),
    );
    expect(merged.collections.lists).toEqual([
      list('l1', 'Mine', ['a1']),
      list('l2', 'Theirs', ['b1']),
    ]);
  });

  it('joins lists with the same name in any case, local entries first', () => {
    const merged = mergeBackup(
      data({
        savedArticles: [saved('a1'), saved('a2')],
        collections: {
          lists: [list('local-id', 'Long Reads', ['a2', 'a1'])],
          notes: {},
        },
      }),
      data({
        savedArticles: [saved('a1'), saved('b1'), saved('b2')],
        collections: {
          lists: [list('backup-id', 'long reads', ['b2', 'a1', 'b1'])],
          notes: {},
        },
      }),
    );
    expect(merged.collections.lists).toHaveLength(1);
    expect(merged.collections.lists[0]).toEqual({
      ...list('local-id', 'Long Reads'),
      articleIds: ['a2', 'a1', 'b2', 'b1'],
    });
  });

  it('gives an added list a different id when a local list already has its id', () => {
    const merged = mergeBackup(
      data({ collections: { lists: [list('same', 'Mine')], notes: {} } }),
      data({
        savedArticles: [saved('b1')],
        collections: { lists: [list('same', 'Theirs', ['b1'])], notes: {} },
      }),
    );
    const ids = merged.collections.lists.map(l => l.id);
    expect(merged.collections.lists.map(l => l.name)).toEqual([
      'Mine',
      'Theirs',
    ]);
    expect(ids[0]).toBe('same');
    expect(ids[1]).not.toBe('same');
    expect(new Set(ids).size).toBe(2);
    expect(merged.collections.lists[1].articleIds).toEqual(['b1']);
  });

  it('adds no list beyond the most the app allows', () => {
    const local = Array.from({ length: MAX_LISTS - 1 }, (_, i) =>
      list(`l${i}`, `Local ${i}`),
    );
    const merged = mergeBackup(
      data({ collections: { lists: local, notes: {} } }),
      data({
        collections: {
          lists: [list('n1', 'New one'), list('n2', 'New two')],
          notes: {},
        },
      }),
    );
    expect(merged.collections.lists).toHaveLength(MAX_LISTS);
    expect(merged.collections.lists.slice(0, local.length)).toEqual(local);
    expect(merged.collections.lists[MAX_LISTS - 1].name).toBe('New one');
  });

  it('lets a note written here win over the backup’s, and adds the other notes', () => {
    const merged = mergeBackup(
      data({
        savedArticles: [saved('a1'), saved('a2')],
        collections: { lists: [], notes: { a1: 'My note' } },
      }),
      data({
        savedArticles: [saved('a1'), saved('a2'), saved('b1')],
        collections: {
          lists: [],
          notes: { a1: 'Backup note', a2: 'Only in backup', b1: 'On a new one' },
        },
      }),
    );
    expect(merged.collections.notes).toEqual({
      a1: 'My note',
      a2: 'Only in backup',
      b1: 'On a new one',
    });
  });

  it('combines topics, mutes and searches without repeats, local first', () => {
    const merged = mergeBackup(
      data({
        followedTopics: ['Climate', 'AI'],
        mutedSources: ['Daily Noise'],
        mutedKeywords: ['celebrity'],
        savedSearches: ['budget'],
      }),
      data({
        followedTopics: ['ai', 'Space'],
        mutedSources: ['daily noise', 'Other Paper'],
        mutedKeywords: ['Celebrity', 'royal'],
        savedSearches: ['BUDGET', 'election'],
      }),
    );
    expect(merged.followedTopics).toEqual(['Climate', 'AI', 'Space']);
    expect(merged.mutedSources).toEqual(['Daily Noise', 'Other Paper']);
    expect(merged.mutedKeywords).toEqual(['celebrity', 'royal']);
    expect(merged.savedSearches).toEqual(['budget', 'election']);
  });

  it('keeps the combined lists within the app’s limits, local entries first', () => {
    const localTopics = Array.from({ length: MAX_TOPICS - 1 }, (_, i) => `local ${i}`);
    const merged = mergeBackup(
      data({
        followedTopics: localTopics,
        mutedKeywords: Array.from({ length: MAX_MUTED_KEYWORDS }, (_, i) => `mine ${i}`),
        savedSearches: Array.from({ length: MAX_SAVED_SEARCHES }, (_, i) => `mine ${i}`),
      }),
      data({
        followedTopics: ['new one', 'new two'],
        mutedKeywords: ['theirs'],
        savedSearches: ['theirs'],
      }),
    );
    expect(merged.followedTopics).toEqual([...localTopics, 'new one']);
    expect(merged.mutedKeywords).toHaveLength(MAX_MUTED_KEYWORDS);
    expect(merged.mutedKeywords).not.toContain('theirs');
    expect(merged.savedSearches).toHaveLength(MAX_SAVED_SEARCHES);
    expect(merged.savedSearches).not.toContain('theirs');
  });

  it('takes settings from the backup only where it holds them', () => {
    const merged = mergeBackup(
      data({
        settings: { darkMode: 'dark', textSize: 'small', country: 'us', language: 'en' },
      }),
      data({ settings: { textSize: 'large', country: 'fr' } }),
    );
    expect(merged.settings).toEqual({
      darkMode: 'dark',
      textSize: 'large',
      country: 'fr',
      language: 'en',
    });
  });

  it('takes the briefing time of the backup', () => {
    expect(
      mergeBackup(data({ briefingTime: '07:00' }), data({ briefingTime: '21:00' }))
        .briefingTime,
    ).toBe('21:00');
  });

  it('keeps the local briefing time when the backup data has none', () => {
    expect(
      mergeBackup(data({ briefingTime: '18:00' }), data({ briefingTime: '' }))
        .briefingTime,
    ).toBe('18:00');
  });

  it('changes neither of the two it is given', () => {
    const current = data({
      savedArticles: [saved('a1')],
      collections: {
        lists: [list('l1', 'Shared', ['a1'])],
        notes: { a1: 'mine' },
      },
      followedTopics: ['AI'],
    });
    const incoming = data({
      savedArticles: [saved('b1')],
      collections: {
        lists: [list('l9', 'shared', ['b1'])],
        notes: { b1: 'theirs' },
      },
      followedTopics: ['Space'],
    });
    const currentBefore = JSON.parse(JSON.stringify(current));
    const incomingBefore = JSON.parse(JSON.stringify(incoming));

    const merged = mergeBackup(current, incoming);

    expect(merged.collections.lists[0].articleIds).toEqual(['a1', 'b1']);
    expect(current).toEqual(currentBefore);
    expect(incoming).toEqual(incomingBefore);
  });

  it('gives a result that reads back unchanged from a backup file', () => {
    const merged = mergeBackup(
      FULL,
      data({
        savedArticles: [saved('b1')],
        collections: {
          lists: [list('l7', 'long reads', ['b1']), list('l8', 'New', ['b1'])],
          notes: { b1: 'From the other device' },
        },
        followedTopics: ['Space'],
        briefingTime: '06:00',
      }),
    );
    expect(read(buildBackup(merged))).toEqual(merged);
  });
});
