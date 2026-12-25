/**
 * What the search slice keeps across restarts: the recent searches, and
 * nothing else. Results, the query, paging, loading and error state are
 * session state and start fresh on every launch.
 *
 * Earlier builds persisted the whole slice, so storage may still hold
 * results or a stuck `loading: true`. Reading goes through
 * `fromStoredSearch`, which takes only the recent searches out of whatever
 * is there and ignores the rest.
 */
import { createTransform } from 'redux-persist';
import { searchInitialState, type SearchState } from './slices/searchSlice';
import { APP_CONFIG } from '../constants/config';
import type { RootState } from './rootReducer';

export interface StoredSearch {
  recentSearches: string[];
}

/** State -> storage: keep only the recent searches */
export function toStoredSearch(state: SearchState): StoredSearch {
  return { recentSearches: state.recentSearches };
}

/** Storage -> state: a fresh slice carrying the stored recent searches */
export function fromStoredSearch(stored: unknown): SearchState {
  const raw =
    stored && typeof stored === 'object'
      ? (stored as { recentSearches?: unknown }).recentSearches
      : undefined;

  const recentSearches = Array.isArray(raw)
    ? raw
        .filter(
          (item): item is string =>
            typeof item === 'string' && item.trim() !== '',
        )
        .slice(0, APP_CONFIG.MAX_RECENT_SEARCHES)
    : [];

  return { ...searchInitialState, recentSearches };
}

export const searchPersistTransform = createTransform<
  SearchState,
  StoredSearch,
  RootState,
  RootState
>(
  inbound => toStoredSearch(inbound),
  outbound => fromStoredSearch(outbound),
  { whitelist: ['search'] },
);
