/**
 * News feed slice - manages the home feed articles.
 * Not persisted (fresh data on each app launch).
 */
import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import type { Article } from '../../types/article';
import { loadHeadlines } from '../../api/cachedNews';
import { DEFAULT_CATEGORY } from '../../constants/categories';
import { mergePage } from '../../utils/paging';
import { feedCacheKey } from '../../utils/cacheKeys';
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

interface NewsState {
  /** Current articles in the feed */
  articles: Article[];
  /** Current page for pagination */
  page: number;
  /** Whether there are more articles to load */
  hasMore: boolean;
  /** Initial loading state */
  loading: boolean;
  /** Loading more articles (infinite scroll) */
  loadingMore: boolean;
  /** Pull-to-refresh loading */
  refreshing: boolean;
  /** Error message if fetch fails */
  error: string | null;
  /** Currently selected category */
  selectedCategory: string;
  /** Which API sources responded */
  activeSources: ('newsapi' | 'gnews')[];
  /** Why the last request failed, when it did */
  errorKind: FeedErrorKind | null;
  /** When the feed was last fetched successfully (epoch ms) */
  lastUpdated: number | null;
  /**
   * Category and edition (country, language) of the articles being shown
   * or loaded. An answer for any other key is dropped, so one region's
   * articles are never merged into another's.
   */
  feedKey: string | null;
  /** Services not asked because they cannot serve the chosen edition */
  skippedSources: ('newsapi' | 'gnews')[];
  /**
   * The articles are an older copy from the device because the request
   * failed for this reason (offline, a spent quota, the service down)
   */
  staleKind: FeedErrorKind | null;
}

/** What a feed request is for */
export interface FeedRequest {
  category: string;
  page: number;
  /** Country and language; the default edition when left out */
  edition?: Edition;
}

export interface RefreshRequest {
  category: string;
  edition?: Edition;
}

const keyOf = (request: { category: string; edition?: Edition }): string =>
  feedCacheKey(request.category, request.edition);

const initialState: NewsState = {
  articles: [],
  page: 1,
  hasMore: true,
  loading: false,
  loadingMore: false,
  refreshing: false,
  error: null,
  selectedCategory: DEFAULT_CATEGORY,
  activeSources: [],
  errorKind: null,
  lastUpdated: null,
  feedKey: null,
  skippedSources: [],
  staleKind: null,
};

/**
 * Fetch articles for the current category and page.
 */
export const fetchArticles = createAsyncThunk(
  'news/fetchArticles',
  async ({ category, page, edition }: FeedRequest, { rejectWithValue }) => {
    try {
      const { result, fetchedAt, staleKind } = await loadHeadlines(
        category,
        page,
        edition,
      );
      // Optional in the type: older callers build payloads without them
      const freshness: Freshness = { fetchedAt, staleKind };
      return {
        ...freshness,
        articles: result.articles,
        totalResults: result.totalResults,
        sources: result.sources,
        skipped: result.skipped ?? [],
        hasMore: result.hasMore,
        page,
      };
    } catch (error) {
      return rejectWithValue(toFeedFailure(error, 'Failed to fetch articles'));
    }
  },
);

/**
 * Refresh the feed (pull-to-refresh).
 */
export const refreshArticles = createAsyncThunk(
  'news/refreshArticles',
  async ({ category, edition }: RefreshRequest, { rejectWithValue }) => {
    try {
      // Refresh is the reader asking for news now: skip the fresh copy
      const { result, fetchedAt, staleKind } = await loadHeadlines(
        category,
        1,
        edition,
        true,
      );
      const freshness: Freshness = { fetchedAt, staleKind };
      return {
        ...freshness,
        articles: result.articles,
        totalResults: result.totalResults,
        sources: result.sources,
        skipped: result.skipped ?? [],
        hasMore: result.hasMore,
      };
    } catch (error) {
      return rejectWithValue(
        toFeedFailure(error, 'Failed to refresh articles'),
      );
    }
  },
);

const newsSlice = createSlice({
  name: 'news',
  initialState,
  reducers: {
    setCategory(state, action: PayloadAction<string>) {
      if (state.selectedCategory !== action.payload) {
        state.selectedCategory = action.payload;
        state.articles = [];
        state.page = 1;
        state.hasMore = true;
        state.error = null;
        state.errorKind = null;
      }
    },
    clearError(state) {
      state.error = null;
      state.errorKind = null;
    },
  },
  extraReducers: builder => {
    builder
      // ─── Fetch Articles ─────────────────────────────
      .addCase(fetchArticles.pending, (state, action) => {
        if (action.meta.arg.page === 1) {
          state.loading = true;
          // A first page for another edition starts a new list: the old
          // region's articles must not stay up under the new one's name.
          const key = keyOf(action.meta.arg);
          if (state.feedKey !== null && state.feedKey !== key) {
            state.articles = [];
            state.page = 1;
            state.hasMore = true;
          }
          state.feedKey = key;
        } else {
          state.loadingMore = true;
        }
        state.error = null;
        state.errorKind = null;
      })
      .addCase(fetchArticles.fulfilled, (state, action) => {
        const { articles, page, sources, hasMore } = action.payload;

        // An answer for a category the reader has already left is dropped.
        if (action.meta.arg.category !== state.selectedCategory) {
          return;
        }
        // So is an answer for another edition (country, language).
        if (keyOf(action.meta.arg) !== state.feedKey) {
          return;
        }

        let added = articles.length;
        if (page === 1) {
          state.articles = articles;
        } else {
          // Append new articles, avoiding duplicates
          const merged = mergePage(state.articles, articles);
          state.articles = merged.articles;
          added = merged.added;
        }

        state.page = page;
        // A page that adds nothing new ends the list, whatever the services
        // count, so the feed can never ask for page after page of repeats.
        state.hasMore = hasMore && added > 0;
        state.loading = false;
        state.loadingMore = false;
        state.activeSources = sources;
        state.skippedSources = action.payload.skipped;
        if (page === 1) {
          state.lastUpdated = action.payload.fetchedAt ?? Date.now();
          state.staleKind = action.payload.staleKind ?? null;
        }
      })
      .addCase(fetchArticles.rejected, (state, action) => {
        if (
          action.meta.arg.category !== state.selectedCategory ||
          keyOf(action.meta.arg) !== state.feedKey
        ) {
          return;
        }
        state.loading = false;
        state.loadingMore = false;
        const failure = action.payload as FeedFailure | undefined;
        state.error = failure?.message ?? 'Failed to fetch articles';
        state.errorKind = failure?.kind ?? 'unavailable';
      })
      // ─── Refresh Articles ──────────────────────────
      .addCase(refreshArticles.pending, (state, action) => {
        const key = keyOf(action.meta.arg);
        if (state.feedKey !== null && state.feedKey !== key) {
          state.articles = [];
          state.page = 1;
          state.hasMore = true;
        }
        state.feedKey = key;
        state.refreshing = true;
        state.error = null;
        state.errorKind = null;
      })
      .addCase(refreshArticles.fulfilled, (state, action) => {
        if (
          action.meta.arg.category !== state.selectedCategory ||
          keyOf(action.meta.arg) !== state.feedKey
        ) {
          state.refreshing = false;
          return;
        }
        state.skippedSources = action.payload.skipped;
        state.articles = action.payload.articles;
        state.page = 1;
        state.hasMore = action.payload.hasMore;
        state.refreshing = false;
        state.activeSources = action.payload.sources;
        state.lastUpdated = action.payload.fetchedAt ?? Date.now();
        // The proxy may still have answered with its own older copy
        state.staleKind = action.payload.staleKind ?? null;
      })
      .addCase(refreshArticles.rejected, (state, action) => {
        if (
          action.meta.arg.category !== state.selectedCategory ||
          keyOf(action.meta.arg) !== state.feedKey
        ) {
          state.refreshing = false;
          return;
        }
        state.refreshing = false;
        const failure = action.payload as FeedFailure | undefined;
        state.error = failure?.message ?? 'Failed to refresh articles';
        state.errorKind = failure?.kind ?? 'unavailable';
      });
  },
});

export const { setCategory, clearError } = newsSlice.actions;
export default newsSlice.reducer;
