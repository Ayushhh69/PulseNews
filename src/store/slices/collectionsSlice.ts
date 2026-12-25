/**
 * Collections slice - named lists of saved articles, and the reader's own
 * note on an article. PERSISTED via redux-persist; kept on the device only.
 *
 * A list holds article ids. The articles themselves live in the bookmarks
 * slice: adding an article to a list saves it first (see the screens), and
 * a list shows only the ids that are still saved, so un-saving and then
 * undoing brings the article back into its lists.
 */
import { createSlice, PayloadAction } from '@reduxjs/toolkit';

export const MAX_LISTS = 30;
export const MAX_LIST_NAME = 60;
export const MAX_NOTE_LENGTH = 2000;

export interface Collection {
  id: string;
  name: string;
  /** ISO 8601 */
  createdAt: string;
  /** Newest addition first */
  articleIds: string[];
}

export interface CollectionsState {
  lists: Collection[];
  /** The reader's note by article id */
  notes: Record<string, string>;
}

export const collectionsInitialState: CollectionsState = {
  lists: [],
  notes: {},
};

export function normalizeListName(input: string): string {
  return input.replace(/\s+/g, ' ').trim().slice(0, MAX_LIST_NAME).trim();
}

const sameName = (a: string, b: string): boolean =>
  a.toLowerCase() === b.toLowerCase();

const collectionsSlice = createSlice({
  name: 'collections',
  initialState: collectionsInitialState,
  reducers: {
    createList: {
      reducer(
        state,
        action: PayloadAction<{ id: string; name: string; createdAt: string }>,
      ) {
        const name = normalizeListName(action.payload.name);
        if (
          !name ||
          state.lists.length >= MAX_LISTS ||
          state.lists.some(l => sameName(l.name, name))
        ) {
          return;
        }
        state.lists.unshift({
          id: action.payload.id,
          name,
          createdAt: action.payload.createdAt,
          articleIds: [],
        });
      },
      prepare(name: string, id?: string, createdAt?: string) {
        const at = createdAt ?? new Date().toISOString();
        return {
          payload: {
            id:
              id ??
              `list-${Date.parse(at).toString(36)}-${Math.random()
                .toString(36)
                .slice(2, 8)}`,
            name,
            createdAt: at,
          },
        };
      },
    },
    renameList(state, action: PayloadAction<{ id: string; name: string }>) {
      const name = normalizeListName(action.payload.name);
      const list = state.lists.find(l => l.id === action.payload.id);
      if (
        !list ||
        !name ||
        state.lists.some(l => l.id !== list.id && sameName(l.name, name))
      ) {
        return;
      }
      list.name = name;
    },
    deleteList(state, action: PayloadAction<string>) {
      state.lists = state.lists.filter(l => l.id !== action.payload);
    },
    /** Put a deleted list back where it was (the undo of deleteList) */
    restoreList(
      state,
      action: PayloadAction<{ list: Collection; index: number }>,
    ) {
      const { list, index } = action.payload;
      if (
        state.lists.length >= MAX_LISTS ||
        state.lists.some(l => l.id === list.id || sameName(l.name, list.name))
      ) {
        return;
      }
      state.lists.splice(
        Math.max(0, Math.min(index, state.lists.length)),
        0,
        list,
      );
    },
    addToList(
      state,
      action: PayloadAction<{ listId: string; articleId: string }>,
    ) {
      const list = state.lists.find(l => l.id === action.payload.listId);
      if (list && !list.articleIds.includes(action.payload.articleId)) {
        list.articleIds.unshift(action.payload.articleId);
      }
    },
    removeFromList(
      state,
      action: PayloadAction<{ listId: string; articleId: string }>,
    ) {
      const list = state.lists.find(l => l.id === action.payload.listId);
      if (list) {
        list.articleIds = list.articleIds.filter(
          id => id !== action.payload.articleId,
        );
      }
    },
    setNote(state, action: PayloadAction<{ articleId: string; text: string }>) {
      const text = action.payload.text.slice(0, MAX_NOTE_LENGTH);
      if (text.trim() === '') {
        delete state.notes[action.payload.articleId];
      } else {
        state.notes[action.payload.articleId] = text;
      }
    },
    /** Replace everything from a backup file (already validated) */
    collectionsRestored(_state, action: PayloadAction<CollectionsState>) {
      return action.payload;
    },
  },
});

export const {
  createList,
  renameList,
  deleteList,
  restoreList,
  addToList,
  removeFromList,
  setNote,
  collectionsRestored,
} = collectionsSlice.actions;

// ─── Selectors ─────────────────────────────────────────────────
// Each falls back: a store persisted before this slice existed rehydrates
// without it.

const NO_LISTS: Collection[] = [];
const NO_NOTES: Record<string, string> = {};

type WithCollections = { collections?: Partial<CollectionsState> };

export const selectLists = (state: WithCollections): Collection[] =>
  state.collections?.lists ?? NO_LISTS;

export const selectNotes = (state: WithCollections): Record<string, string> =>
  state.collections?.notes ?? NO_NOTES;

export const selectNote = (state: WithCollections, articleId: string): string =>
  state.collections?.notes?.[articleId] ?? '';

export const selectList = (
  state: WithCollections,
  listId: string,
): Collection | undefined => selectLists(state).find(l => l.id === listId);

/** The articles of a list that are still saved, in the list's order */
export function articlesOfList<T extends { id: string }>(
  list: Collection | undefined,
  saved: readonly T[],
): T[] {
  if (!list) {
    return [];
  }
  const byId = new Map(saved.map(a => [a.id, a]));
  return list.articleIds
    .map(id => byId.get(id))
    .filter((a): a is T => a !== undefined);
}

export default collectionsSlice.reducer;
