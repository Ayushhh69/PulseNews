/**
 * Keeps offline copies in step with the saved articles.
 *
 * - An article is saved        -> ask the reader for its text, store it and
 *                                 the lead image, then evict the oldest
 *                                 copies if the budget is exceeded.
 * - An article is un-saved     -> delete its copy.
 * - The app starts             -> delete copies whose article is no longer
 *                                 saved, and make copies for saved articles
 *                                 that have none yet (a few per launch).
 *
 * The work is started by a listener on the bookmark actions, so every
 * place that saves an article gets it without knowing about it.
 */
import { createListenerMiddleware, isAnyOf } from '@reduxjs/toolkit';
import { Platform } from 'react-native';
import { REHYDRATE } from 'redux-persist';
import {
  addBookmark,
  clearAllBookmarks,
  removeBookmark,
  restoreBookmarks,
} from './slices/bookmarksSlice';
import {
  offlineCopiesRemoved,
  offlineEntriesForgotten,
  offlineEntrySet,
  selectOfflineEntries,
} from './slices/offlineSlice';
import { selectOfflineReading } from './slices/settingsSlice';
import { fetchReaderText } from '../api/readerService';
import {
  NATIVE_LIMITS,
  WEB_LIMITS,
  planEviction,
  type OfflineEntry,
  type OfflineLimits,
} from '../utils/offlineBudget';
import {
  fetchImageAsDataUri,
  removeOfflineCopies,
  writeOfflineImage,
  writeOfflineText,
} from '../utils/offlineStore';
import type { Article } from '../types/article';
import type { RootState } from './rootReducer';

/** Copies made for older saved articles each time the app starts */
export const BACKFILL_PER_LAUNCH = 5;

export function offlineLimits(): OfflineLimits {
  return Platform.OS === 'web' ? WEB_LIMITS : NATIVE_LIMITS;
}

type Dispatch = (action: any) => any;
type GetState = () => RootState;

const isSaved = (state: RootState, id: string) =>
  state.bookmarks.savedArticles.some(article => article.id === id);

/**
 * Make the offline copy of one saved article. Safe to call again: it
 * replaces the copy. Resolves when the copy (or the note that there is
 * none) is recorded.
 */
export const saveOfflineCopy =
  (
    article: Pick<Article, 'id' | 'url' | 'imageUrl'>,
    limits: OfflineLimits = offlineLimits(),
  ) =>
  async (dispatch: Dispatch, getState: GetState): Promise<void> => {
    const base: OfflineEntry = {
      id: article.id,
      url: article.url,
      status: 'saving',
      textChars: 0,
      imageChars: 0,
      savedAt: Date.now(),
    };
    dispatch(offlineEntrySet(base));

    const [reader, image] = await Promise.all([
      fetchReaderText(article.url),
      fetchImageAsDataUri(article.imageUrl, limits.maxImageBytes),
    ]);

    // Un-saved while the text was on its way: keep nothing
    if (!isSaved(getState(), article.id)) {
      await removeOfflineCopies([article.id]);
      dispatch(offlineEntriesForgotten([article.id]));
      return;
    }

    const textStored =
      reader.status === 'ok' &&
      (await writeOfflineText(article.id, reader.text));
    const imageStored =
      image !== null && (await writeOfflineImage(article.id, image));

    const entry: OfflineEntry = {
      ...base,
      status: textStored ? 'full' : 'unavailable',
      textChars: textStored && reader.status === 'ok' ? reader.text.length : 0,
      imageChars: imageStored && image ? image.length : 0,
    };
    dispatch(offlineEntrySet(entry));

    const evicted = planEviction(
      Object.values(selectOfflineEntries(getState())),
      limits,
      article.id,
    );
    if (evicted.length > 0) {
      await removeOfflineCopies(evicted);
      dispatch(offlineCopiesRemoved(evicted));
    }
  };

/** Delete every copy from the device; the articles stay saved */
export const removeAllOfflineCopies =
  () =>
  async (dispatch: Dispatch, getState: GetState): Promise<void> => {
    const ids = Object.keys(selectOfflineEntries(getState()));
    await removeOfflineCopies(ids);
    dispatch(offlineCopiesRemoved(ids));
  };

/** Start-up housekeeping; see the top of the file */
export const reconcileOfflineCopies =
  () =>
  async (dispatch: Dispatch, getState: GetState): Promise<void> => {
    const state = getState();
    const saved = state.bookmarks.savedArticles;
    const savedIds = new Set(saved.map(article => article.id));
    const entries = selectOfflineEntries(state);

    const orphans = Object.keys(entries).filter(id => !savedIds.has(id));
    if (orphans.length > 0) {
      await removeOfflineCopies(orphans);
      dispatch(offlineEntriesForgotten(orphans));
    }

    if (!selectOfflineReading(state)) {
      return;
    }
    // No entry yet, or a copy that was cut short when the app closed
    const missing = saved
      .filter(article => {
        const entry = entries[article.id];
        return !entry || entry.status === 'saving';
      })
      .slice(0, BACKFILL_PER_LAUNCH);
    for (const article of missing) {
      await dispatch(saveOfflineCopy(article));
    }
  };

export const offlineListener = createListenerMiddleware();

offlineListener.startListening({
  matcher: isAnyOf(addBookmark, restoreBookmarks),
  effect: async (action, api) => {
    const state = api.getState() as RootState;
    if (!selectOfflineReading(state)) {
      return;
    }
    const articles: Article[] = addBookmark.match(action)
      ? [action.payload]
      : (action as ReturnType<typeof restoreBookmarks>).payload.map(
          item => item.article,
        );
    const entries = selectOfflineEntries(state);
    for (const article of articles) {
      // restoreBookmarks is the undo of a removal: the copy may be gone
      if (isSaved(state, article.id) && entries[article.id]?.status !== 'full') {
        await api.dispatch(saveOfflineCopy(article) as any);
      }
    }
  },
});

offlineListener.startListening({
  matcher: isAnyOf(removeBookmark, clearAllBookmarks),
  effect: async (_action, api) => {
    const state = api.getState() as RootState;
    const savedIds = new Set(state.bookmarks.savedArticles.map(a => a.id));
    const gone = Object.keys(selectOfflineEntries(state)).filter(
      id => !savedIds.has(id),
    );
    if (gone.length > 0) {
      await removeOfflineCopies(gone);
      api.dispatch(offlineEntriesForgotten(gone));
    }
  },
});

offlineListener.startListening({
  predicate: action => action.type === REHYDRATE,
  effect: async (_action, api) => {
    await api.dispatch(reconcileOfflineCopies() as any);
  },
});
