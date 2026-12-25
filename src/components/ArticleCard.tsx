/**
 * ArticleCard - Renders a news article preview.
 *
 * Two compositions of the same content:
 * - "row":  a ruled index row, the words on the left and a small plate on
 *           the right. The default, used by every list.
 * - "lead": the front page's lead story, the headline set large beside (or
 *           under, on a phone) its photograph.
 *
 * Performance: Wrapped in React.memo to prevent unnecessary re-renders
 * in FlatList. Only re-renders when article data or read status changes.
 */
import React, { memo, useCallback, useState } from 'react';
import { View, Image, Pressable, StyleSheet } from 'react-native';
import type { Article } from '../types/article';
import { formatArticleDate } from '../utils/dateFormatter';
import { truncateAtWord } from '../utils/text';
import { useTheme } from '../hooks/useTheme';
import { useAppSelector } from '../hooks/useAppSelector';
import { radius, rule, space } from '../constants/colors';
import { selectDataSaver } from '../store/slices/settingsSlice';
import AppText from './AppText';
import Button from './Button';

interface ArticleCardProps {
  article: Article;
  onPress: (article: Article) => void;
  onBookmarkPress?: (article: Article) => void;
  isBookmarked?: boolean;
  /** Composition; the content and handlers are the same in both */
  variant?: 'row' | 'lead';
  /** Places the lead's photograph beside the words instead of above them */
  wide?: boolean;
  /** Fixed width, for a list laid out in columns */
  width?: number;
  /** Publishers reporting this story, when it stands for a cluster */
  sourceCount?: number;
  /** Opens the list of every source of the story */
  onSourcesPress?: (article: Article) => void;
  /** Names the right-hand action when it is not Save (e.g. in a list) */
  bookmarkLabel?: string;
}

interface WebPressState {
  pressed: boolean;
  hovered?: boolean;
}

const ArticleCard: React.FC<ArticleCardProps> = ({
  article,
  onPress,
  onBookmarkPress,
  isBookmarked = false,
  variant = 'row',
  wide = false,
  width,
  sourceCount = 1,
  onSourcesPress,
  bookmarkLabel,
}) => {
  const { colors } = useTheme();
  // "Text only" (Settings, Reading): no photograph is requested at all
  const textOnly = useAppSelector(selectDataSaver);
  const isRead = useAppSelector(state =>
    state.history.readArticleIds.includes(article.id),
  );

  const handlePress = useCallback(() => {
    onPress(article);
  }, [article, onPress]);

  const handleBookmarkPress = useCallback(() => {
    onBookmarkPress?.(article);
  }, [article, onBookmarkPress]);

  const handleSourcesPress = useCallback(() => {
    onSourcesPress?.(article);
  }, [article, onSourcesPress]);

  // A photograph that fails to load (a dead link, a host that refuses
  // cross-site requests) leaves the row as words only, not an empty plate.
  const [imageFailed, setImageFailed] = useState(false);
  // A row's plate takes its place only once the picture has arrived.
  const [imageLoaded, setImageLoaded] = useState(false);

  const isLead = variant === 'lead';
  const besideImage = isLead && wide;

  const image =
    article.imageUrl && !imageFailed && !textOnly ? (
      <Image
        source={{ uri: article.imageUrl }}
        onError={() => setImageFailed(true)}
        onLoad={() => setImageLoaded(true)}
        style={[
          isLead ? styles.leadImage : styles.rowImage,
          besideImage && styles.leadImageWide,
          !isLead && !imageLoaded && styles.imagePending,
          { borderColor: colors.border, backgroundColor: colors.skeleton },
        ]}
        resizeMode="cover"
        accessibilityIgnoresInvertColors
      />
    ) : null;

  const words = (
    <View style={styles.words}>
      {/* Source & Date Row */}
      <View style={styles.metaRow}>
        <AppText variant="label" style={styles.source}>
          {article.source}
        </AppText>
        {isRead && (
          <AppText variant="meta" color="textTertiary">
            Read
          </AppText>
        )}
        <AppText variant="meta" color="textTertiary">
          {formatArticleDate(article.publishedAt)}
        </AppText>
      </View>

      {/* Title */}
      <AppText
        variant={besideImage ? 'headline' : isLead ? 'statement' : 'title'}
        color={isRead && !isLead ? 'textTertiary' : 'text'}
        headingLevel={isLead ? 2 : 3}
        style={[styles.title, besideImage && styles.leadTitleWide]}
      >
        {article.title}
      </AppText>

      {/* Description */}
      {article.description ? (
        <AppText variant={isLead ? 'body' : 'summary'} color="textSecondary">
          {truncateAtWord(article.description, isLead ? 240 : 140)}
        </AppText>
      ) : null}
    </View>
  );

  return (
    <View
      style={[
        styles.container,
        isLead && styles.leadContainer,
        { borderBottomColor: isLead ? colors.borderStrong : colors.border },
        width !== undefined && { width },
      ]}
    >
      <Pressable
        onPress={handlePress}
        testID="story-link"
        accessibilityRole="link"
        accessibilityLabel={article.title}
        style={state => [
          isLead && !besideImage ? styles.leadMain : styles.rowMain,
          besideImage && styles.leadMainWide,
          (state as WebPressState).hovered || state.pressed
            ? { backgroundColor: colors.readOverlay }
            : null,
        ]}
      >
        {isLead && !besideImage ? image : null}
        {words}
        {isLead && !besideImage ? null : image}
      </Pressable>

      {/* Bottom Row */}
      <View style={styles.bottomRow}>
        {article.author ? (
          <AppText
            variant="meta"
            color="textTertiary"
            numberOfLines={1}
            style={styles.author}
          >
            By {article.author}
          </AppText>
        ) : (
          <View style={styles.author} />
        )}

        {sourceCount > 1 && onSourcesPress && (
          <Button
            variant="quiet"
            label={`${sourceCount} sources`}
            onPress={handleSourcesPress}
            accessibilityLabel={`See all ${sourceCount} sources for: ${article.title}`}
          />
        )}

        {onBookmarkPress && (
          <Button
            variant="quiet"
            label={bookmarkLabel ?? (isBookmarked ? 'Saved' : 'Save')}
            selected={isBookmarked && !bookmarkLabel}
            style={styles.save}
            onPress={handleBookmarkPress}
            accessibilityLabel={
              bookmarkLabel
                ? `${bookmarkLabel}: ${article.title}`
                : isBookmarked
                ? `Remove from saved: ${article.title}`
                : `Save: ${article.title}`
            }
          />
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    borderBottomWidth: rule.hair,
    paddingTop: space.md,
  },
  leadContainer: {
    paddingTop: space.lg,
  },
  rowMain: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
    borderRadius: radius.card,
  },
  leadMain: {
    gap: space.md,
    borderRadius: radius.card,
  },
  leadMainWide: {
    gap: space.xl,
    alignItems: 'stretch',
  },
  words: {
    flex: 1,
    minWidth: 0,
  },
  rowImage: {
    width: 96,
    height: 96,
    borderRadius: radius.card,
    borderWidth: rule.hair,
  },
  leadImage: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: radius.card,
    borderWidth: rule.hair,
  },
  leadImageWide: {
    width: '56%',
  },
  imagePending: {
    width: 0,
    height: 0,
    borderWidth: 0,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space.sm,
    marginBottom: space.xxs,
  },
  source: {
    flexGrow: 1,
    flexShrink: 1,
  },
  title: {
    marginBottom: space.xs,
  },
  leadTitleWide: {
    marginBottom: space.sm,
  },
  bottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 44,
    marginTop: 'auto',
  },
  author: {
    flex: 1,
  },
  save: {
    // The label, not the padding, meets the column edge.
    marginRight: -space.xs,
  },
});

// Memoize to prevent re-renders in FlatList
export default memo(ArticleCard, (prev, next) => {
  return (
    prev.article.id === next.article.id &&
    prev.isBookmarked === next.isBookmarked &&
    prev.variant === next.variant &&
    prev.wide === next.wide &&
    prev.width === next.width &&
    prev.sourceCount === next.sourceCount
  );
});
