/**
 * ArticleDetailScreen - Full article view with bookmark, share, and open in browser.
 */
import React, { useEffect, useCallback, useRef, useState } from 'react';
import {
  View,
  Image,
  ScrollView,
  Linking,
  StyleSheet,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../hooks/useTheme';
import { useLayout } from '../hooks/useLayout';
import { useAppDispatch } from '../hooks/useAppDispatch';
import { useAppSelector } from '../hooks/useAppSelector';
import { addBookmark, removeBookmark } from '../store/slices/bookmarksSlice';
import { markAsRead, addToRecentlyViewed } from '../store/slices/historySlice';
import { formatDetailDate } from '../utils/dateFormatter';
import { shareArticle } from '../utils/share';
import type { Article } from '../types/article';
import AppText from '../components/AppText';
import Button from '../components/Button';
import Rule from '../components/Rule';
import ArticleQuickActions from '../components/ArticleQuickActions';
import ArticleSummary from '../components/ArticleSummary';
import ArticleBody from '../components/ArticleBody';
import ArticleOrganise from '../components/ArticleOrganise';
import { selectDataSaver } from '../store/slices/settingsSlice';
import { readingMinutes } from '../utils/text';
import { useOfflineCopy } from '../hooks/useOfflineCopy';
import { useListen } from '../hooks/useListen';
import { selectIsListeningTo } from '../store/slices/listenSlice';
import { layout, radius, rule, space } from '../constants/colors';

interface Props {
  route: { params: { article: Article } };
  navigation: any;
}

const ArticleDetailScreen: React.FC<Props> = ({ route, navigation }) => {
  const { colors } = useTheme();
  const { gutter, isWide } = useLayout();
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const article = route.params.article;

  const isBookmarked = useAppSelector(state =>
    state.bookmarks.savedArticles.some(a => a.id === article.id),
  );

  // Mark as read and add to recently viewed on mount
  useEffect(() => {
    dispatch(markAsRead(article.id));
    dispatch(addToRecentlyViewed(article));
  }, [dispatch, article]);

  const handleBookmark = useCallback(() => {
    if (isBookmarked) {
      dispatch(removeBookmark(article.id));
    } else {
      dispatch(addBookmark(article));
    }
  }, [dispatch, article, isBookmarked]);

  const handleOpenInBrowser = useCallback(async () => {
    try {
      await Linking.openURL(article.url);
    } catch {
      /* ignore */
    }
  }, [article.url]);

  // The copy kept on the device when the article is saved
  const offline = useOfflineCopy(article.id);
  const textOnly = useAppSelector(selectDataSaver);
  const imageUri = textOnly ? null : offline.image ?? article.imageUrl;
  // Only the full text kept on the device can be timed; an excerpt cannot
  const minutes = readingMinutes(isBookmarked ? offline.text : null);

  // Listen mode: read this article aloud, or stop reading it
  const listen = useListen();
  const isListening = useAppSelector(state =>
    selectIsListeningTo(state, article.id),
  );
  const offlineText = isBookmarked ? offline.text : null;
  const handleListen = useCallback(() => {
    if (isListening) {
      listen.stop();
    } else {
      listen.playArticle(article, offlineText);
    }
  }, [listen, isListening, article, offlineText]);

  // A photograph that fails to load is left out rather than shown empty
  const [imageFailed, setImageFailed] = useState(false);

  // What the last Share press did, shown for a few seconds
  const [shareNote, setShareNote] = useState<'copied' | 'failed' | null>(null);
  const shareTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (shareTimer.current) {
        clearTimeout(shareTimer.current);
      }
    },
    [],
  );

  const handleShare = useCallback(async () => {
    const outcome = await shareArticle(article);
    if (outcome === 'copied' || outcome === 'failed') {
      if (shareTimer.current) {
        clearTimeout(shareTimer.current);
      }
      setShareNote(outcome);
      shareTimer.current = setTimeout(() => setShareNote(null), 4000);
    }
  }, [article]);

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
      <ScrollView showsVerticalScrollIndicator={false} bounces={true}>
        {/* The reading column: one measure, centred */}
        <View style={[styles.content, { paddingHorizontal: gutter }]}>
          {/* Back Button */}
          <View style={styles.topRow}>
            <Button
              variant="quiet"
              label="Back"
              accessibilityLabel="Back to the list"
              style={styles.back}
              onPress={() => navigation.goBack()}
            />
          </View>

          {/* Source */}
          <AppText variant="label" style={styles.sourceText}>
            {article.source}
          </AppText>

          {/* Title */}
          <AppText
            variant={isWide ? 'headline' : 'statement'}
            headingLevel={1}
            style={styles.title}
          >
            {article.title}
          </AppText>

          {/* Meta */}
          <View style={styles.metaRow}>
            {article.author && (
              <AppText variant="meta" color="textSecondary">
                By {article.author}
              </AppText>
            )}
            <AppText variant="meta" color="textTertiary">
              {formatDetailDate(article.publishedAt)}
              {minutes ? `, ${minutes} min read` : ''}
            </AppText>
          </View>

          {/* Photograph */}
          {imageUri && !imageFailed ? (
            <Image
              source={{ uri: imageUri }}
              onError={() => setImageFailed(true)}
              style={[
                styles.heroImage,
                {
                  borderColor: colors.border,
                  backgroundColor: colors.skeleton,
                },
              ]}
              resizeMode="cover"
              accessibilityIgnoresInvertColors
            />
          ) : null}

          {/* Action buttons */}
          <View style={styles.actionRow}>
            <Button
              variant="quiet"
              selected={isBookmarked}
              label={isBookmarked ? 'Saved' : 'Save'}
              testID="article-save"
              style={styles.actionButton}
              onPress={handleBookmark}
            />
            <Button
              variant="quiet"
              label={shareNote === 'copied' ? 'Link copied' : 'Share'}
              style={styles.actionButton}
              onPress={handleShare}
            />
            {listen.available ? (
              <Button
                variant="quiet"
                selected={isListening}
                label={isListening ? 'Stop' : 'Listen'}
                accessibilityLabel={
                  isListening
                    ? 'Stop reading this article aloud'
                    : 'Read this article aloud'
                }
                style={styles.actionButton}
                onPress={handleListen}
              />
            ) : null}
          </View>

          {shareNote === 'failed' && (
            <AppText
              variant="meta"
              color="error"
              accessibilityRole="alert"
              style={styles.shareNote}
            >
              This browser could not share or copy the link. Use Open and copy
              the address from there.
            </AppText>
          )}

          {/* Divider */}
          <Rule />

          {/* Three-bullet AI summary */}
          <ArticleSummary article={article} fullText={offline.text} />

          {/* Article Content */}
          <ArticleBody
            article={article}
            entry={isBookmarked ? offline.entry : null}
            offlineText={isBookmarked ? offline.text : null}
          />

          {/* Read Full Article */}
          <Button
            variant="primary"
            label={`Read at ${article.source}`}
            accessibilityLabel={`Read the full article at ${article.source}, in the browser`}
            style={styles.readFullButton}
            onPress={handleOpenInBrowser}
          />

          {/* Lists and the reader's note */}
          <Rule />
          <View style={styles.quickActions}>
            <ArticleOrganise article={article} isSaved={isBookmarked} />
          </View>

          {/* Follow a topic, mute the publisher */}
          <Rule />
          <View style={styles.quickActions}>
            <ArticleQuickActions article={article} />
          </View>

          {/* API Source indicator */}
          <AppText variant="meta" color="textTertiary" style={styles.apiSource}>
            Supplied by {article.apiSource === 'newsapi' ? 'NewsAPI' : 'GNews'}.
            The article belongs to {article.source}.
          </AppText>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    width: '100%',
    maxWidth: layout.measure + space.xl * 2,
    alignSelf: 'center',
    paddingBottom: space.xl,
  },
  back: {
    marginLeft: -space.xs,
  },
  topRow: {
    flexDirection: 'row',
    paddingTop: space.md,
    paddingBottom: space.lg,
  },
  sourceText: { marginBottom: space.xs },
  title: { marginBottom: space.sm },
  metaRow: { gap: space.xxs, marginBottom: space.lg },
  heroImage: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: radius.card,
    borderWidth: rule.hair,
    marginBottom: space.lg,
  },
  actionRow: {
    flexDirection: 'row',
    gap: space.sm,
    marginLeft: -space.xs,
    marginBottom: space.sm,
  },
  actionButton: {},
  shareNote: { marginBottom: space.md },
  readFullButton: {
    alignSelf: 'flex-start',
    paddingHorizontal: space.lg,
    marginBottom: space.md,
  },
  quickActions: { marginTop: space.lg, marginBottom: space.lg },
  apiSource: { marginBottom: space.md },
});

export default ArticleDetailScreen;
