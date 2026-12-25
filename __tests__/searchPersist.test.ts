import { fromStoredSearch, toStoredSearch } from '../src/store/searchPersist';
import { searchInitialState } from '../src/store/slices/searchSlice';
import { APP_CONFIG } from '../src/constants/config';

describe('toStoredSearch', () => {
  it('writes the recent searches and nothing else', () => {
    const stored = toStoredSearch({
      ...searchInitialState,
      query: 'budget',
      loading: true,
      error: 'Could not load',
      recentSearches: ['budget', 'election'],
    });
    expect(stored).toEqual({ recentSearches: ['budget', 'election'] });
  });
});

describe('fromStoredSearch', () => {
  it('reads the new shape', () => {
    expect(fromStoredSearch({ recentSearches: ['budget'] })).toEqual({
      ...searchInitialState,
      recentSearches: ['budget'],
    });
  });

  it('takes only recent searches out of a whole slice stored by an earlier build', () => {
    const old = {
      query: 'budget',
      results: [{ id: 'x', title: 'Stale result' }],
      loading: true,
      loadingMore: true,
      error: 'Network Error',
      page: 4,
      hasMore: false,
      totalResults: 37,
      recentSearches: ['budget', 'election'],
    };
    expect(fromStoredSearch(old)).toEqual({
      ...searchInitialState,
      recentSearches: ['budget', 'election'],
    });
  });

  it('starts fresh from nothing, or from something unreadable', () => {
    for (const stored of [undefined, null, 'text', 42, [], {}]) {
      expect(fromStoredSearch(stored)).toEqual(searchInitialState);
    }
    expect(fromStoredSearch({ recentSearches: 'budget' })).toEqual(
      searchInitialState,
    );
  });

  it('drops entries that are not usable search text and keeps the cap', () => {
    const many = Array.from({ length: 50 }, (_, i) => `query ${i}`);
    const restored = fromStoredSearch({
      recentSearches: [null, 3, '', '   ', ...many],
    });
    expect(restored.recentSearches).toHaveLength(
      APP_CONFIG.MAX_RECENT_SEARCHES,
    );
    expect(restored.recentSearches[0]).toBe('query 0');
  });
});
