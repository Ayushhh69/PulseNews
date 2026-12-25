/**
 * Summaries slice - the client-side cache of AI summaries, keyed by article
 * URL. PERSISTED via redux-persist, so an article opened again (even after a
 * restart, even offline) shows its summary without another request.
 * The cache is capped; the summaries used least recently are dropped first.
 */
import { createSlice, PayloadAction } from '@reduxjs/toolkit';

export const MAX_CACHED_SUMMARIES = 150;

export interface CachedSummary {
  bullets: string[];
  /** When it was fetched (epoch ms) */
  at: number;
}

export interface SummariesState {
  byUrl: Record<string, CachedSummary>;
  /** URLs from least to most recently used */
  order: string[];
}

const initialState: SummariesState = {
  byUrl: {},
  order: [],
};

const summariesSlice = createSlice({
  name: 'summaries',
  initialState,
  reducers: {
    summaryCached(
      state,
      action: PayloadAction<{ url: string; bullets: string[]; at?: number }>,
    ) {
      const { url, bullets, at } = action.payload;
      if (!url || bullets.length === 0) {
        return;
      }
      state.byUrl[url] = { bullets, at: at ?? Date.now() };
      state.order = state.order.filter(u => u !== url);
      state.order.push(url);
      while (state.order.length > MAX_CACHED_SUMMARIES) {
        const oldest = state.order.shift();
        if (oldest !== undefined) {
          delete state.byUrl[oldest];
        }
      }
    },
    clearSummaries() {
      return initialState;
    },
  },
});

export const { summaryCached, clearSummaries } = summariesSlice.actions;

/** The cached summary for an article URL, or null */
export const selectSummary = (
  state: { summaries?: Partial<SummariesState> },
  url: string,
): CachedSummary | null => state.summaries?.byUrl?.[url] ?? null;

export default summariesSlice.reducer;
