import {
  MAX_TOPICS,
  buildForYouQuery,
  filterMuted,
  isFollowing,
  isSourceMuted,
  matchesTopic,
  matchingTopics,
  normalizeTopic,
  suggestTopics,
} from '../src/utils/personalization';
import preferencesReducer, {
  followTopic,
  muteSource,
  selectFollowedTopics,
  selectMutedSources,
  unfollowTopic,
  unmuteSource,
} from '../src/store/slices/preferencesSlice';
import forYouReducer, { fetchForYou } from '../src/store/slices/forYouSlice';
import { clusterArticles } from '../src/utils/deduplication';
import type { Article } from '../src/types/article';

const article = (id: string, source: string, title = `Title ${id}`): Article => ({
  id,
  title,
  description: '',
  content: '',
  url: `https://example.test/${id}`,
  imageUrl: null,
  source,
  author: null,
  publishedAt: '2026-01-01T10:00:00Z',
  category: 'general',
  apiSource: 'gnews',
});

describe('topics', () => {
  it('tidies a typed topic', () => {
    expect(normalizeTopic('  Climate   "change" ')).toBe('Climate change');
    expect(normalizeTopic('x'.repeat(100))).toHaveLength(60);
  });

  it('compares topics without case', () => {
    expect(isFollowing(['Climate Change'], 'climate change')).toBe(true);
    expect(isFollowing(['climate'], 'climate change')).toBe(false);
  });
});

describe('buildForYouQuery', () => {
  it('joins topics with OR and quotes phrases', () => {
    expect(buildForYouQuery(['bitcoin', 'climate change']).query).toBe(
      'bitcoin OR "climate change"',
    );
  });

  it('quotes a word with anything but ASCII letters and digits', () => {
    expect(buildForYouQuery(['C++', 'élection', 'AI']).query).toBe(
      '"C++" OR "élection" OR AI',
    );
  });

  it('skips repeats and topics too short to search', () => {
    const { query, used } = buildForYouQuery(['AI', 'ai', ' ', 'x']);
    expect(query).toBe('AI');
    expect(used).toEqual(['AI']);
  });

  it('stays within the length limit and says what was left out', () => {
    const topics = Array.from({ length: 20 }, (_, i) => `topic number ${i}`);
    const { query, used, dropped } = buildForYouQuery(topics);
    expect(query.length).toBeLessThanOrEqual(200);
    expect(used.length).toBeGreaterThan(0);
    expect(used.length + dropped.length).toBe(20);
    expect(dropped.length).toBeGreaterThan(0);
  });

  it('gives an empty query for no topics', () => {
    expect(buildForYouQuery([])).toEqual({ query: '', used: [], dropped: [] });
  });
});

describe('matchesTopic', () => {
  const story = {
    title: 'Central bank holds rates',
    description: 'Inflation is cooling across the euro zone.',
  };

  it('needs every word of the topic, in title or description', () => {
    expect(matchesTopic(story, 'central bank')).toBe(true);
    expect(matchesTopic(story, 'Euro Zone')).toBe(true);
    expect(matchesTopic(story, 'central station')).toBe(false);
    expect(matchesTopic(story, '')).toBe(false);
  });

  it('lists the followed topics an article matches', () => {
    expect(matchingTopics(story, ['inflation', 'football', 'rates'])).toEqual([
      'inflation',
      'rates',
    ]);
  });
});

describe('muted sources', () => {
  const list = [
    article('1', 'Reuters'),
    article('2', 'The Daily Example'),
    article('3', 'BBC News'),
  ];

  it('hides muted publishers, whatever the case or a leading "The"', () => {
    expect(filterMuted(list, ['daily example']).map(a => a.id)).toEqual([
      '1',
      '3',
    ]);
    expect(isSourceMuted('BBC', ['BBC News'])).toBe(true);
    expect(isSourceMuted('Reuters', ['BBC News'])).toBe(false);
  });

  it('returns the same array when nothing is muted', () => {
    expect(filterMuted(list, [])).toBe(list);
  });

  it('never treats a nameless source as muted', () => {
    expect(isSourceMuted('', ['Reuters'])).toBe(false);
    expect(isSourceMuted(null, ['Reuters'])).toBe(false);
  });

  it('keeps muted publishers out of story clusters', () => {
    const a = article('a', 'Reuters', 'Central bank holds interest rates steady');
    const b = article('b', 'Tabloid', 'Central bank holds interest rates steady');
    const c = article('c', 'AP News', 'Central bank holds interest rates steady');
    const clusters = clusterArticles(filterMuted([a, b, c], ['Tabloid']));
    expect(clusters).toHaveLength(1);
    expect(clusters[0].sources).toEqual(['Reuters', 'AP News']);
    expect(clusters[0].articles.map(x => x.id)).toEqual(['a', 'c']);
  });

  it('lets another publisher lead a story whose first report is muted', () => {
    const a = article('a', 'Tabloid', 'Central bank holds interest rates steady');
    const b = article('b', 'Reuters', 'Central bank holds interest rates steady');
    const clusters = clusterArticles(filterMuted([a, b], ['Tabloid']));
    expect(clusters[0].primary.id).toBe('b');
  });
});

describe('suggestTopics', () => {
  it('offers the names in a sentence-case headline, then the section', () => {
    expect(
      suggestTopics({
        title: 'European Central Bank holds rates as inflation cools in Germany',
        category: 'business',
      }),
    ).toEqual(['European Central Bank', 'Germany', 'business']);
  });

  it('does not offer the first word alone just for its capital', () => {
    expect(
      suggestTopics({ title: 'Markets rally as the Federal Reserve cuts rates' }),
    ).toEqual(['Federal Reserve']);
  });

  it('falls back to the longest words of a Title Case headline', () => {
    expect(
      suggestTopics({ title: 'Markets Rally After The Central Bank Decision' }),
    ).toEqual(['Decision', 'Markets']);
  });

  it('drops a publisher credit and a possessive', () => {
    expect(
      suggestTopics({ title: "Why Germany's economy is slowing - Reuters" }),
    ).toEqual(['Germany']);
  });

  it('leaves out topics already followed and the general section', () => {
    expect(
      suggestTopics(
        { title: 'Talks resume in Geneva over trade', category: 'general' },
        ['geneva'],
      ),
    ).toEqual([]);
  });

  it('falls back to the longest words when a headline names nothing', () => {
    expect(suggestTopics({ title: 'Рынки растут после решения' })).toEqual([
      'решения',
      'растут',
    ]);
    expect(Array.isArray(suggestTopics({ title: '市場が急騰' }))).toBe(true);
  });
});

describe('preferences slice', () => {
  const init = () => preferencesReducer(undefined, { type: '@@init' });

  it('follows a topic once, newest first', () => {
    let state = preferencesReducer(init(), followTopic('climate'));
    state = preferencesReducer(state, followTopic(' Bitcoin '));
    state = preferencesReducer(state, followTopic('CLIMATE'));
    expect(state.followedTopics).toEqual(['Bitcoin', 'climate']);
  });

  it('ignores a topic too short to search', () => {
    expect(preferencesReducer(init(), followTopic(' a ')).followedTopics).toEqual(
      [],
    );
  });

  it('caps the number of topics', () => {
    let state = init();
    for (let i = 0; i < MAX_TOPICS + 5; i++) {
      state = preferencesReducer(state, followTopic(`topic ${i}`));
    }
    expect(state.followedTopics).toHaveLength(MAX_TOPICS);
  });

  it('unfollows without regard to case', () => {
    let state = preferencesReducer(init(), followTopic('Climate'));
    state = preferencesReducer(state, unfollowTopic('climate'));
    expect(state.followedTopics).toEqual([]);
  });

  it('mutes and unmutes a publisher once', () => {
    let state = preferencesReducer(init(), muteSource('BBC News'));
    state = preferencesReducer(state, muteSource('bbc'));
    expect(state.mutedSources).toEqual(['BBC News']);
    state = preferencesReducer(state, unmuteSource('The BBC'));
    expect(state.mutedSources).toEqual([]);
  });

  it('reads a store persisted before the slice existed', () => {
    expect(selectFollowedTopics({})).toEqual([]);
    expect(selectMutedSources({ preferences: {} })).toEqual([]);
  });
});

describe('forYou slice', () => {
  const us = { country: 'us', language: 'en' };
  const req = (topics: string[], page = 1, edition = us) => ({
    topics,
    page,
    edition,
  });
  const done = (articles: Article[], page: number) => ({
    articles,
    hasMore: true,
    page,
  });

  it('loads a first page and merges the next', () => {
    let state = forYouReducer(undefined, fetchForYou.pending('r1', req(['ai'])));
    expect(state.loading).toBe(true);
    state = forYouReducer(
      state,
      fetchForYou.fulfilled(done([article('a', 'A')], 1), 'r1', req(['ai'])),
    );
    state = forYouReducer(state, fetchForYou.pending('r2', req(['ai'], 2)));
    state = forYouReducer(
      state,
      fetchForYou.fulfilled(done([article('b', 'B')], 2), 'r2', req(['ai'], 2)),
    );
    expect(state.articles.map(a => a.id)).toEqual(['a', 'b']);
    expect(state.loadingMore).toBe(false);
  });

  it('starts a new list when the topics change and drops the old answer', () => {
    let state = forYouReducer(undefined, fetchForYou.pending('r1', req(['ai'])));
    state = forYouReducer(
      state,
      fetchForYou.fulfilled(done([article('a', 'A')], 1), 'r1', req(['ai'])),
    );
    state = forYouReducer(
      state,
      fetchForYou.pending('r2', req(['ai', 'chess'])),
    );
    expect(state.articles).toEqual([]);

    state = forYouReducer(
      state,
      fetchForYou.fulfilled(done([article('late', 'A')], 2), 'r0', req(['ai'], 2)),
    );
    expect(state.articles).toEqual([]);
  });

  it('never mixes editions', () => {
    const de = { country: 'de', language: 'de' };
    let state = forYouReducer(
      undefined,
      fetchForYou.pending('r1', req(['ai'], 1, de)),
    );
    state = forYouReducer(
      state,
      fetchForYou.fulfilled(done([article('u', 'A')], 1), 'r0', req(['ai'], 1, us)),
    );
    expect(state.articles).toEqual([]);
  });

  it('ends the list when a page adds nothing new', () => {
    const first = [article('a', 'A')];
    let state = forYouReducer(undefined, fetchForYou.pending('r1', req(['ai'])));
    state = forYouReducer(
      state,
      fetchForYou.fulfilled(done(first, 1), 'r1', req(['ai'])),
    );
    state = forYouReducer(
      state,
      fetchForYou.fulfilled(done(first, 2), 'r2', req(['ai'], 2)),
    );
    expect(state.hasMore).toBe(false);
  });

  it('keeps the failure of the current request', () => {
    let state = forYouReducer(undefined, fetchForYou.pending('r1', req(['ai'])));
    state = forYouReducer(
      state,
      fetchForYou.rejected(null, 'r1', req(['ai']), {
        kind: 'rateLimited',
        message: 'slow down',
      }),
    );
    expect(state.loading).toBe(false);
    expect(state.errorKind).toBe('rateLimited');
  });
});
