/**
 * Settings slice - user preferences.
 * PERSISTED via redux-persist.
 */
import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import {
  defaultLanguageFor,
  editionKey,
  isSupportedCountry,
  isSupportedLanguage,
  normalizeEdition,
  type Edition,
} from '../../constants/regions';

export type DarkModeOption = 'light' | 'dark' | 'system';

/** Reading size for headlines and article text */
export type TextSizeOption = 'small' | 'default' | 'large' | 'larger';

export const DEFAULT_TEXT_SIZE: TextSizeOption = 'default';

/** Multiplier each text size applies to the type scale */
export const TEXT_SCALE: Record<TextSizeOption, number> = {
  small: 0.9,
  default: 1,
  large: 1.15,
  larger: 1.3,
};

export interface SettingsState {
  /** Dark mode preference */
  darkMode: DarkModeOption;
  /** Last category the user was viewing */
  lastCategory: string;
  /** Last scroll index in the home feed */
  lastScrollIndex: number;
  /**
   * Reading size. Optional because settings persisted before this field
   * existed rehydrate without it; read it through selectTextSize.
   */
  textSize?: TextSizeOption;
  /**
   * Country and language of the news. Optional for the same reason as
   * textSize; read them through selectEdition.
   */
  country?: string;
  language?: string;
  /** AI summaries on article pages. Optional as above; default on. */
  aiSummaries?: boolean;
  /** Store full text when an article is saved. Optional; default on. */
  offlineReading?: boolean;
  /** Leave photographs out of lists and articles. Optional; default off. */
  dataSaver?: boolean;
  /** Leave stories already opened out of the feeds. Optional; default off. */
  hideRead?: boolean;
}

const initialState: SettingsState = {
  darkMode: 'system',
  lastCategory: 'general',
  lastScrollIndex: 0,
  textSize: DEFAULT_TEXT_SIZE,
  country: 'us',
  language: 'en',
  aiSummaries: true,
  offlineReading: true,
  dataSaver: false,
  hideRead: false,
};

const settingsSlice = createSlice({
  name: 'settings',
  initialState,
  reducers: {
    setDarkMode(state, action: PayloadAction<DarkModeOption>) {
      state.darkMode = action.payload;
    },
    toggleDarkMode(state) {
      if (state.darkMode === 'light') {
        state.darkMode = 'dark';
      } else if (state.darkMode === 'dark') {
        state.darkMode = 'system';
      } else {
        state.darkMode = 'light';
      }
    },
    setTextSize(state, action: PayloadAction<TextSizeOption>) {
      state.textSize = action.payload;
    },
    /** Choose a country; the language follows to that country's own */
    setCountry(state, action: PayloadAction<string>) {
      if (isSupportedCountry(action.payload)) {
        state.country = action.payload;
        state.language = defaultLanguageFor(action.payload);
        state.lastScrollIndex = 0;
      }
    },
    setLanguage(state, action: PayloadAction<string>) {
      if (isSupportedLanguage(action.payload)) {
        state.language = action.payload;
        state.lastScrollIndex = 0;
      }
    },
    setAiSummaries(state, action: PayloadAction<boolean>) {
      state.aiSummaries = action.payload;
    },
    setOfflineReading(state, action: PayloadAction<boolean>) {
      state.offlineReading = action.payload;
    },
    /** Appearance and edition from a backup file (already validated) */
    settingsRestored(
      state,
      action: PayloadAction<{
        darkMode?: DarkModeOption;
        textSize?: TextSizeOption;
        country?: string;
        language?: string;
      }>,
    ) {
      const { darkMode, textSize, country, language } = action.payload;
      if (darkMode === 'light' || darkMode === 'dark' || darkMode === 'system') {
        state.darkMode = darkMode;
      }
      if (textSize && textSize in TEXT_SCALE) {
        state.textSize = textSize;
      }
      if (isSupportedCountry(country)) {
        state.country = country;
      }
      if (isSupportedLanguage(language)) {
        state.language = language;
      }
    },
    setDataSaver(state, action: PayloadAction<boolean>) {
      state.dataSaver = action.payload;
    },
    setHideRead(state, action: PayloadAction<boolean>) {
      state.hideRead = action.payload;
    },
    saveLastPosition(
      state,
      action: PayloadAction<{ category: string; scrollIndex: number }>,
    ) {
      state.lastCategory = action.payload.category;
      state.lastScrollIndex = action.payload.scrollIndex;
    },
  },
});

export const {
  setDarkMode,
  toggleDarkMode,
  setTextSize,
  setCountry,
  setLanguage,
  setAiSummaries,
  setOfflineReading,
  setDataSaver,
  setHideRead,
  settingsRestored,
  saveLastPosition,
} = settingsSlice.actions;

// ─── Selectors ─────────────────────────────────────────────────

/** Reading size, falling back to the default for older persisted settings */
export const selectTextSize = (state: {
  settings: SettingsState;
}): TextSizeOption => {
  const stored = state.settings.textSize;
  return stored && stored in TEXT_SCALE ? stored : DEFAULT_TEXT_SIZE;
};

/** Whether article pages ask for an AI summary; on unless turned off */
export const selectAiSummaries = (state: {
  settings: SettingsState;
}): boolean => state.settings.aiSummaries !== false;

/** Whether saving an article also stores its text; on unless turned off */
export const selectOfflineReading = (state: {
  settings: SettingsState;
}): boolean => state.settings.offlineReading !== false;

/** Whether photographs are left out; off unless turned on */
export const selectDataSaver = (state: { settings: SettingsState }): boolean =>
  state.settings.dataSaver === true;

/** Whether opened stories are left out of the feeds; off unless turned on */
export const selectHideRead = (state: { settings: SettingsState }): boolean =>
  state.settings.hideRead === true;

/** Country and language, with defaults for older or unknown stored values */
export const selectCountry = (state: { settings: SettingsState }): string =>
  normalizeEdition(state.settings).country;

export const selectLanguage = (state: { settings: SettingsState }): string =>
  normalizeEdition(state.settings).language;

/** The edition as one string; stable, so safe to select and to key caches */
export const selectEditionKey = (state: { settings: SettingsState }): string =>
  editionKey(state.settings);

/** Build the edition from the two selected strings (memoize at the caller) */
export function toEdition(country: string, language: string): Edition {
  return { country, language };
}

export default settingsSlice.reducer;
