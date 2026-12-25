/**
 * Redux store configuration with redux-persist.
 *
 * Persistence strategy:
 * - bookmarks: PERSISTED (offline saved articles)
 * - settings:  PERSISTED (theme, last position)
 * - history:   PERSISTED (read history, recently viewed)
 * - news:      NOT persisted (fresh data on launch)
 * - search:    PARTIALLY persisted (only recentSearches)
 * - preferences: PERSISTED (followed topics, muted sources, whether
 *              notifications are on and which delivery topics are subscribed)
 * - forYou:    NOT persisted (fetched from the followed topics on launch)
 * - summaries: PERSISTED (AI summaries by article URL, capped; saves
 *              asking the summary function twice for one article)
 * - offline:   PERSISTED (the index of offline copies: sizes and states;
 *              the text and images are under their own storage keys)
 * - listen:    NOT persisted (what is being read aloud right now)
 * - collections: PERSISTED (named lists of saved articles, and notes)
 *
 * The stored shape is versioned; see ./migrations for every earlier shape
 * and the step that brings it forward.
 */
import { configureStore } from '@reduxjs/toolkit';
import {
  persistStore,
  persistReducer,
  FLUSH,
  REHYDRATE,
  PAUSE,
  PERSIST,
  PURGE,
  REGISTER,
} from 'redux-persist';
import AsyncStorage from '@react-native-async-storage/async-storage';
import rootReducer from './rootReducer';
import { searchPersistTransform } from './searchPersist';
import { PERSIST_VERSION, migrate } from './migrations';
import { offlineListener } from './offlineSync';
import { pushListener } from './pushSync';
import { widgetListener } from './widgetSync';
import { listenChanged } from './slices/listenSlice';
import { listenController } from '../services/listen';

const persistConfig = {
  key: 'pulse_root',
  version: PERSIST_VERSION,
  migrate,
  storage: AsyncStorage,
  // Only persist these slices
  whitelist: [
    'bookmarks',
    'settings',
    'history',
    'search',
    'preferences',
    'summaries',
    'offline',
    'collections',
  ],
  // Of the search slice only recentSearches is written, and only it is read
  transforms: [searchPersistTransform],
};

const persistedReducer = persistReducer(persistConfig, rootReducer);

export const store = configureStore({
  reducer: persistedReducer,
  middleware: getDefaultMiddleware =>
    getDefaultMiddleware({
      serializableCheck: {
        // Ignore redux-persist actions (they contain non-serializable values)
        ignoredActions: [FLUSH, REHYDRATE, PAUSE, PERSIST, PURGE, REGISTER],
      },
      // Makes and removes offline copies as articles are saved and un-saved
      // ...and keeps notification topics in step with the followed topics
      // ...and hands the top headlines to the Android home-screen widget
    }).prepend(
      offlineListener.middleware,
      pushListener.middleware,
      widgetListener.middleware,
    ),
});

export const persistor = persistStore(store);

// Listen mode: the controller owns playback, the store mirrors its state
listenController.subscribe(snapshot => {
  store.dispatch(listenChanged(snapshot));
});

export type AppDispatch = typeof store.dispatch;
