/**
 * For you slice - the feed built from the topics the reader follows.
 * Not persisted: the topics are (preferences slice), and the feed is
 * fetched from them on launch like the home feed.
 */
import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import type { Article } from '../../types/article';
import { loadSearch } from '../../api/cachedNews';
import { mergePage } from '../../utils/paging';
import { forYouCacheKey } from '../../utils/cacheKeys';
import { buildForYouQuery } from '../../utils/personalization';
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

export interface ForYouState {
  articles: Article[];
  page: number;
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  errorKind: FeedErrorKind | null;
  /** Topics and edition the articles belong to; other answers are dropped */
  feedKey: string | null;
  /** Id of the newest first-page request */
  latestRequestId: string | null;
  lastUpdated: number | null;
  /** The articles are an older copy; the request failed for this reason */
  staleKind: FeedErrorKind | null;
}

const initialState: ForYouState = {
  articles: [],
  page: 1,
  hasMore: true,
  loading: false,
  loadingMore: false,
  error: null,
  errorKind: null,
  feedKey: null,
  latestRequestId: null,
  lastUpdated: null,
  staleKind: null,
};

export interface ForYouRequest {
  topics: string[];
  page: number;
  edition?: Edition;
  /** The reader pressed Refresh: skip the fresh copy on the device */
  force?: boolean;
}

const keyOf = (request: ForYouRequest): string =>
  forYouCacheKey(request.topics, request.edition);

export const fetchForYou = createAsyncThunk(
  'forYou/fetch',
  async (
    { topics, page, edition, force }: ForYouRequest,
    { rejectWithValue },
  ) => {
    const { query } = buildForYouQuery(topics);
    if (!query) {
      const none: Freshness = {};
      return { ...none, articles: [] as Article[], hasMore: false, page };
    }
    try {
      const { result, fetchedAt, staleKind } = await loadSearch(
        query,
        page,
        edition,
        undefined,
        force === true,
      );
      const freshness: Freshness = { fetchedAt, staleKind };
      return {
        ...freshness,
        articles: result.articles,
        hasMore: result.hasMore,
        page,
      };
    } catch (error) {
      return rejectWithValue(
        toFeedFailure(error, 'Failed to load your topics'),
      );
    }
  },
);

const forYouSlice = createSlice({
  name: 'forYou',
  initialState,
  reducers: {
    clearForYou() {
      return initialState;
    },
  },
  extraReducers: builder => {
    builder
      .addCase(fetchForYou.pending, (state, action) => {
        const key = keyOf(action.meta.arg);
        if (action.meta.arg.page === 1) {
          state.loading = true;
          state.latestRequestId = action.meta.requestId;
          // Other topics or another edition: a new list
          if (state.feedKey !== key) {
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
      .addCase(fetchForYou.fulfilled, (state, action) => {
        const { articles, page, hasMore } = action.payload;
        if (keyOf(action.meta.arg) !== state.feedKey) {
          return;
        }
        if (page === 1 && action.meta.requestId !== state.latestRequestId) {
          return;
        }
        let added = articles.length;
        if (page === 1) {
          state.articles = articles;
          state.lastUpdated = action.payload.fetchedAt ?? Date.now();
          state.staleKind = action.payload.staleKind ?? null;
        } else {
          const merged = mergePage(state.articles, articles);
          state.articles = merged.articles;
          added = merged.added;
        }
        state.page = page;
        state.hasMore = hasMore && added > 0;
        state.loading = false;
        state.loadingMore = false;
      })
      .addCase(fetchForYou.rejected, (state, action) => {
        if (keyOf(action.meta.arg) !== state.feedKey) {
          return;
        }
        if (
          action.meta.arg.page === 1 &&
          action.meta.requestId !== state.latestRequestId
        ) {
          return;
        }
        state.loading = false;
        state.loadingMore = false;
        const failure = action.payload as FeedFailure | undefined;
        state.error = failure?.message ?? 'Failed to load your topics';
        state.errorKind = failure?.kind ?? 'unavailable';
      });
  },
});

export const { clearForYou } = forYouSlice.actions;
export default forYouSlice.reducer;
