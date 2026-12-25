/**
 * HomeScreen - Main news feed with category filter and infinite scroll.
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
  StyleSheet,
  StatusBar,
  RefreshControl,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../hooks/useTheme';
import { useLayout } from '../hooks/useLayout';
import { useAppDispatch } from '../hooks/useAppDispatch';
import { useAppSelector } from '../hooks/useAppSelector';
import { useEdition } from '../hooks/useEdition';
import { useVisibleArticles } from '../hooks/useVisibleArticles';
import { useListen } from '../hooks/useListen';
import { feedCacheKey } from '../utils/cacheKeys';
import { clusterArticles, type StoryCluster } from '../utils/deduplication';
import { countryLabel, languageLabel } from '../constants/regions';
import {
  fetchArticles,
  refreshArticles,
  setCategory,
} from '../store/slices/newsSlice';
import { addBookmark, removeBookmark } from '../store/slices/bookmarksSlice';
import { saveLastPosition } from '../store/slices/settingsSlice';
import CategoryFilter from '../components/CategoryFilter';
import ArticleCard from '../components/ArticleCard';
import LoadingIndicator from '../components/LoadingIndicator';
import EmptyState from '../components/EmptyState';
import NotificationBanner from '../components/NotificationBanner';
import AppText from '../components/AppText';
import Rule from '../components/Rule';
import Button from '../components/Button';
import StatusNotice from '../components/StatusNotice';
import NavRow from '../components/NavRow';
import {
  selectBriefingSeenDay,
  selectBriefingTime,
} from '../store/slices/preferencesSlice';
import { isBriefingDue } from '../utils/briefing';
import { layout, space } from '../constants/colors';
import { describeFailure } from '../utils/feedError';
import { formatClockTime } from '../utils/dateFormatter';
import { newestTime, pickLatestToAnnounce } from '../utils/latestArticle';
import type { Article } from '../types/article';
import type { HomeScreenProps } from '../navigation/types';

const HomeScreen: React.FC<HomeScreenProps> = ({ navigation }) => {
  const { colors } = useTheme();
  const { isWide, columns, columnGap, itemWidth, container } = useLayout();
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const flatListRef = useRef<FlatList>(null);

  // Redux state
  const {
    articles: loadedArticles,
    page,
    hasMore,
    loading,
    loadingMore,
    refreshing,
    error,
    errorKind,
    lastUpdated,
    activeSources,
    skippedSources,
    staleKind,
    selectedCategory,
  } = useAppSelector(state => state.news);
  // Country and language of the news; part of every request and cache key
  const edition = useEdition();
  const listen = useListen();
  const feedIdentity = feedCacheKey(selectedCategory, edition);
  // Everything below works on the articles the reader may see: the loaded
  // ones without those from muted publishers.
  const articles = useVisibleArticles(loadedArticles, { feed: true });
  const briefingTime = useAppSelector(selectBriefingTime);
  const briefingSeenDay = useAppSelector(selectBriefingSeenDay);
  const briefingDue = isBriefingDue(new Date(), briefingTime, briefingSeenDay);
  const bookmarks = useAppSelector(state => state.bookmarks.savedArticles);
  const lastScrollIndex = useAppSelector(
    state => state.settings.lastScrollIndex,
  );
  const lastCategory = useAppSelector(state => state.settings.lastCategory);

  // The article the Latest banner is announcing, and whether it is up
  const [showNotification, setShowNotification] = useState(false);
  const [notificationArticle, setNotificationArticle] =
    useState<Article | null>(null);

  // Bookmarked IDs set for O(1) lookup
  const bookmarkedIds = useMemo(
    () => new Set(bookmarks.map(b => b.id)),
    [bookmarks],
  );

  // One card per story: articles about the same story from different
  // publishers are grouped, and the card says how many sources it has.
  const stories = useMemo(() => clusterArticles(articles), [articles]);

  // The front page: the newest story leads, the rest run as a ruled index.
  const leadStory = stories.length > 0 ? stories[0] : null;
  const indexStories = useMemo(() => stories.slice(1), [stories]);

  // ─── Initial Load ──────────────────────────────────────────

  // What the settings slice held when the screen mounted. Both values keep
  // changing afterwards (every scroll saves a new position), so the restore
  // below reads the mount-time copies and runs once.
  const initialCategoryRef = useRef(lastCategory);
  const initialScrollIndexRef = useRef(lastScrollIndex);
  const categoryRestoredRef = useRef(false);
  const scrollRestoredRef = useRef(false);
  const scrollRestoreTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load the feed: on mount and whenever the category changes. On mount the
  // last category is restored first; that change re-runs this effect, which
  // then fetches the restored category, so each category is asked for once.
  useEffect(() => {
    if (!categoryRestoredRef.current) {
      categoryRestoredRef.current = true;
      const initialCategory = initialCategoryRef.current;
      if (initialCategory && initialCategory !== selectedCategory) {
        dispatch(setCategory(initialCategory));
        return;
      }
    }
    dispatch(fetchArticles({ category: selectedCategory, page: 1, edition }));
  }, [dispatch, selectedCategory, edition]);

  // Restore scroll position once, after the first articles load
  useEffect(() => {
    if (scrollRestoredRef.current || stories.length === 0) {
      return;
    }
    scrollRestoredRef.current = true;

    const savedIndex = initialScrollIndexRef.current;
    // The list holds the index rows (everything after the lead), laid out
    // in `columns` columns, so the saved index is clamped to its row count.
    const lastRow = Math.ceil((stories.length - 1) / columns) - 1;
    if (savedIndex <= 0 || lastRow < 1) {
      return;
    }
    // Small delay to ensure FlatList is rendered
    scrollRestoreTimer.current = setTimeout(() => {
      flatListRef.current?.scrollToIndex({
        index: Math.min(savedIndex, lastRow),
        animated: false,
      });
    }, 300);
  }, [stories.length, columns]);

  useEffect(
    () => () => {
      if (scrollRestoreTimer.current) {
        clearTimeout(scrollRestoreTimer.current);
      }
    },
    [],
  );

  // ─── Latest banner ─────────────────────────────────────────
  // Announces the newest article in the feed, and only when it is newer than
  // anything the reader has been shown: the first load of a category sets
  // the baseline silently, and a later refresh that brings a newer story
  // raises the banner. An article that was dismissed or opened from the
  // banner is never announced again.
  const seenUntilRef = useRef<number | null>(null);
  const seenCategoryRef = useRef(feedIdentity);
  const dismissedIdsRef = useRef(new Set<string>());
  const bannerWasVisibleRef = useRef(false);

  useEffect(() => {
    if (articles.length === 0) {
      return;
    }
    if (
      seenUntilRef.current === null ||
      seenCategoryRef.current !== feedIdentity
    ) {
      seenCategoryRef.current = feedIdentity;
      seenUntilRef.current = newestTime(articles);
      return;
    }
    const latest = pickLatestToAnnounce(
      articles,
      seenUntilRef.current,
      dismissedIdsRef.current,
    );
    if (latest) {
      setNotificationArticle(latest);
      setShowNotification(true);
    }
  }, [articles, feedIdentity]);

  // When the banner closes (dismissed, timed out or opened), its article
  // counts as seen.
  useEffect(() => {
    if (
      bannerWasVisibleRef.current &&
      !showNotification &&
      notificationArticle
    ) {
      dismissedIdsRef.current.add(notificationArticle.id);
      const announcedTime = newestTime([notificationArticle]);
      if (announcedTime !== null) {
        seenUntilRef.current = Math.max(
          seenUntilRef.current ?? 0,
          announcedTime,
        );
      }
    }
    bannerWasVisibleRef.current = showNotification;
  }, [showNotification, notificationArticle]);

  // ─── Handlers ──────────────────────────────────────────────

  const handleCategoryChange = useCallback(
    (categoryId: string) => {
      // The load effect fetches when the category in the store changes.
      dispatch(setCategory(categoryId));
      flatListRef.current?.scrollToOffset({ offset: 0, animated: true });
    },
    [dispatch],
  );

  const handleArticlePress = useCallback(
    (article: Article) => {
      navigation.navigate('ArticleDetail', { article });
    },
    [navigation],
  );

  // The stories as the card handlers see them, without re-creating the
  // handlers (and re-rendering every card) each time a page is added
  const storiesRef = useRef(stories);
  storiesRef.current = stories;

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

  const handleRefresh = useCallback(() => {
    dispatch(refreshArticles({ category: selectedCategory, edition }));
  }, [dispatch, selectedCategory, edition]);

  const handleLoadMore = useCallback(() => {
    // After a failure the reader retries by hand; the list reaching its end
    // again must not send another request on its own.
    if (!loadingMore && hasMore && !loading && !error) {
      dispatch(
        fetchArticles({ category: selectedCategory, page: page + 1, edition }),
      );
    }
  }, [
    dispatch,
    loadingMore,
    hasMore,
    loading,
    error,
    selectedCategory,
    page,
    edition,
  ]);

  const handleScrollEnd = useCallback(
    (event: any) => {
      const offset = event.nativeEvent.contentOffset.y;
      const itemHeight = 300; // Approximate card height
      const index = Math.round(offset / itemHeight);
      dispatch(
        saveLastPosition({
          category: selectedCategory,
          scrollIndex: index,
        }),
      );
    },
    [dispatch, selectedCategory],
  );

  // ─── Render Helpers ────────────────────────────────────────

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
    (item: StoryCluster<Article>) => item.id,
    [],
  );

  const renderFooter = useCallback(() => {
    if (loadingMore) {
      return <LoadingIndicator variant="spinner" />;
    }
    if (!hasMore && articles.length > 0) {
      return (
        <View style={styles.endMessage}>
          <AppText variant="meta" color="textTertiary">
            You’re all caught up.
          </AppText>
        </View>
      );
    }
    return null;
  }, [loadingMore, hasMore, articles.length]);

  const renderEmpty = useCallback(() => {
    if (loading) return null;
    if (error) {
      const failure = describeFailure(errorKind ?? 'unavailable');
      return (
        <EmptyState
          title={failure.title}
          message={failure.advice}
          actionLabel="Try again"
          onAction={() =>
            dispatch(
              fetchArticles({ category: selectedCategory, page: 1, edition }),
            )
          }
        />
      );
    }
    return (
      <EmptyState
        title="No articles found"
        message="There are no articles available for this category right now."
        actionLabel="Refresh"
        onAction={handleRefresh}
      />
    );
  }, [
    loading,
    error,
    errorKind,
    selectedCategory,
    edition,
    dispatch,
    handleRefresh,
  ]);

  // ─── Feed status ───────────────────────────────────────────

  const statusText = (() => {
    const parts: string[] = [];
    if (lastUpdated && staleKind) {
      // The request failed; these are the articles kept on the device
      parts.push(
        `${
          staleKind === 'offline'
            ? 'You are offline.'
            : staleKind === 'rateLimited'
            ? 'The news services’ limit for today is reached.'
            : 'The news services did not answer.'
        } Showing the feed kept at ${formatClockTime(lastUpdated)}.`,
      );
    } else if (lastUpdated) {
      parts.push(`Updated ${formatClockTime(lastUpdated)}.`);
    }
    if (skippedSources?.includes('newsapi')) {
      // NewsAPI serves US headlines in English only; it was not asked
      parts.push(
        `${countryLabel(edition.country)}, ${languageLabel(
          edition.language,
        )}: headlines from GNews.`,
      );
    } else if (articles.length > 0 && activeSources.length === 1) {
      parts.push(
        activeSources[0] === 'newsapi'
          ? 'Only NewsAPI answered; GNews did not.'
          : 'Only GNews answered; NewsAPI did not.',
      );
    }
    return parts.join(' ');
  })();

  const refreshFailure =
    error && articles.length > 0
      ? describeFailure(errorKind ?? 'unavailable')
      : null;

  const renderHeader = useCallback(
    () =>
      leadStory ? (
        <ArticleCard
          variant="lead"
          wide={isWide}
          article={leadStory.primary}
          onPress={handleArticlePress}
          onBookmarkPress={handleBookmarkPress}
          isBookmarked={bookmarkedIds.has(leadStory.primary.id)}
          sourceCount={leadStory.sources.length}
          onSourcesPress={handleSourcesPress}
        />
      ) : null,
    [
      leadStory,
      isWide,
      handleArticlePress,
      handleBookmarkPress,
      handleSourcesPress,
      bookmarkedIds,
    ],
  );

  // ─── Main Render ───────────────────────────────────────────

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar
        barStyle={colors.statusBar}
        backgroundColor={colors.background}
      />

      {/* Masthead: on a wide screen the tab bar carries it */}
      {!isWide && (
        <View
          style={{ paddingTop: insets.top, backgroundColor: colors.surface }}
        >
          <View style={[styles.header, container]}>
            <AppText variant="display" headingLevel={1}>
              Pulse
            </AppText>
            <AppText variant="display" style={styles.headerSubtitle}>
              News
            </AppText>
            <View style={styles.headerSpace} />
            <Button
              variant="quiet"
              label="Settings"
              style={styles.edge}
              onPress={() =>
                navigation.navigate('SettingsTab', { screen: 'SettingsHome' })
              }
            />
          </View>
          <Rule />
        </View>
      )}

      <View style={container}>
        <CategoryFilter
          selectedCategory={selectedCategory}
          onSelectCategory={handleCategoryChange}
        />

        {/* Feed status: when it was fetched, and the way to fetch it again */}
        <View style={styles.statusRow}>
          <AppText
            variant="meta"
            color="textTertiary"
            style={styles.statusText}
            accessibilityLiveRegion="polite"
          >
            {statusText}
          </AppText>
          <View style={styles.statusActions}>
          <Button
            variant="quiet"
            label={refreshing ? 'Refreshing' : 'Refresh'}
            accessibilityLabel="Refresh the feed"
            disabled={refreshing || loading}
            onPress={handleRefresh}
          />
          {!briefingDue ? (
            <Button
              variant="quiet"
              label="Briefing"
              accessibilityLabel="Open today’s briefing"
              onPress={() => navigation.navigate('Briefing')}
            />
          ) : null}
          {listen.available && stories.length > 0 ? (
            <Button
              variant="quiet"
              label="Listen"
              accessibilityLabel="Listen to these headlines: read the articles aloud in order"
              onPress={() =>
                listen.playQueue(storiesRef.current.map(s => s.primary))
              }
            />
          ) : null}
          </View>
        </View>

        {briefingDue ? (
          <NavRow
            label="Today’s briefing is ready"
            detail="Top headlines and your topics"
            onPress={() => navigation.navigate('Briefing')}
          />
        ) : null}

        {refreshFailure && (
          <StatusNotice
            tone="error"
            title={refreshFailure.title}
            message={`${refreshFailure.advice} The articles below are from the last successful update.`}
            actions={[{ label: 'Try again', onPress: handleRefresh }]}
          />
        )}
      </View>

      {loading && articles.length === 0 ? (
        <View style={container}>
          <LoadingIndicator variant="skeleton" count={4} />
        </View>
      ) : (
        <FlatList
          ref={flatListRef}
          key={`feed-${columns}`}
          data={indexStories}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          numColumns={columns}
          columnWrapperStyle={columns > 1 ? { gap: columnGap } : undefined}
          ListHeaderComponent={renderHeader}
          ListFooterComponent={renderFooter}
          ListEmptyComponent={stories.length === 0 ? renderEmpty : null}
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.5}
          onMomentumScrollEnd={handleScrollEnd}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
              progressBackgroundColor={colors.surface}
            />
          }
          // ─── Performance Optimizations ──────────────
          removeClippedSubviews={true}
          maxToRenderPerBatch={10}
          windowSize={5}
          initialNumToRender={5}
          updateCellsBatchingPeriod={100}
          contentContainerStyle={[styles.listContent, container]}
          showsVerticalScrollIndicator={false}
          onScrollToIndexFailed={info => {
            // Graceful fallback if scroll-to-index fails
            setTimeout(() => {
              flatListRef.current?.scrollToOffset({
                offset: info.averageItemLength * info.index,
                animated: false,
              });
            }, 100);
          }}
        />
      )}

      {/* Notification Banner */}
      <NotificationBanner
        visible={showNotification}
        title="Latest"
        message={notificationArticle?.title || ''}
        onPress={() => {
          if (notificationArticle) {
            handleArticlePress(notificationArticle);
          }
        }}
        onDismiss={() => setShowNotification(false)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'baseline',
    paddingTop: space.sm,
    paddingBottom: space.xs,
  },
  headerSubtitle: {
    marginLeft: space.xs,
  },
  headerSpace: {
    flex: 1,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: layout.control,
  },
  statusText: {
    flex: 1,
  },
  edge: {
    marginRight: -space.xs,
  },
  statusActions: {
    flexDirection: 'row',
    // The last label, not its padding, meets the column edge.
    marginRight: -space.xs,
  },
  listContent: {
    paddingBottom: space.xl,
  },
  endMessage: {
    paddingVertical: space.lg,
  },
});

export default HomeScreen;
