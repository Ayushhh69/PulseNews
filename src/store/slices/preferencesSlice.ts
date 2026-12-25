/**
 * Preferences slice - what the reader follows and what they have muted.
 * PERSISTED via redux-persist: the For you feed is built from the followed
 * topics on every launch, and muted publishers stay hidden.
 */
import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import {
  MAX_TOPICS,
  isValidTopic,
  normalizeTopic,
  topicKey,
} from '../../utils/personalization';
import { publisherKey } from '../../utils/deduplication';

export interface PreferencesState {
  /** Keywords and topics the For you feed is built from, newest first */
  followedTopics: string[];
  /** Publishers whose articles are hidden everywhere */
  mutedSources: string[];
  /**
   * Notifications for followed topics, turned on in settings. Optional:
   * stores persisted before it existed rehydrate without it (off).
   */
  notificationsEnabled?: boolean;
  /** Delivery (FCM) topic names this device is subscribed to */
  pushTopics?: string[];
  /** Publication time of the newest article already announced (epoch ms) */
  lastNotifiedAt?: number;
  /**
   * Words and phrases: an article whose headline or description holds one
   * is hidden everywhere. Optional, as are the fields below: stores
   * persisted before they existed rehydrate without them.
   */
  mutedKeywords?: string[];
  /** Searches kept to run again, newest first */
  savedSearches?: string[];
  /** The first-run step has been finished or skipped */
  onboarded?: boolean;
  /** When the daily briefing becomes due, local time, "HH:MM" */
  briefingTime?: string;
  /** Local day ("YYYY-MM-DD") of the last briefing read to its end */
  briefingSeenDay?: string | null;
}

export const MAX_MUTED_KEYWORDS = 30;
export const MAX_SAVED_SEARCHES = 20;
export const DEFAULT_BRIEFING_TIME = '07:00';

/** "HH:MM" on a 24-hour clock */
export function isClockTime(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export const preferencesInitialState: PreferencesState = {
  followedTopics: [],
  mutedSources: [],
  notificationsEnabled: false,
  pushTopics: [],
  lastNotifiedAt: 0,
  mutedKeywords: [],
  savedSearches: [],
  onboarded: false,
  briefingTime: DEFAULT_BRIEFING_TIME,
  briefingSeenDay: null,
};

const preferencesSlice = createSlice({
  name: 'preferences',
  initialState: preferencesInitialState,
  reducers: {
    followTopic(state, action: PayloadAction<string>) {
      const topic = normalizeTopic(action.payload);
      if (!isValidTopic(topic)) {
        return;
      }
      const key = topicKey(topic);
      const topics = state.followedTopics ?? [];
      if (topics.some(t => topicKey(t) === key)) {
        return;
      }
      state.followedTopics = [topic, ...topics].slice(0, MAX_TOPICS);
    },
    unfollowTopic(state, action: PayloadAction<string>) {
      const key = topicKey(action.payload);
      state.followedTopics = (state.followedTopics ?? []).filter(
        t => topicKey(t) !== key,
      );
    },
    muteSource(state, action: PayloadAction<string>) {
      const source = action.payload.trim();
      const key = publisherKey(source);
      if (!key) {
        return;
      }
      const muted = state.mutedSources ?? [];
      if (!muted.some(m => publisherKey(m) === key)) {
        state.mutedSources = [...muted, source];
      }
    },
    unmuteSource(state, action: PayloadAction<string>) {
      const key = publisherKey(action.payload);
      state.mutedSources = (state.mutedSources ?? []).filter(
        m => publisherKey(m) !== key,
      );
    },
    setNotificationsEnabled(state, action: PayloadAction<boolean>) {
      state.notificationsEnabled = action.payload;
    },
    /** The delivery topics the device is now subscribed to */
    pushTopicsSynced(state, action: PayloadAction<string[]>) {
      state.pushTopics = action.payload;
    },
    /** Articles published up to this time have been announced */
    notifiedUntil(state, action: PayloadAction<number>) {
      if (action.payload > (state.lastNotifiedAt ?? 0)) {
        state.lastNotifiedAt = action.payload;
      }
    },
    muteKeyword(state, action: PayloadAction<string>) {
      const keyword = normalizeTopic(action.payload);
      // Punctuation alone can never match a word
      if (!isValidTopic(keyword) || !/[\p{L}\p{N}]/u.test(keyword)) {
        return;
      }
      const key = topicKey(keyword);
      const muted = state.mutedKeywords ?? [];
      if (!muted.some(k => topicKey(k) === key)) {
        state.mutedKeywords = [keyword, ...muted].slice(0, MAX_MUTED_KEYWORDS);
      }
    },
    unmuteKeyword(state, action: PayloadAction<string>) {
      const key = topicKey(action.payload);
      state.mutedKeywords = (state.mutedKeywords ?? []).filter(
        k => topicKey(k) !== key,
      );
    },
    saveSearch(state, action: PayloadAction<string>) {
      const query = action.payload.trim().replace(/\s+/g, ' ');
      if (query.length < 2) {
        return;
      }
      const key = query.toLowerCase();
      const saved = (state.savedSearches ?? []).filter(
        q => q.toLowerCase() !== key,
      );
      state.savedSearches = [query, ...saved].slice(0, MAX_SAVED_SEARCHES);
    },
    removeSavedSearch(state, action: PayloadAction<string>) {
      const key = action.payload.trim().replace(/\s+/g, ' ').toLowerCase();
      state.savedSearches = (state.savedSearches ?? []).filter(
        q => q.toLowerCase() !== key,
      );
    },
    finishOnboarding(state) {
      state.onboarded = true;
    },
    setBriefingTime(state, action: PayloadAction<string>) {
      if (isClockTime(action.payload)) {
        state.briefingTime = action.payload;
      }
    },
    /** The briefing of this local day ("YYYY-MM-DD") has been read */
    briefingSeen(state, action: PayloadAction<string>) {
      state.briefingSeenDay = action.payload;
    },
    /** Replace the lists from a backup file (already validated) */
    preferencesRestored(
      state,
      action: PayloadAction<
        Pick<
          PreferencesState,
          | 'followedTopics'
          | 'mutedSources'
          | 'mutedKeywords'
          | 'savedSearches'
          | 'briefingTime'
        >
      > & { briefingTime?: string },
    ) {
      state.followedTopics = action.payload.followedTopics;
      state.mutedSources = action.payload.mutedSources;
      state.mutedKeywords = action.payload.mutedKeywords;
      state.savedSearches = action.payload.savedSearches;
      if (isClockTime(action.payload.briefingTime)) {
        state.briefingTime = action.payload.briefingTime;
      }
      state.onboarded = true;
    },
  },
});

export const {
  muteKeyword,
  unmuteKeyword,
  saveSearch,
  removeSavedSearch,
  finishOnboarding,
  setBriefingTime,
  briefingSeen,
  preferencesRestored,
  followTopic,
  unfollowTopic,
  muteSource,
  unmuteSource,
  setNotificationsEnabled,
  pushTopicsSynced,
  notifiedUntil,
} = preferencesSlice.actions;

// ─── Selectors ─────────────────────────────────────────────────
// Each falls back to an empty list: a store persisted before this slice
// existed rehydrates without it.

const NONE: string[] = [];

export const selectFollowedTopics = (state: {
  preferences?: Partial<PreferencesState>;
}): string[] => state.preferences?.followedTopics ?? NONE;

export const selectMutedSources = (state: {
  preferences?: Partial<PreferencesState>;
}): string[] => state.preferences?.mutedSources ?? NONE;

export const selectNotificationsEnabled = (state: {
  preferences?: Partial<PreferencesState>;
}): boolean => state.preferences?.notificationsEnabled === true;

export const selectPushTopics = (state: {
  preferences?: Partial<PreferencesState>;
}): string[] => state.preferences?.pushTopics ?? NONE;

export const selectLastNotifiedAt = (state: {
  preferences?: Partial<PreferencesState>;
}): number => state.preferences?.lastNotifiedAt ?? 0;

export const selectMutedKeywords = (state: {
  preferences?: Partial<PreferencesState>;
}): string[] => state.preferences?.mutedKeywords ?? NONE;

export const selectSavedSearches = (state: {
  preferences?: Partial<PreferencesState>;
}): string[] => state.preferences?.savedSearches ?? NONE;

export const selectOnboarded = (state: {
  preferences?: Partial<PreferencesState>;
}): boolean => state.preferences?.onboarded === true;

export const selectBriefingTime = (state: {
  preferences?: Partial<PreferencesState>;
}): string =>
  isClockTime(state.preferences?.briefingTime)
    ? state.preferences.briefingTime
    : DEFAULT_BRIEFING_TIME;

export const selectBriefingSeenDay = (state: {
  preferences?: Partial<PreferencesState>;
}): string | null => state.preferences?.briefingSeenDay ?? null;

export default preferencesSlice.reducer;
