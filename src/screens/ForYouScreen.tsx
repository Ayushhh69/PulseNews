/**
 * ForYouScreen - the feed built from the topics the reader follows.
 * One search across both services for "topic OR topic ...", in the chosen
 * country and language, without muted publishers, grouped into stories.
 */
import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { View, FlatList, StyleSheet, StatusBar } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../hooks/useTheme';
import { useLayout } from '../hooks/useLayout';
import { useAppDispatch } from '../hooks/useAppDispatch';
import { useAppSelector } from '../hooks/useAppSelector';
import { useEdition } from '../hooks/useEdition';
import { useVisibleArticles } from '../hooks/useVisibleArticles';
import { useListen } from '../hooks/useListen';
import { fetchForYou } from '../store/slices/forYouSlice';
import { addBookmark, removeBookmark } from '../store/slices/bookmarksSlice';
import { selectFollowedTopics } from '../store/slices/preferencesSlice';
import { buildForYouQuery } from '../utils/personalization';
import { clusterArticles, type StoryCluster } from '../utils/deduplication';
import { describeFailure } from '../utils/feedError';
import { formatClockTime } from '../utils/dateFormatter';
import ArticleCard from '../components/ArticleCard';
import LoadingIndicator from '../components/LoadingIndicator';
import EmptyState from '../components/EmptyState';
import AppText from '../components/AppText';
import Button from '../components/Button';
import ScreenHeader from '../components/ScreenHeader';
import TopicAdder from '../components/TopicAdder';
import { layout, space } from '../constants/colors';
import type { Article } from '../types/article';
import type { ForYouScreenProps } from '../navigation/types';

const ForYouScreen: React.FC<ForYouScreenProps> = ({ navigation }) => {
  const { colors } = useTheme();
  const { columns, columnGap, itemWidth, container } = useLayout();
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const edition = useEdition();
  const listen = useListen();

  const topics = useAppSelector(selectFollowedTopics);
  const { articles, page, hasMore, loading, loadingMore, error, errorKind } =
    useAppSelector(state => state.forYou);
  const lastUpdated = useAppSelector(state => state.forYou.lastUpdated);
  const bookmarks = useAppSelector(state => state.bookmarks.savedArticles);
  const bookmarkedIds = useMemo(
    () => new Set(bookmarks.map(b => b.id)),
    [bookmarks],
  );

  const visible = useVisibleArticles(articles, { feed: true });
  const staleKind = useAppSelector(state => state.forYou.staleKind);
  const stories = useMemo(() => clusterArticles(visible), [visible]);
  const storiesRef = useRef(stories);
  storiesRef.current = stories;

  const { used, dropped } = useMemo(() => buildForYouQuery(topics), [topics]);

  // Load on mount and whenever the topics or the edition change
  useEffect(() => {
    if (topics.length > 0) {
      dispatch(fetchForYou({ topics, page: 1, edition }));
    }
  }, [dispatch, topics, edition]);

  const handleRefresh = useCallback(() => {
    if (topics.length > 0) {
      dispatch(fetchForYou({ topics, page: 1, edition, force: true }));
    }
  }, [dispatch, topics, edition]);

  const handleLoadMore = useCallback(() => {
    if (!loadingMore && !loading && hasMore && !error && topics.length > 0) {
      dispatch(fetchForYou({ topics, page: page + 1, edition }));
    }
  }, [dispatch, loadingMore, loading, hasMore, error, topics, page, edition]);

  const handleArticlePress = useCallback(
    (article: Article) => {
      navigation.navigate('ArticleDetail', { article });
    },
    [navigation],
  );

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

  const renderEmpty = () => {
    if (loading) {
      return null;
    }
    if (error) {
      const failure = describeFailure(errorKind ?? 'unavailable');
      return (
        <EmptyState
          title={failure.title}
          message={failure.advice}
          actionLabel="Try again"
          onAction={handleRefresh}
        />
      );
    }
    return (
      <EmptyState
        title="Nothing for your topics right now"
        message="Neither news service has recent articles matching the topics you follow in this region and language."
        actionLabel="Refresh"
        onAction={handleRefresh}
      />
    );
  };

  const renderFooter = () => {
    if (loadingMore) {
      return <LoadingIndicator variant="spinner" />;
    }
    if (!hasMore && stories.length > 0) {
      return (
        <View style={styles.footer}>
          <AppText variant="meta" color="textTertiary">
            That is everything for your topics.
          </AppText>
        </View>
      );
    }
    return null;
  };

  const statusText = [
    used.length > 0 ? `Following ${used.join(', ')}.` : '',
    dropped.length > 0
      ? `${dropped.length} more topic${
          dropped.length !== 1 ? 's' : ''
        } did not fit in one search and ${
          dropped.length !== 1 ? 'are' : 'is'
        } left out: ${dropped.join(', ')}.`
      : '',
    lastUpdated
      ? staleKind
        ? `${
            staleKind === 'offline'
              ? 'You are offline.'
              : 'The news services did not answer.'
          } Showing what was kept at ${formatClockTime(lastUpdated)}.`
        : `Updated ${formatClockTime(lastUpdated)}.`
      : '',
  ]
    .filter(Boolean)
    .join(' ');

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
        <ScreenHeader title="For you" root />
        {topics.length > 0 && (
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
              label={loading ? 'Refreshing' : 'Refresh'}
              accessibilityLabel="Refresh your topics"
              disabled={loading}
              onPress={handleRefresh}
            />
            {listen.available && stories.length > 0 ? (
              <Button
                variant="quiet"
                label="Listen"
                accessibilityLabel="Listen to my feed: read these articles aloud in order"
                onPress={() =>
                  listen.playQueue(storiesRef.current.map(s => s.primary))
                }
              />
            ) : null}
            </View>
          </View>
        )}
      </View>

      {topics.length === 0 ? (
        <View style={[container, styles.intro]}>
          <AppText variant="title" headingLevel={2}>
            Follow a topic to build this feed
          </AppText>
          <AppText color="textSecondary" style={styles.introText}>
            Add a keyword or a topic and this tab shows matching articles from
            both news services. Topics are kept on this device and can be
            changed in Settings.
          </AppText>
          <TopicAdder />
        </View>
      ) : loading && stories.length === 0 ? (
        <View style={container}>
          <LoadingIndicator variant="skeleton" count={3} />
        </View>
      ) : (
        <FlatList
          key={`foryou-${columns}`}
          data={stories}
          renderItem={renderItem}
          keyExtractor={item => `fy-${item.id}`}
          numColumns={columns}
          columnWrapperStyle={columns > 1 ? { gap: columnGap } : undefined}
          ListEmptyComponent={renderEmpty}
          ListFooterComponent={renderFooter}
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.5}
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
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    minHeight: layout.control,
    columnGap: space.sm,
  },
  statusText: { flexGrow: 1, flexShrink: 1, flexBasis: 240 },
  statusActions: { flexDirection: 'row', marginHorizontal: -space.xs },
  intro: { maxWidth: layout.measure + space.xl * 2, paddingTop: space.md },
  introText: { marginTop: space.xs, marginBottom: space.lg },
  listContent: { paddingBottom: space.xl, flexGrow: 1 },
  footer: { paddingVertical: space.lg },
});

export default ForYouScreen;
