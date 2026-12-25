/**
 * Root reducer - combines all slices.
 */
import { combineReducers } from '@reduxjs/toolkit';
import newsReducer from './slices/newsSlice';
import bookmarksReducer from './slices/bookmarksSlice';
import searchReducer from './slices/searchSlice';
import settingsReducer from './slices/settingsSlice';
import historyReducer from './slices/historySlice';
import preferencesReducer from './slices/preferencesSlice';
import forYouReducer from './slices/forYouSlice';
import summariesReducer from './slices/summariesSlice';
import offlineReducer from './slices/offlineSlice';
import listenReducer from './slices/listenSlice';
import collectionsReducer from './slices/collectionsSlice';

const rootReducer = combineReducers({
  news: newsReducer,
  bookmarks: bookmarksReducer,
  search: searchReducer,
  settings: settingsReducer,
  history: historyReducer,
  preferences: preferencesReducer,
  forYou: forYouReducer,
  summaries: summariesReducer,
  offline: offlineReducer,
  listen: listenReducer,
  collections: collectionsReducer,
});

export type RootState = ReturnType<typeof rootReducer>;

export default rootReducer;
