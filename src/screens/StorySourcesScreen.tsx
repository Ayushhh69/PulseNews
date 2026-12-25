/**
 * StorySourcesScreen - every article of one story, one row per publisher's
 * report. Opened from the "N sources" control on a clustered card.
 */
import React, { useCallback, useMemo } from 'react';
import { View, FlatList, StyleSheet, StatusBar } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../hooks/useTheme';
import { useLayout } from '../hooks/useLayout';
import { useAppDispatch } from '../hooks/useAppDispatch';
import { useAppSelector } from '../hooks/useAppSelector';
import { addBookmark, removeBookmark } from '../store/slices/bookmarksSlice';
import ArticleCard from '../components/ArticleCard';
import AppText from '../components/AppText';
import Button from '../components/Button';
import { layout, space } from '../constants/colors';
import type { Article } from '../types/article';

interface Props {
  route: { params: { articles: Article[] } };
  navigation: any;
}

const StorySourcesScreen: React.FC<Props> = ({ route, navigation }) => {
  const { colors } = useTheme();
  const { container } = useLayout();
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const articles = route.params.articles;

  const bookmarks = useAppSelector(state => state.bookmarks.savedArticles);
  const bookmarkedIds = useMemo(
    () => new Set(bookmarks.map(b => b.id)),
    [bookmarks],
  );

  const publisherCount = useMemo(
    () => new Set(articles.map(a => a.source)).size,
    [articles],
  );

  const handleArticlePress = useCallback(
    (article: Article) => {
      navigation.navigate('ArticleDetail', { article });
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
    ({ item }: { item: Article }) => (
      <ArticleCard
        article={item}
        onPress={handleArticlePress}
        onBookmarkPress={handleBookmarkPress}
        isBookmarked={bookmarkedIds.has(item.id)}
      />
    ),
    [handleArticlePress, handleBookmarkPress, bookmarkedIds],
  );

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
      <FlatList
        data={articles}
        renderItem={renderItem}
        keyExtractor={item => `story-${item.id}`}
        contentContainerStyle={[styles.listContent, container]}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.topRow}>
              <Button
                variant="quiet"
                label="Back"
                accessibilityLabel="Back to the list"
                style={styles.back}
                onPress={() => navigation.goBack()}
              />
            </View>
            <AppText variant="display" headingLevel={1}>
              {publisherCount} {publisherCount === 1 ? 'source' : 'sources'}
            </AppText>
            <AppText variant="meta" color="textSecondary" style={styles.help}>
              Reports of the same story, grouped by their headlines. Each
              opens that publisher’s article.
            </AppText>
          </View>
        }
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  listContent: { paddingBottom: space.xl },
  header: { maxWidth: layout.measure },
  back: {
    marginLeft: -space.xs,
  },
  topRow: {
    flexDirection: 'row',
    paddingTop: space.md,
    paddingBottom: space.lg,
  },
  help: { marginTop: space.xxs, marginBottom: space.sm },
});

export default StorySourcesScreen;
