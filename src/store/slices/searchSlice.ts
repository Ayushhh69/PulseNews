/**
 * Search slice - manages search state and recent searches.
 * recentSearches is persisted, results are not.
 */
import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import type { Article } from '../../types/article';
import { loadSearch } from '../../api/cachedNews';
import { APP_CONFIG } from '../../constants/config';
import {
  searchOptionsKey,
  type SearchOptions,
} from '../../utils/searchOptions';
import { mergePage } from '../../utils/paging';
import { searchCacheKey } from '../../utils/cacheKeys';
import type { Edition } from '../../constants/regions';
import {
  toFeedFailure,
  type FeedErrorKind,
  type FeedFailure,
} from '../../utils/feedError';

/** When an answer was fetched, and why it is an older copy if it is */
interface Freshness {
  fetchedAt?: number;
  staleKind?: FeedErrorKind | null;
}

export interface SearchState {
  /** Current search query */
  query: string;
  /** Search results */
  results: Article[];
  /** Current page for pagination */
  page: number;
  /** Whether there are more results */
  hasMore: boolean;
  /** Loading state */
  loading: boolean;
  /** Loading more results */
  loadingMore: boolean;
  /** Error message */
  error: string | null;
  /**
   * Why the last search failed. Optional: this slice is persisted, and a
   * state saved before the field existed rehydrates without it.
   */
  errorKind?: FeedErrorKind | null;
  /** Id of the newest search request; older ones are ignored when they land */
  latestRequestId?: string | null;
  /**
   * Query and edition (country, language) the results belong to. A later
   * page for any other key is dropped instead of merged.
   */
  resultsKey?: string | null;
  /** The results are an older copy; the request failed for this reason */
  staleKind?: FeedErrorKind | null;
  /** When the results were fetched (epoch ms) */
  fetchedAt?: number | null;
  /** Recent search queries (persisted) */
  recentSearches: string[];
}

export const searchInitialState: SearchState = {
  query: '',
  results: [],
  page: 1,
  hasMore: true,
  loading: false,
  loadingMore: false,
  error: null,
  errorKind: null,
  latestRequestId: null,
  resultsKey: null,
  staleKind: null,
  fetchedAt: null,
  recentSearches: [],
};

/**
 * Search articles across all APIs.
 */
export const performSearch = createAsyncThunk(
  'search/performSearch',
  async (
    {
      query,
      page,
      edition,
      options,
    }: {
      query: string;
      page: number;
      edition?: Edition;
      /** How far back to look and in what order; the defaults when left out */
      options?: SearchOptions;
    },
    { rejectWithValue },
  ) => {
    try {
      const { result, fetchedAt, staleKind } = await loadSearch(
        query,
        page,
        edition,
        options,
      );
      // Optional in the type: older callers build payloads without them
      const freshness: Freshness = { fetchedAt, staleKind };
      return {
        ...freshness,
        articles: result.articles,
        totalResults: result.totalResults,
        hasMore: result.hasMore,
        page,
        query,
      };
    } catch (error) {
      return rejectWithValue(toFeedFailure(error, 'Search failed'));
    }
  },
);

/** Query, edition and options the results belong to */
const resultsKeyOf = (arg: {
  query: string;
  edition?: Edition;
  options?: SearchOptions;
}): string =>
  `${searchCacheKey(arg.query, arg.edition)}${searchOptionsKey(arg.options)}`;

const searchSlice = createSlice({
  name: 'search',
  initialState: searchInitialState,
  reducers: {
    setQuery(state, action: PayloadAction<string>) {
      state.query = action.payload;
    },
    clearSearch(state) {
      state.query = '';
      state.results = [];
      state.page = 1;
      state.hasMore = true;
      state.loading = false;
      state.loadingMore = false;
      state.latestRequestId = null;
      state.resultsKey = null;
      state.staleKind = null;
      state.fetchedAt = null;
      state.error = null;
      state.errorKind = null;
    },
    addRecentSearch(state, action: PayloadAction<string>) {
      const query = action.payload.trim();
      if (!query) return;

      // Remove if already exists, then add to front
      state.recentSearches = state.recentSearches.filter(s => s !== query);
      state.recentSearches.unshift(query);

      // Keep only the most recent
      if (state.recentSearches.length > APP_CONFIG.MAX_RECENT_SEARCHES) {
        state.recentSearches = state.recentSearches.slice(
          0,
          APP_CONFIG.MAX_RECENT_SEARCHES,
        );
      }
    },
    removeRecentSearch(state, action: PayloadAction<string>) {
      state.recentSearches = state.recentSearches.filter(
        s => s !== action.payload,
      );
    },
    clearRecentSearches(state) {
      state.recentSearches = [];
    },
  },
  extraReducers: builder => {
    builder
      .addCase(performSearch.pending, (state, action) => {
        state.latestRequestId = action.meta.requestId;
        if (action.meta.arg.page === 1) {
          state.loading = true;
          state.results = [];
          state.resultsKey = resultsKeyOf(action.meta.arg);
        } else {
          state.loadingMore = true;
        }
        state.error = null;
        state.errorKind = null;
      })
      .addCase(performSearch.fulfilled, (state, action) => {
        const { articles, page, hasMore } = action.payload;

        // Only the newest request may write: an older search that answers
        // late must not replace the results of the one that followed it.
        if (action.meta.requestId !== state.latestRequestId) {
          return;
        }
        // A later page belongs to the list only if it is for the same
        // query in the same edition as the results already shown.
        if (
          page > 1 &&
          resultsKeyOf(action.meta.arg) !== state.resultsKey
        ) {
          state.loadingMore = false;
          return;
        }

        let added = articles.length;

        if (page === 1) {
          state.results = articles;
          state.staleKind = action.payload.staleKind ?? null;
          state.fetchedAt = action.payload.fetchedAt ?? null;
        } else {
          const merged = mergePage(state.results, articles);
          state.results = merged.articles;
          added = merged.added;
        }

        state.page = page;
        state.hasMore = hasMore && added > 0;
        state.loading = false;
        state.loadingMore = false;
      })
      .addCase(performSearch.rejected, (state, action) => {
        if (action.meta.requestId !== state.latestRequestId) {
          return;
        }
        state.loading = false;
        state.loadingMore = false;
        const failure = action.payload as FeedFailure | undefined;
        state.error = failure?.message ?? 'Search failed';
        state.errorKind = failure?.kind ?? 'unavailable';
      });
  },
});

export const {
  setQuery,
  clearSearch,
  addRecentSearch,
  removeRecentSearch,
  clearRecentSearches,
} = searchSlice.actions;

export default searchSlice.reducer;
