/**
 * SearchScreen - Search for articles with debounced input.
 * Shows recent searches when input is empty.
 */
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  View,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../hooks/useTheme';
import { useLayout } from '../hooks/useLayout';
import { useAppDispatch } from '../hooks/useAppDispatch';
import { useAppSelector } from '../hooks/useAppSelector';
import { useDebounce } from '../hooks/useDebounce';
import { useEdition } from '../hooks/useEdition';
import { useVisibleArticles } from '../hooks/useVisibleArticles';
import {
  performSearch,
  setQuery,
  clearSearch,
  addRecentSearch,
  removeRecentSearch,
  clearRecentSearches,
} from '../store/slices/searchSlice';
import { addBookmark, removeBookmark } from '../store/slices/bookmarksSlice';
import { APP_CONFIG } from '../constants/config';
import SearchBar from '../components/SearchBar';
import ArticleCard from '../components/ArticleCard';
import LoadingIndicator from '../components/LoadingIndicator';
import EmptyState from '../components/EmptyState';
import AppText from '../components/AppText';
import Button from '../components/Button';
import Segmented from '../components/Segmented';
import { describeFailure } from '../utils/feedError';
import {
  listSources,
  refineResults,
  type SearchSortOrder,
} from '../utils/searchFilters';
import { clusterArticles, type StoryCluster } from '../utils/deduplication';
import { layout, rule, space } from '../constants/colors';
import type { Article } from '../types/article';
import type { SearchScreenProps } from '../navigation/types';
import ScreenHeader from '../components/ScreenHeader';
import ChoiceList from '../components/ChoiceList';
import {
  SEARCH_RANGES,
  type SearchOptions,
  type SearchRange,
} from '../utils/searchOptions';
import {
  followTopic,
  removeSavedSearch,
  saveSearch,
  selectFollowedTopics,
  selectSavedSearches,
  unfollowTopic,
} from '../store/slices/preferencesSlice';
import { isFollowing } from '../utils/personalization';

type SortChoice = SearchSortOrder | 'relevance';

const RANGE_CHOICES = SEARCH_RANGES.map(r => ({
  code: r.value,
  label: r.label,
}));

const SearchScreen: React.FC<SearchScreenProps> = ({ navigation }) => {
  const { colors } = useTheme();
  const { columns, columnGap, itemWidth, container } = useLayout();
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();

  const {
    query,
    results: loadedResults,
    page,
    hasMore,
    loading,
    loadingMore,
    error,
    errorKind,
    recentSearches,
  } = useAppSelector(state => state.search);
  const bookmarks = useAppSelector(state => state.bookmarks.savedArticles);
  const bookmarkedIds = useMemo(
    () => new Set(bookmarks.map(b => b.id)),
    [bookmarks],
  );

  // Country and language of the news; part of every request and cache key
  const edition = useEdition();
  // Results without those from muted publishers
  const results = useVisibleArticles(loadedResults);

  // Debounce the search query
  const debouncedQuery = useDebounce(query, APP_CONFIG.SEARCH_DEBOUNCE_MS);

  // Sort and source filter over the results already loaded. "Most
  // relevant" and the date range are asked of the services themselves.
  const [sortOrder, setSortOrder] = useState<SortChoice>('newest');
  const [range, setRange] = useState<SearchRange>('any');
  const options = useMemo<SearchOptions>(
    () => ({
      range,
      order: sortOrder === 'relevance' ? 'relevance' : 'newest',
    }),
    [range, sortOrder],
  );
  const serverOrder = options.order;
  const savedSearches = useAppSelector(selectSavedSearches);
  const followedTopics = useAppSelector(selectFollowedTopics);
  const staleKind = useAppSelector(state => state.search.staleKind);
  const trimmedQuery = query.trim();
  const isSaved = savedSearches.some(
    q => q.toLowerCase() === trimmedQuery.toLowerCase(),
  );
  const [sourceFilter, setSourceFilter] = useState<string | null>(null);

  const sources = useMemo(() => listSources(results), [results]);
  const visibleResults = useMemo(
    () =>
      sortOrder === 'relevance'
        ? // The services' ranking is the order; only the source filter applies
          sourceFilter
          ? results.filter(article => article.source === sourceFilter)
          : results
        : refineResults(results, sortOrder, sourceFilter),
    [results, sortOrder, sourceFilter],
  );

  // One row per story; a story reported by several publishers says so.
  // With a single source chosen the rows are that publisher's articles.
  const visibleStories = useMemo(
    () => clusterArticles(visibleResults),
    [visibleResults],
  );

  // A new query, or results that no longer hold the chosen source, clear it
  useEffect(() => {
    if (sourceFilter && !sources.includes(sourceFilter)) {
      setSourceFilter(null);
    }
  }, [sources, sourceFilter]);

  // Trigger search when debounced query changes
  useEffect(() => {
    if (debouncedQuery.trim().length >= 2) {
      dispatch(
        performSearch({
          query: debouncedQuery.trim(),
          page: 1,
          edition,
          options: { range, order: serverOrder },
        }),
      );
      dispatch(addRecentSearch(debouncedQuery.trim()));
    }
  }, [debouncedQuery, dispatch, edition, range, serverOrder]);

  // ─── Handlers ──────────────────────────────────────────────

  const handleQueryChange = useCallback(
    (text: string) => {
      dispatch(setQuery(text));
      if (text === '') {
        dispatch(clearSearch());
      }
    },
    [dispatch],
  );

  const handleRecentSearchPress = useCallback(
    (searchQuery: string) => {
      // Setting the query is enough: the effect above searches for it
      dispatch(setQuery(searchQuery));
    },
    [dispatch],
  );

  const handleArticlePress = useCallback(
    (article: Article) => {
      navigation.navigate('ArticleDetail', { article });
    },
    [navigation],
  );

  // Cards are memoized and can hold an older handler, so the handler reads
  // the current stories through a ref instead of closing over them.
  const storiesRef = useRef(visibleStories);
  storiesRef.current = visibleStories;

  const handleSourcesPress = useCallback(
    (article: Article) => {
      const story = storiesRef.current.find(s => s.id === article.id);
      if (story) {
        navigation.navigate('StorySources', { articles: story.articles });
      }
    },
    [navigation],
  );

  const handleBookmarkPress = useCallback(
    (article: Article) => {
      if (bookmarkedIds.has(article.id)) {
        dispatch(removeBookmark(article.id));
      } else {
        dispatch(addBookmark(article));
      }
    },
    [dispatch, bookmarkedIds],
  );

  const loadNextPage = useCallback(() => {
    if (!loadingMore && hasMore && !loading && query.trim()) {
      dispatch(
        performSearch({
          query: query.trim(),
          page: page + 1,
          edition,
          options,
        }),
      );
    }
  }, [dispatch, loadingMore, hasMore, loading, query, page, edition, options]);

  const handleLoadMore = useCallback(() => {
    // A filtered list can be short enough to sit at its end permanently;
    // loading on scroll would then request page after page. With a source
    // chosen, or after a failure, more results are asked for by hand.
    if (sourceFilter || error) {
      return;
    }
    loadNextPage();
  }, [sourceFilter, error, loadNextPage]);

  // ─── Render Functions ──────────────────────────────────────

  const renderItem = useCallback(
    ({ item }: { item: StoryCluster<Article> }) => (
      <ArticleCard
        article={item.primary}
        onPress={handleArticlePress}
        onBookmarkPress={handleBookmarkPress}
        isBookmarked={bookmarkedIds.has(item.primary.id)}
        width={itemWidth}
        sourceCount={item.sources.length}
        onSourcesPress={handleSourcesPress}
      />
    ),
    [
      handleArticlePress,
      handleBookmarkPress,
      handleSourcesPress,
      bookmarkedIds,
      itemWidth,
    ],
  );

  const keyExtractor = useCallback(
    (item: StoryCluster<Article>) => `search-${item.id}`,
    [],
  );

  const renderFooter = useCallback(() => {
    if (loadingMore) {
      return <LoadingIndicator variant="spinner" />;
    }
    if (results.length === 0) {
      return null;
    }
    if (hasMore && (sourceFilter || error)) {
      return (
        <View style={styles.listFooter}>
          <Button
            variant="ghost"
            label="Load more results"
            onPress={loadNextPage}
          />
        </View>
      );
    }
    if (!hasMore) {
      return (
        <View style={styles.listFooter}>
          <AppText variant="meta" color="textTertiary">
            End of the results.
          </AppText>
        </View>
      );
    }
    return null;
  }, [loadingMore, results.length, hasMore, sourceFilter, error, loadNextPage]);

  const renderEmpty = useCallback(() => {
    if (loading) return null;
    if (!query.trim()) return null;
    if (error) {
      return (
        <EmptyState
          title="Search failed"
          message={describeFailure(errorKind ?? 'unavailable').advice}
          actionLabel="Try again"
          onAction={() =>
            dispatch(
              performSearch({ query: query.trim(), page: 1, edition, options }),
            )
          }
        />
      );
    }
    if (results.length === 0 && debouncedQuery.trim().length >= 2) {
      return (
        <EmptyState
          title="No results found"
          message={`We couldn't find any articles matching "${query}"`}
        />
      );
    }
    return null;
  }, [
    loading,
    query,
    error,
    errorKind,
    results.length,
    debouncedQuery,
    dispatch,
    edition,
    options,
  ]);

  // ─── Sort and source filter ────────────────────────────────

  const renderRefine = () => {
    if (results.length === 0 && range === 'any') {
      return null;
    }
    const countText =
      visibleResults.length === results.length
        ? `${results.length} loaded`
        : `${visibleResults.length} of ${results.length} loaded`;

    return (
      <View style={[container, styles.refine]}>
        <View style={styles.refineRow}>
          <Segmented<SortChoice>
            label="Sort results"
            value={sortOrder}
            onChange={setSortOrder}
            options={[
              { value: 'newest', label: 'Newest' },
              { value: 'oldest', label: 'Oldest' },
              { value: 'relevance', label: 'Most relevant' },
            ]}
          />
          <AppText
            variant="meta"
            color="textTertiary"
            accessibilityLiveRegion="polite"
          >
            {staleKind ? `Kept copy, ${countText}` : countText}
          </AppText>
        </View>
        <View style={styles.refineRow}>
          <ChoiceList
            label="Published"
            options={RANGE_CHOICES}
            value={range}
            onChange={code => setRange(code as SearchRange)}
          />
          <Button
            variant="quiet"
            selected={isSaved}
            label={isSaved ? 'Search saved' : 'Save this search'}
            style={styles.saveSearch}
            accessibilityLabel={
              isSaved
                ? `Remove ${trimmedQuery} from saved searches`
                : `Save the search ${trimmedQuery}`
            }
            onPress={() =>
              dispatch(
                isSaved
                  ? removeSavedSearch(trimmedQuery)
                  : saveSearch(trimmedQuery),
              )
            }
          />
        </View>
        {sources.length > 1 && (
          <ScrollView
            horizontal
            accessibilityRole="tablist"
            accessibilityLabel="Filter by source"
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.sourceRow}
            style={[styles.sourceScroll, { borderBottomColor: colors.border }]}
          >
            {[null, ...sources].map(source => {
              const isActive = source === sourceFilter;
              return (
                <Pressable
                  key={source ?? 'all-sources'}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isActive }}
                  onPress={() => setSourceFilter(source)}
                  style={state => [
                    styles.sourceTab,
                    {
                      borderBottomColor: isActive
                        ? colors.primary
                        : colors.surface,
                      backgroundColor:
                        (state as { hovered?: boolean }).hovered ||
                        state.pressed
                          ? colors.surfaceElevated
                          : colors.surface,
                    },
                  ]}
                >
                  <AppText
                    variant="label"
                    color={isActive ? 'text' : 'inactivePillText'}
                    numberOfLines={1}
                  >
                    {source ?? 'All sources'}
                  </AppText>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
      </View>
    );
  };

  // ─── Recent searches Section ───────────────────────────────

  const renderSavedSearches = () =>
    savedSearches.length === 0 ? null : (
      <View style={[styles.recentContainer, container]}>
        <View style={styles.recentHeader}>
          <AppText variant="title" headingLevel={2}>
            Saved searches
          </AppText>
        </View>
        {savedSearches.map(search => {
          const following = isFollowing(followedTopics, search);
          return (
            <View
              key={`saved-${search}`}
              style={[styles.recentItem, { borderTopColor: colors.border }]}
            >
              <Pressable
                style={state => [
                  styles.recentPress,
                  (state as { hovered?: boolean }).hovered || state.pressed
                    ? { backgroundColor: colors.readOverlay }
                    : null,
                ]}
                accessibilityRole="button"
                accessibilityLabel={`Run the saved search ${search}`}
                onPress={() => handleRecentSearchPress(search)}
              >
                <AppText numberOfLines={1}>{search}</AppText>
              </Pressable>
              <Button
                variant="quiet"
                selected={following}
                label={following ? 'Following' : 'Follow'}
                accessibilityLabel={
                  following
                    ? `Stop following ${search} in For you`
                    : `Follow ${search} in For you`
                }
                onPress={() =>
                  dispatch(
                    following ? unfollowTopic(search) : followTopic(search),
                  )
                }
              />
              <Button
                variant="quiet"
                label="Remove"
                accessibilityLabel={`Remove the saved search ${search}`}
                onPress={() => dispatch(removeSavedSearch(search))}
              />
            </View>
          );
        })}
      </View>
    );

  const renderRecentSearches = () => {
    if (query.trim()) {
      return null;
    }
    if (recentSearches.length === 0) {
      // Nothing searched yet: say what the field does instead of a blank page
      return (
        <View style={container}>
          <AppText variant="meta" color="textTertiary">
            Type two or more characters to search NewsAPI and GNews. Your recent
            searches will be listed here.
          </AppText>
        </View>
      );
    }

    return (
      <View style={[styles.recentContainer, container]}>
        <View style={styles.recentHeader}>
          <AppText variant="title" headingLevel={2}>
            Recent searches
          </AppText>
          <Button
            variant="quiet"
            label="Clear all"
            accessibilityLabel="Clear all recent searches"
            onPress={() => dispatch(clearRecentSearches())}
          />
        </View>
        {recentSearches.map((search, index) => (
          <View
            key={`recent-${index}`}
            style={[styles.recentItem, { borderTopColor: colors.border }]}
          >
            <Pressable
              style={state => [
                styles.recentPress,
                (state as { hovered?: boolean }).hovered || state.pressed
                  ? { backgroundColor: colors.readOverlay }
                  : null,
              ]}
              accessibilityRole="button"
              accessibilityLabel={`Search again for ${search}`}
              onPress={() => handleRecentSearchPress(search)}
            >
              <AppText color="textSecondary" numberOfLines={1}>
                {search}
              </AppText>
            </Pressable>
            <Button
              variant="quiet"
              label="Remove"
              accessibilityLabel={`Remove ${search} from recent searches`}
              onPress={() => dispatch(removeRecentSearch(search))}
            />
          </View>
        ))}
      </View>
    );
  };

  // ─── Main Render ───────────────────────────────────────────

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

      <View style={container}>
        {/* Header */}
        <ScreenHeader title="Search" root />

        {/* Search Bar */}
        <View style={styles.searchBar}>
          <SearchBar
            testID="search-field"
            value={query}
            onChangeText={handleQueryChange}
            autoFocus={false}
            placeholder="Search articles, topics, sources..."
          />
        </View>
      </View>

      {/* Results or Recent searches */}
      {query.trim() ? (
        loading && results.length === 0 ? (
          <View style={container}>
            <LoadingIndicator variant="skeleton" count={3} />
          </View>
        ) : (
          <>
            {renderRefine()}
            {error && results.length > 0 ? (
              <View style={container}>
                <AppText
                  variant="meta"
                  color="error"
                  accessibilityRole="alert"
                  style={styles.loadError}
                >
                  {describeFailure(errorKind ?? 'unavailable').title}. The
                  results below were loaded before it failed.
                </AppText>
              </View>
            ) : null}
            <FlatList
              key={`search-${columns}`}
              data={visibleStories}
              renderItem={renderItem}
              keyExtractor={keyExtractor}
              numColumns={columns}
              columnWrapperStyle={columns > 1 ? { gap: columnGap } : undefined}
              ListFooterComponent={renderFooter}
              ListEmptyComponent={renderEmpty}
              onEndReached={handleLoadMore}
              onEndReachedThreshold={0.5}
              removeClippedSubviews={true}
              maxToRenderPerBatch={10}
              windowSize={5}
              contentContainerStyle={[styles.listContent, container]}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            />
          </>
        )
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled">
          {renderSavedSearches()}
          {renderRecentSearches()}
        </ScrollView>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  searchBar: {
    maxWidth: layout.measure,
    paddingBottom: space.md,
  },
  listContent: {
    paddingBottom: space.xl,
  },
  listFooter: {
    paddingVertical: space.lg,
    alignItems: 'flex-start',
  },
  refine: {
    paddingBottom: space.xxs,
  },
  saveSearch: { marginHorizontal: -space.xs },
  refineRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  sourceScroll: {
    flexGrow: 0,
    marginTop: space.xs,
    borderBottomWidth: rule.hair,
  },
  sourceRow: {
    gap: space.lg,
  },
  sourceTab: {
    minHeight: layout.control,
    minWidth: layout.control,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
    borderBottomWidth: 2,
  },
  loadError: {
    paddingTop: space.sm,
  },
  recentContainer: {
    paddingTop: space.xs,
  },
  recentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    maxWidth: layout.measure,
    minHeight: layout.control,
  },
  recentItem: {
    flexDirection: 'row',
    alignItems: 'center',
    maxWidth: layout.measure,
    borderTopWidth: rule.hair,
  },
  recentPress: {
    flex: 1,
    minWidth: 0,
    minHeight: layout.control,
    justifyContent: 'center',
  },
});

export default SearchScreen;
