/**
 * Regions never mix: an answer for another edition (country, language) is
 * dropped by the feed and by search, and changing edition starts a new list.
 */
import newsReducer, {
  fetchArticles,
  refreshArticles,
} from '../src/store/slices/newsSlice';
import searchReducer, { performSearch } from '../src/store/slices/searchSlice';
import settingsReducer, {
  selectCountry,
  selectEditionKey,
  selectLanguage,
  setCountry,
  setLanguage,
} from '../src/store/slices/settingsSlice';
import type { Article } from '../src/types/article';

const us = { country: 'us', language: 'en' };
const de = { country: 'de', language: 'de' };

const article = (id: string, title = `Title ${id}`): Article => ({
  id,
  title,
  description: '',
  content: '',
  url: `https://example.test/${id}`,
  imageUrl: null,
  source: `Source ${id}`,
  author: null,
  publishedAt: '2026-01-01T10:00:00Z',
  category: 'general',
  apiSource: 'gnews',
});

const feedPayload = (articles: Article[], page: number) => ({
  articles,
  totalResults: 100,
  sources: ['gnews' as const],
  skipped: [],
  hasMore: true,
  page,
});

describe('settings: country and language', () => {
  it('defaults to US English, also for settings stored before the fields existed', () => {
    const old = {
      darkMode: 'dark' as const,
      lastCategory: 'general',
      lastScrollIndex: 0,
    };
    expect(selectCountry({ settings: old })).toBe('us');
    expect(selectLanguage({ settings: old })).toBe('en');
    expect(selectEditionKey({ settings: old })).toBe('us-en');
  });

  it('choosing a country sets its usual language', () => {
    const state = settingsReducer(undefined, setCountry('jp'));
    expect(selectCountry({ settings: state })).toBe('jp');
    expect(selectLanguage({ settings: state })).toBe('ja');
  });

  it('the language can then be changed on its own', () => {
    let state = settingsReducer(undefined, setCountry('ch'));
    state = settingsReducer(state, setLanguage('fr'));
    expect(selectEditionKey({ settings: state })).toBe('ch-fr');
  });

  it('ignores values the app does not offer', () => {
    let state = settingsReducer(undefined, setCountry('zz'));
    state = settingsReducer(state, setLanguage('klingon'));
    expect(selectEditionKey({ settings: state })).toBe('us-en');
  });
});

describe('news slice: editions never mix', () => {
  const arg = (page: number, edition = us) => ({
    category: 'general',
    page,
    edition,
  });
  const init = () => newsReducer(undefined, { type: '@@init' });

  it('drops a page that answers for another edition', () => {
    let state = newsReducer(init(), fetchArticles.pending('r1', arg(1, us)));
    state = newsReducer(
      state,
      fetchArticles.fulfilled(feedPayload([article('a')], 1), 'r1', arg(1, us)),
    );
    expect(state.articles.map(a => a.id)).toEqual(['a']);

    // The reader switches to Germany; its first page is requested...
    state = newsReducer(state, fetchArticles.pending('r2', arg(1, de)));
    expect(state.articles).toEqual([]);

    // ...and a late page 2 for the US edition lands afterwards
    state = newsReducer(
      state,
      fetchArticles.fulfilled(feedPayload([article('b')], 2), 'r0', arg(2, us)),
    );
    expect(state.articles).toEqual([]);

    state = newsReducer(
      state,
      fetchArticles.fulfilled(feedPayload([article('d')], 1), 'r2', arg(1, de)),
    );
    expect(state.articles.map(a => a.id)).toEqual(['d']);
  });

  it('merges a later page of the same edition', () => {
    let state = newsReducer(init(), fetchArticles.pending('r1', arg(1, de)));
    state = newsReducer(
      state,
      fetchArticles.fulfilled(feedPayload([article('a')], 1), 'r1', arg(1, de)),
    );
    state = newsReducer(state, fetchArticles.pending('r2', arg(2, de)));
    state = newsReducer(
      state,
      fetchArticles.fulfilled(feedPayload([article('b')], 2), 'r2', arg(2, de)),
    );
    expect(state.articles.map(a => a.id)).toEqual(['a', 'b']);
    expect(state.page).toBe(2);
  });

  it('drops a refresh that answers for another edition', () => {
    let state = newsReducer(init(), fetchArticles.pending('r1', arg(1, de)));
    state = newsReducer(
      state,
      fetchArticles.fulfilled(feedPayload([article('d')], 1), 'r1', arg(1, de)),
    );
    const usRefresh = { category: 'general', edition: us };
    const stale = refreshArticles.fulfilled(
      { ...feedPayload([article('u')], 1) },
      'r9',
      usRefresh,
    );
    // The refresh for the US edition was started before the switch
    state = newsReducer(state, stale);
    expect(state.articles.map(a => a.id)).toEqual(['d']);
    expect(state.refreshing).toBe(false);
  });

  it('treats a request without an edition as the default edition', () => {
    let state = newsReducer(
      init(),
      fetchArticles.pending('r1', { category: 'general', page: 1 }),
    );
    state = newsReducer(
      state,
      fetchArticles.fulfilled(feedPayload([article('a')], 1), 'r1', arg(1, us)),
    );
    expect(state.articles.map(a => a.id)).toEqual(['a']);
  });

  it('records the services that were not asked', () => {
    let state = newsReducer(init(), fetchArticles.pending('r1', arg(1, de)));
    state = newsReducer(
      state,
      fetchArticles.fulfilled(
        { ...feedPayload([article('a')], 1), skipped: ['newsapi'] },
        'r1',
        arg(1, de),
      ),
    );
    expect(state.skippedSources).toEqual(['newsapi']);
  });
});

describe('search slice: editions never mix', () => {
  const payload = (articles: Article[], page: number, query: string) => ({
    articles,
    totalResults: 50,
    hasMore: true,
    page,
    query,
  });

  it('does not merge a later page loaded for another edition', () => {
    const first = { query: 'energy', page: 1, edition: de };
    let state = searchReducer(undefined, performSearch.pending('r1', first));
    state = searchReducer(
      state,
      performSearch.fulfilled(payload([article('d')], 1, 'energy'), 'r1', first),
    );

    const otherEdition = { query: 'energy', page: 2, edition: us };
    state = searchReducer(state, performSearch.pending('r2', otherEdition));
    state = searchReducer(
      state,
      performSearch.fulfilled(
        payload([article('u')], 2, 'energy'),
        'r2',
        otherEdition,
      ),
    );
    expect(state.results.map(a => a.id)).toEqual(['d']);
    expect(state.loadingMore).toBe(false);
  });

  it('merges a later page of the same query and edition', () => {
    const first = { query: 'energy', page: 1, edition: de };
    const second = { query: 'energy', page: 2, edition: de };
    let state = searchReducer(undefined, performSearch.pending('r1', first));
    state = searchReducer(
      state,
      performSearch.fulfilled(payload([article('a')], 1, 'energy'), 'r1', first),
    );
    state = searchReducer(state, performSearch.pending('r2', second));
    state = searchReducer(
      state,
      performSearch.fulfilled(
        payload([article('b')], 2, 'energy'),
        'r2',
        second,
      ),
    );
    expect(state.results.map(a => a.id)).toEqual(['a', 'b']);
  });
});
