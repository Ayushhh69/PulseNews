/**
 * BriefingScreen - the daily digest: the top headlines, then a few stories
 * for each followed topic, and an end. It is assembled on the device (see
 * utils/briefing) from the general feed and the For you search, both read
 * through the client cache, so opening it rarely costs a request.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, ScrollView, StyleSheet, StatusBar } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../hooks/useTheme';
import { useLayout } from '../hooks/useLayout';
import { useAppDispatch } from '../hooks/useAppDispatch';
import { useAppSelector } from '../hooks/useAppSelector';
import { useEdition } from '../hooks/useEdition';
import { useVisibleArticles } from '../hooks/useVisibleArticles';
import { loadHeadlines, loadSearch } from '../api/cachedNews';
import {
  briefingSeen,
  selectBriefingSeenDay,
  selectFollowedTopics,
} from '../store/slices/preferencesSlice';
import { addBookmark, removeBookmark } from '../store/slices/bookmarksSlice';
import { assembleBriefing, localDay } from '../utils/briefing';
import { buildForYouQuery } from '../utils/personalization';
import {
  describeFailure,
  toFeedFailure,
  type FeedErrorKind,
} from '../utils/feedError';
import { formatClockTime } from '../utils/dateFormatter';
import ArticleCard from '../components/ArticleCard';
import AppText from '../components/AppText';
import Button from '../components/Button';
import EmptyState from '../components/EmptyState';
import LoadingIndicator from '../components/LoadingIndicator';
import ScreenHeader from '../components/ScreenHeader';
import { layout, space } from '../constants/colors';
import type { Article } from '../types/article';
import type { BriefingScreenProps } from '../navigation/types';

const NO_ARTICLES: Article[] = [];

const BriefingScreen: React.FC<BriefingScreenProps> = ({ navigation }) => {
  const { colors } = useTheme();
  const { container } = useLayout();
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const edition = useEdition();
  const topics = useAppSelector(selectFollowedTopics);
  const seenDay = useAppSelector(selectBriefingSeenDay);
  const bookmarks = useAppSelector(state => state.bookmarks.savedArticles);
  const bookmarkedIds = useMemo(
    () => new Set(bookmarks.map(b => b.id)),
    [bookmarks],
  );

  const [headlines, setHeadlines] = useState<Article[]>(NO_ARTICLES);
  const [topicArticles, setTopicArticles] = useState<Article[]>(NO_ARTICLES);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<FeedErrorKind | null>(null);
  const [fetchedAt, setFetchedAt] = useState<number | null>(null);
  const [stale, setStale] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setFailure(null);
    const { query } = buildForYouQuery(topics);
    Promise.allSettled([
      loadHeadlines('general', 1, edition),
      query ? loadSearch(query, 1, edition) : Promise.resolve(null),
    ]).then(([top, mine]) => {
      if (!current) {
        return;
      }
      if (top.status === 'fulfilled') {
        setHeadlines(top.value.result.articles);
        setFetchedAt(top.value.fetchedAt);
        setStale(top.value.staleKind !== null);
      } else {
        setHeadlines(NO_ARTICLES);
        setFailure(toFeedFailure(top.reason, '').kind);
      }
      setTopicArticles(
        mine.status === 'fulfilled' && mine.value
          ? mine.value.result.articles
          : NO_ARTICLES,
      );
      setLoading(false);
    });
    return () => {
      current = false;
    };
  }, [topics, edition, attempt]);

  const visibleHeadlines = useVisibleArticles(headlines);
  const visibleTopicArticles = useVisibleArticles(topicArticles);
  const briefing = useMemo(
    () =>
      assembleBriefing({
        headlines: visibleHeadlines,
        topicArticles: visibleTopicArticles,
        topics,
      }),
    [visibleHeadlines, visibleTopicArticles, topics],
  );

  const today = localDay(new Date());
  const done = seenDay === today;

  const handleArticlePress = useCallback(
    (article: Article) => navigation.navigate('ArticleDetail', { article }),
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

  const handleSourcesPress = useCallback(
    (article: Article) => {
      for (const section of briefing.sections) {
        const story = section.stories.find(s => s.id === article.id);
        if (story) {
          navigation.navigate('StorySources', { articles: story.articles });
          return;
        }
      }
    },
    [navigation, briefing],
  );

  const dateLine = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const note = [
    dateLine,
    briefing.storyCount > 0
      ? `${briefing.storyCount} ${
          briefing.storyCount === 1 ? 'story' : 'stories'
        }`
      : null,
    fetchedAt
      ? `${stale ? 'from the copy kept at' : 'updated'} ${formatClockTime(
          fetchedAt,
        )}`
      : null,
  ]
    .filter(Boolean)
    .join(', ');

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
      <ScrollView showsVerticalScrollIndicator={false}>
        <View style={[container, styles.content]}>
          <View style={styles.column}>
            <ScreenHeader
              title="Briefing"
              onBack={() => navigation.goBack()}
              backLabel="Back to Today"
              note={note}
            />

            {loading ? (
              <LoadingIndicator variant="skeleton" count={3} />
            ) : briefing.storyCount === 0 ? (
              failure ? (
                <EmptyState
                  title={describeFailure(failure).title}
                  message={describeFailure(failure).advice}
                  actionLabel="Try again"
                  onAction={() => setAttempt(n => n + 1)}
                />
              ) : (
                <EmptyState
                  title="Nothing to brief you on yet"
                  message="The news services returned no headlines for your country and language."
                  actionLabel="Try again"
                  onAction={() => setAttempt(n => n + 1)}
                />
              )
            ) : (
              <>
                {briefing.sections.map(section => (
                  <View key={section.key} style={styles.section}>
                    <AppText variant="label" color="primary" headingLevel={2}>
                      {section.title}
                    </AppText>
                    {section.stories.map(story => (
                      <ArticleCard
                        key={story.id}
                        article={story.primary}
                        onPress={handleArticlePress}
                        onBookmarkPress={handleBookmarkPress}
                        isBookmarked={bookmarkedIds.has(story.primary.id)}
                        sourceCount={story.sources.length}
                        onSourcesPress={handleSourcesPress}
                      />
                    ))}
                  </View>
                ))}

                <View style={styles.end}>
                  {briefing.emptyTopics.length > 0 ? (
                    <AppText variant="meta" color="textSecondary">
                      {`Nothing loaded today for: ${briefing.emptyTopics.join(
                        ', ',
                      )}.`}
                    </AppText>
                  ) : null}
                  {topics.length === 0 ? (
                    <AppText variant="meta" color="textSecondary">
                      Follow topics under For you and each gets its own section
                      here.
                    </AppText>
                  ) : null}
                  <AppText variant="heading">
                    {done
                      ? 'That is today’s briefing. You have read it.'
                      : 'That is today’s briefing.'}
                  </AppText>
                  {!done ? (
                    <Button
                      variant="primary"
                      label="Mark as read"
                      accessibilityLabel="Mark today’s briefing as read"
                      style={styles.doneButton}
                      onPress={() => {
                        dispatch(briefingSeen(today));
                        navigation.goBack();
                      }}
                    />
                  ) : null}
                </View>
              </>
            )}
          </View>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingBottom: space.xl },
  column: { maxWidth: layout.measure, width: '100%' },
  section: { paddingTop: space.lg },
  end: { paddingTop: space.xl, gap: space.sm },
  doneButton: { alignSelf: 'flex-start', paddingHorizontal: space.lg },
});

export default BriefingScreen;
