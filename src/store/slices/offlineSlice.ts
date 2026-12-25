/**
 * Offline slice - the index of offline copies: which saved articles have
 * their text (and image) stored on the device, and how much room they take.
 * PERSISTED via redux-persist. The text and images themselves are not in
 * Redux; they sit under their own storage keys (src/utils/offlineStore.ts)
 * so the persisted state stays small.
 */
import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import type { OfflineEntry } from '../../utils/offlineBudget';
import { totalSize } from '../../utils/offlineBudget';

export interface OfflineState {
  entries: Record<string, OfflineEntry>;
}

const initialState: OfflineState = {
  entries: {},
};

const offlineSlice = createSlice({
  name: 'offline',
  initialState,
  reducers: {
    /** A copy is being made, or was made: record its state */
    offlineEntrySet(state, action: PayloadAction<OfflineEntry>) {
      state.entries[action.payload.id] = action.payload;
    },
    /**
     * Copies were removed from the device to make room or by the reader.
     * The entries stay, marked 'removed', so they are not fetched again
     * behind the reader's back.
     */
    offlineCopiesRemoved(state, action: PayloadAction<string[]>) {
      for (const id of action.payload) {
        const entry = state.entries[id];
        if (entry) {
          entry.status = 'removed';
          entry.textChars = 0;
          entry.imageChars = 0;
        }
      }
    },
    /** The articles are no longer saved: forget their entries */
    offlineEntriesForgotten(state, action: PayloadAction<string[]>) {
      for (const id of action.payload) {
        delete state.entries[id];
      }
    },
  },
});

export const { offlineEntrySet, offlineCopiesRemoved, offlineEntriesForgotten } =
  offlineSlice.actions;

type WithOffline = { offline?: Partial<OfflineState> };

const NO_ENTRIES: Record<string, OfflineEntry> = {};

export const selectOfflineEntries = (
  state: WithOffline,
): Record<string, OfflineEntry> => state.offline?.entries ?? NO_ENTRIES;

export const selectOfflineEntry = (
  state: WithOffline,
  id: string,
): OfflineEntry | null => selectOfflineEntries(state)[id] ?? null;

/** How many articles have their full text stored, and the room in use */
export const selectOfflineUsage = (
  state: WithOffline,
): { fullCount: number; chars: number } => {
  const entries = Object.values(selectOfflineEntries(state));
  return {
    fullCount: entries.filter(entry => entry.status === 'full').length,
    chars: totalSize(entries),
  };
};

export default offlineSlice.reducer;
