/**
 * BookmarksScreen - Displays saved articles for offline reading, and the
 * recently read articles kept by the history slice.
 *
 * Removing or clearing is never a dialog: a removal happens at once and
 * offers Undo, and clearing a whole list asks first in a notice on the
 * page. Both work the same on iOS, Android and the web (where
 * Alert.alert does nothing).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  FlatList,
  ScrollView,
  StyleSheet,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../hooks/useTheme';
import { useLayout } from '../hooks/useLayout';
import { useAppDispatch } from '../hooks/useAppDispatch';
import { useAppSelector } from '../hooks/useAppSelector';
import {
  addBookmark,
  removeBookmark,
  clearAllBookmarks,
  restoreBookmarks,
  selectBookmarks,
} from '../store/slices/bookmarksSlice';
import {
  clearHistory,
  restoreHistory,
  selectRecentlyViewed,
} from '../store/slices/historySlice';
import ArticleCard from '../components/ArticleCard';
import EmptyState from '../components/EmptyState';
import AppText from '../components/AppText';
import Button from '../components/Button';
import Segmented from '../components/Segmented';
import StatusNotice from '../components/StatusNotice';
import { layout, space } from '../constants/colors';
import { APP_CONFIG } from '../constants/config';
import type { Article, BookmarkedArticle } from '../types/article';
import type { BookmarksScreenProps } from '../navigation/types';
import ScreenHeader from '../components/ScreenHeader';
import SearchBar from '../components/SearchBar';
import InlineField from '../components/InlineField';
import NavRow from '../components/NavRow';
import {
  MAX_LISTS,
  MAX_LIST_NAME,
  articlesOfList,
  createList,
  normalizeListName,
  selectLists,
  selectNotes,
} from '../store/slices/collectionsSlice';
import { filterByText } from '../utils/searchFilters';

type ListView = 'saved' | 'lists' | 'history';

/** A list this long gets a field to find an article in it */
const FILTER_FROM = 6;

/** How long an Undo stays on offer */
const UNDO_MS = 8000;

interface UndoState {
  title: string;
  message?: string;
  restore: () => void;
}

const BookmarksScreen: React.FC<BookmarksScreenProps> = ({ navigation }) => {
  const { colors } = useTheme();
  const { columns, columnGap, itemWidth, container } = useLayout();
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const bookmarks = useAppSelector(selectBookmarks);
  const recentlyViewed = useAppSelector(selectRecentlyViewed);
  const readArticleIds = useAppSelector(state => state.history.readArticleIds);

  const lists = useAppSelector(selectLists);
  const notes = useAppSelector(selectNotes);
  const [view, setView] = useState<ListView>('saved');
  const [filter, setFilter] = useState('');
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [undo, setUndo] = useState<UndoState | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ArticleCard is memoized on the article and its saved state, so a row can
  // hold an older copy of the handler below. The handler therefore reads the
  // current list through a ref instead of closing over it.
  const bookmarksRef = useRef(bookmarks);
  bookmarksRef.current = bookmarks;

  const offerUndo = useCallback((next: UndoState) => {
    if (undoTimer.current) {
      clearTimeout(undoTimer.current);
    }
    setUndo(next);
    undoTimer.current = setTimeout(() => setUndo(null), UNDO_MS);
  }, []);

  const dismissUndo = useCallback(() => {
    if (undoTimer.current) {
      clearTimeout(undoTimer.current);
      undoTimer.current = null;
    }
    setUndo(null);
  }, []);

  useEffect(
    () => () => {
      if (undoTimer.current) {
        clearTimeout(undoTimer.current);
      }
    },
    [],
  );

  const handleViewChange = useCallback((next: ListView) => {
    setView(next);
    setFilter('');
    setConfirmingClear(false);
  }, []);

  const handleArticlePress = useCallback(
    (article: Article) => {
      navigation.navigate('ArticleDetail', { article });
    },
    [navigation],
  );

  const handleRemoveBookmark = useCallback(
    (article: Article) => {
      const current = bookmarksRef.current;
      const index = current.findIndex(a => a.id === article.id);
      if (index === -1) {
        // In the history list the same control saves an unsaved article.
        dispatch(addBookmark(article));
        return;
      }
      const removed = current[index];
      dispatch(removeBookmark(article.id));
      offerUndo({
        title: 'Removed from saved',
        message: article.title,
        restore: () =>
          dispatch(restoreBookmarks([{ article: removed, index }])),
      });
    },
    [dispatch, offerUndo],
  );

  const handleClearAll = useCallback(() => {
    dismissUndo();
    setConfirmingClear(true);
  }, [dismissUndo]);

  const handleConfirmClear = useCallback(() => {
    setConfirmingClear(false);
    if (view === 'saved') {
      const removed = bookmarks.map((article, index) => ({ article, index }));
      dispatch(clearAllBookmarks());
      offerUndo({
        title: `Removed ${removed.length} saved article${
          removed.length !== 1 ? 's' : ''
        }`,
        restore: () => dispatch(restoreBookmarks(removed)),
      });
    } else {
      const snapshot = { readArticleIds, recentlyViewed };
      dispatch(clearHistory());
      offerUndo({
        title: 'Reading history cleared',
        restore: () => dispatch(restoreHistory(snapshot)),
      });
    }
  }, [dispatch, view, bookmarks, readArticleIds, recentlyViewed, offerUndo]);

  const bookmarkedIds = new Set(bookmarks.map(b => b.id));
  const showingSaved = view === 'saved';
  const showingLists = view === 'lists';
  const allItems: Article[] = showingSaved ? bookmarks : recentlyViewed;
  const items = filterByText(allItems, filter, notes);

  const handleCreateList = (text: string): string | void => {
    const name = normalizeListName(text);
    if (lists.some(l => l.name.toLowerCase() === name.toLowerCase())) {
      return `There is already a list called ${name}.`;
    }
    dispatch(createList(name));
  };

  const renderItem = useCallback(
    ({ item }: { item: Article | BookmarkedArticle }) => (
      <ArticleCard
        article={item}
        onPress={handleArticlePress}
        onBookmarkPress={handleRemoveBookmark}
        isBookmarked={showingSaved || bookmarkedIds.has(item.id)}
        width={itemWidth}
      />
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      handleArticlePress,
      handleRemoveBookmark,
      itemWidth,
      showingSaved,
      bookmarks,
    ],
  );

  const keyExtractor = useCallback(
    (item: Article) => `${showingSaved ? 'bm' : 'hist'}-${item.id}`,
    [showingSaved],
  );

  const countText = showingSaved
    ? `${bookmarks.length} saved article${bookmarks.length !== 1 ? 's' : ''}`
    : `${recentlyViewed.length} recently read article${
        recentlyViewed.length !== 1 ? 's' : ''
      }`;

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: colors.background, paddingTop: insets.top },
      ]}
    >
      <StatusBar
        barStyle={colors.statusBar}
        backgroundColor={colors.background}
      />
      <View style={[styles.header, container]}>
        <ScreenHeader
          title="Saved"
          root
          action={
            !showingLists && allItems.length > 0 ? (
              <Button
                variant="quiet"
                destructive
                label={showingSaved ? 'Clear all' : 'Clear history'}
                accessibilityLabel={
                  showingSaved
                    ? 'Clear all saved articles'
                    : 'Clear the reading history'
                }
                onPress={handleClearAll}
              />
            ) : undefined
          }
        />

        <View style={styles.viewRow}>
          <Segmented<ListView>
            label="Which list to show"
            value={view}
            onChange={handleViewChange}
            options={[
              { value: 'saved', label: 'Articles' },
              { value: 'lists', label: 'Lists' },
              { value: 'history', label: 'History' },
            ]}
          />
          {!showingLists && allItems.length > 0 && (
            <AppText variant="meta" color="textTertiary">
              {filter.trim()
                ? `${items.length} of ${allItems.length} match`
                : countText}
            </AppText>
          )}
        </View>

        {!showingLists && allItems.length >= FILTER_FROM ? (
          <View style={styles.filter}>
            <SearchBar
              value={filter}
              onChangeText={setFilter}
              autoFocus={false}
              placeholder={
                showingSaved
                  ? 'Find in saved: headline, source or note'
                  : 'Find in history'
              }
            />
          </View>
        ) : null}

        {confirmingClear && allItems.length > 0 && !showingLists && (
          <StatusNotice
            title={
              showingSaved
                ? `Remove all ${bookmarks.length} saved article${
                    bookmarks.length !== 1 ? 's' : ''
                  }?`
                : 'Clear the reading history?'
            }
            message={
              showingSaved
                ? undefined
                : 'Read marks on the feed are cleared with it.'
            }
            actions={[
              { label: 'Cancel', onPress: () => setConfirmingClear(false) },
              {
                label: showingSaved ? 'Remove all' : 'Clear history',
                destructive: true,
                onPress: handleConfirmClear,
              },
            ]}
          />
        )}

        {undo && (
          <StatusNotice
            title={undo.title}
            message={undo.message}
            actions={[
              {
                label: 'Undo',
                onPress: () => {
                  undo.restore();
                  dismissUndo();
                },
              },
            ]}
          />
        )}
      </View>
      {showingLists ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={[container, styles.listContent]}>
            <View style={styles.listsColumn}>
              <InlineField
                label="Name of a new list"
                placeholder="New list, e.g. Weekend reading"
                actionLabel="Create"
                maxLength={MAX_LIST_NAME}
                disabled={lists.length >= MAX_LISTS}
                onSubmit={handleCreateList}
              />
              {lists.length === 0 ? (
                <EmptyState
                  title="No lists yet"
                  message="A list gathers saved articles under a name: a trip, a project, a subject. Add articles to one from the article page, add your own notes, and export the list as Markdown or text."
                />
              ) : (
                <View accessibilityRole="list" style={styles.listRows}>
                  {lists.map(list => {
                    const count = articlesOfList(list, bookmarks).length;
                    return (
                      <NavRow
                        key={list.id}
                        label={list.name}
                        detail={`${count} ${
                          count === 1 ? 'article' : 'articles'
                        }`}
                        onPress={() =>
                          navigation.navigate('Collection', { listId: list.id })
                        }
                      />
                    );
                  })}
                </View>
              )}
            </View>
          </View>
        </ScrollView>
      ) : (
        <FlatList
          key={`bookmarks-${view}-${columns}`}
          data={items}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          numColumns={columns}
          columnWrapperStyle={columns > 1 ? { gap: columnGap } : undefined}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            filter.trim() ? (
              <EmptyState
                title="Nothing matches"
                message={`No ${
                  showingSaved ? 'saved article' : 'article in your history'
                } has “${filter.trim()}” in its headline, source or note.`}
                actionLabel="Clear the filter"
                onAction={() => setFilter('')}
              />
            ) : showingSaved ? (
              <EmptyState
                title="Nothing saved yet"
                message="Save articles to read them later, even offline."
              />
            ) : (
              <EmptyState
                title="Nothing read yet"
                message={`Articles you open are kept here, the last ${APP_CONFIG.MAX_RECENT_VIEWED}, and can be reopened offline.`}
              />
            )
          }
          removeClippedSubviews={true}
          maxToRenderPerBatch={10}
          windowSize={5}
          contentContainerStyle={[styles.listContent, container]}
          showsVerticalScrollIndicator={false}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingBottom: space.xs },
  filter: { maxWidth: layout.measure, marginTop: space.sm },
  listsColumn: {
    maxWidth: layout.measure,
    width: '100%',
    paddingTop: space.sm,
  },
  listRows: { marginTop: space.md },
  viewRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space.md,
    marginTop: space.sm,
  },
  listContent: { paddingBottom: space.xl, flexGrow: 1 },
});

export default BookmarksScreen;
