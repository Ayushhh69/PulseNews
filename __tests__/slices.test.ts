import settingsReducer, {
  selectTextSize,
  setTextSize,
  setDarkMode,
} from '../src/store/slices/settingsSlice';
import bookmarksReducer, {
  addBookmark,
  removeBookmark,
  clearAllBookmarks,
  restoreBookmarks,
} from '../src/store/slices/bookmarksSlice';
import historyReducer, {
  markAsRead,
  addToRecentlyViewed,
  clearHistory,
  restoreHistory,
} from '../src/store/slices/historySlice';
import type { Article } from '../src/types/article';

const article = (id: string): Article => ({
  id,
  title: `Title ${id}`,
  description: '',
  content: '',
  url: `https://example.test/${id}`,
  imageUrl: null,
  source: 'Source',
  author: null,
  publishedAt: '2026-01-01T10:00:00Z',
  category: 'general',
  apiSource: 'gnews',
});

describe('settings slice', () => {
  it('defaults the text size', () => {
    const state = settingsReducer(undefined, { type: '@@init' });
    expect(selectTextSize({ settings: state })).toBe('default');
  });

  it('reads settings persisted before text size existed', () => {
    // The shape redux-persist stored before this field was added.
    const persisted = {
      darkMode: 'dark' as const,
      lastCategory: 'science',
      lastScrollIndex: 4,
    };
    expect(selectTextSize({ settings: persisted })).toBe('default');

    const next = settingsReducer(persisted, setTextSize('large'));
    expect(selectTextSize({ settings: next })).toBe('large');
    expect(next.darkMode).toBe('dark');
    expect(next.lastCategory).toBe('science');
    expect(next.lastScrollIndex).toBe(4);
  });

  it('falls back when the stored text size is not one it knows', () => {
    const odd = {
      darkMode: 'system' as const,
      lastCategory: 'general',
      lastScrollIndex: 0,
      textSize: 'enormous' as never,
    };
    expect(selectTextSize({ settings: odd })).toBe('default');
  });

  it('sets the appearance', () => {
    const state = settingsReducer(undefined, setDarkMode('light'));
    expect(state.darkMode).toBe('light');
  });
});

describe('bookmarks slice', () => {
  const saved = ['a', 'b', 'c'].reduce(
    (state, id) => bookmarksReducer(state, addBookmark(article(id))),
    bookmarksReducer(undefined, { type: '@@init' }),
  );
  // addBookmark puts the newest first: c, b, a

  it('restores a removed bookmark to its old place with its old date', () => {
    const index = saved.savedArticles.findIndex(a => a.id === 'b');
    const removed = saved.savedArticles[index];
    const without = bookmarksReducer(saved, removeBookmark('b'));
    expect(without.savedArticles.map(a => a.id)).toEqual(['c', 'a']);

    const restored = bookmarksReducer(
      without,
      restoreBookmarks([{ article: removed, index }]),
    );
    expect(restored.savedArticles.map(a => a.id)).toEqual(['c', 'b', 'a']);
    expect(restored.savedArticles[1].bookmarkedAt).toBe(removed.bookmarkedAt);
  });

  it('restores a cleared list in its original order', () => {
    const entries = saved.savedArticles.map((a, index) => ({
      article: a,
      index,
    }));
    const cleared = bookmarksReducer(saved, clearAllBookmarks());
    expect(cleared.savedArticles).toEqual([]);

    const restored = bookmarksReducer(
      cleared,
      restoreBookmarks([...entries].reverse()),
    );
    expect(restored.savedArticles.map(a => a.id)).toEqual(['c', 'b', 'a']);
  });

  it('does not duplicate an article saved again before the undo', () => {
    const removed = saved.savedArticles[0];
    const without = bookmarksReducer(saved, removeBookmark('c'));
    const savedAgain = bookmarksReducer(without, addBookmark(article('c')));
    const restored = bookmarksReducer(
      savedAgain,
      restoreBookmarks([{ article: removed, index: 0 }]),
    );
    expect(restored.savedArticles.filter(a => a.id === 'c')).toHaveLength(1);
  });
});

describe('history slice', () => {
  it('restores a cleared history', () => {
    let state = historyReducer(undefined, { type: '@@init' });
    state = historyReducer(state, markAsRead('a'));
    state = historyReducer(state, addToRecentlyViewed(article('a')));
    const snapshot = {
      readArticleIds: state.readArticleIds,
      recentlyViewed: state.recentlyViewed,
    };

    const cleared = historyReducer(state, clearHistory());
    expect(cleared.readArticleIds).toEqual([]);
    expect(cleared.recentlyViewed).toEqual([]);

    const restored = historyReducer(cleared, restoreHistory(snapshot));
    expect(restored.readArticleIds).toEqual(['a']);
    expect(restored.recentlyViewed.map(a => a.id)).toEqual(['a']);
  });
});
