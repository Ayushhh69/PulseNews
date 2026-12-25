/**
 * Bookmarks slice - manages saved articles for offline access.
 * PERSISTED via redux-persist.
 */
import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import type { Article, BookmarkedArticle } from '../../types/article';

interface BookmarksState {
  /** Saved articles with full data for offline access */
  savedArticles: BookmarkedArticle[];
}

const initialState: BookmarksState = {
  savedArticles: [],
};

const bookmarksSlice = createSlice({
  name: 'bookmarks',
  initialState,
  reducers: {
    addBookmark(state, action: PayloadAction<Article>) {
      const article = action.payload;
      // Don't add if already bookmarked
      const exists = state.savedArticles.some(a => a.id === article.id);
      if (!exists) {
        state.savedArticles.unshift({
          ...article,
          bookmarkedAt: new Date().toISOString(),
        });
      }
    },
    removeBookmark(state, action: PayloadAction<string>) {
      state.savedArticles = state.savedArticles.filter(
        a => a.id !== action.payload,
      );
    },
    clearAllBookmarks(state) {
      state.savedArticles = [];
    },
    /**
     * Put removed bookmarks back where they were (the undo of a removal).
     * Each entry keeps its original bookmarkedAt and returns to its old
     * index; one that is already saved again is skipped.
     */
    restoreBookmarks(
      state,
      action: PayloadAction<{ article: BookmarkedArticle; index: number }[]>,
    ) {
      const entries = [...action.payload].sort((a, b) => a.index - b.index);
      for (const { article, index } of entries) {
        if (state.savedArticles.some(a => a.id === article.id)) {
          continue;
        }
        const position = Math.max(
          0,
          Math.min(index, state.savedArticles.length),
        );
        state.savedArticles.splice(position, 0, article);
      }
    },
    /** Replace the list from a backup that was merged with it */
    bookmarksRestored(state, action: PayloadAction<BookmarkedArticle[]>) {
      state.savedArticles = action.payload;
    },
  },
});

export const {
  bookmarksRestored,
  addBookmark,
  removeBookmark,
  clearAllBookmarks,
  restoreBookmarks,
} = bookmarksSlice.actions;

// ─── Selectors ─────────────────────────────────────────────────

/** Check if an article is bookmarked */
export const selectIsBookmarked = (
  state: { bookmarks: BookmarksState },
  articleId: string,
): boolean => state.bookmarks.savedArticles.some(a => a.id === articleId);

/** Get all bookmarked articles */
export const selectBookmarks = (state: { bookmarks: BookmarksState }) =>
  state.bookmarks.savedArticles;

/** Get bookmark count */
export const selectBookmarkCount = (state: { bookmarks: BookmarksState }) =>
  state.bookmarks.savedArticles.length;

export default bookmarksSlice.reducer;
