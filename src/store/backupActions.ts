/**
 * Backup, as the settings screen uses it: read the store into a backup
 * text, and merge a backup text into the store.
 */
import type { AppDispatch } from './index';
import type { RootState } from './rootReducer';
import { bookmarksRestored } from './slices/bookmarksSlice';
import {
  collectionsRestored,
  selectLists,
  selectNotes,
} from './slices/collectionsSlice';
import {
  preferencesRestored,
  selectBriefingTime,
  selectFollowedTopics,
  selectMutedKeywords,
  selectMutedSources,
  selectSavedSearches,
} from './slices/preferencesSlice';
import {
  selectCountry,
  selectLanguage,
  selectTextSize,
  settingsRestored,
} from './slices/settingsSlice';
import {
  buildBackup,
  mergeBackup,
  parseBackup,
  type BackupData,
} from '../utils/backup';

export function backupDataOf(state: RootState): BackupData {
  return {
    savedArticles: state.bookmarks.savedArticles,
    collections: { lists: selectLists(state), notes: selectNotes(state) },
    followedTopics: selectFollowedTopics(state),
    mutedSources: selectMutedSources(state),
    mutedKeywords: selectMutedKeywords(state),
    savedSearches: selectSavedSearches(state),
    briefingTime: selectBriefingTime(state),
    settings: {
      darkMode: state.settings.darkMode,
      textSize: selectTextSize(state),
      country: selectCountry(state),
      language: selectLanguage(state),
    },
  };
}

export function exportBackup(state: RootState, now?: Date): string {
  return buildBackup(backupDataOf(state), now);
}

export type ImportOutcome =
  | { ok: true; savedAdded: number; listsAdded: number; topicsAdded: number }
  | { ok: false; reason: string };

export const importBackup =
  (text: string) =>
  (dispatch: AppDispatch, getState: () => RootState): ImportOutcome => {
    const parsed = parseBackup(text);
    if (!parsed.ok) {
      return parsed;
    }
    const before = backupDataOf(getState());
    const merged = mergeBackup(before, parsed.data);
    dispatch(bookmarksRestored(merged.savedArticles));
    dispatch(collectionsRestored(merged.collections));
    dispatch(
      preferencesRestored({
        followedTopics: merged.followedTopics,
        mutedSources: merged.mutedSources,
        mutedKeywords: merged.mutedKeywords,
        savedSearches: merged.savedSearches,
        briefingTime: merged.briefingTime,
      }),
    );
    dispatch(settingsRestored(merged.settings));
    return {
      ok: true,
      savedAdded: merged.savedArticles.length - before.savedArticles.length,
      listsAdded:
        merged.collections.lists.length - before.collections.lists.length,
      topicsAdded: merged.followedTopics.length - before.followedTopics.length,
    };
  };
