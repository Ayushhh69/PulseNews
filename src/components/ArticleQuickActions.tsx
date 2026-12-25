/**
 * ArticleQuickActions - under an article: follow a topic it is about, and
 * mute its publisher. Both write to the preferences slice and can be undone
 * here or in settings.
 */
import React, { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import { useAppDispatch } from '../hooks/useAppDispatch';
import { useAppSelector } from '../hooks/useAppSelector';
import {
  followTopic,
  muteSource,
  selectFollowedTopics,
  selectMutedSources,
  unfollowTopic,
  unmuteSource,
} from '../store/slices/preferencesSlice';
import {
  isFollowing,
  isSourceMuted,
  suggestTopics,
} from '../utils/personalization';
import { space } from '../constants/colors';
import type { Article } from '../types/article';
import AppText from './AppText';
import Button from './Button';

interface ArticleQuickActionsProps {
  article: Article;
}

const ArticleQuickActions: React.FC<ArticleQuickActionsProps> = ({
  article,
}) => {
  const dispatch = useAppDispatch();
  const topics = useAppSelector(selectFollowedTopics);
  const muted = useAppSelector(selectMutedSources);

  // Suggestions are worked out once per article, so a topic stays on the
  // row (now marked as followed) after it is pressed.
  const suggestions = useMemo(
    () => suggestTopics(article, []),
    [article],
  );
  const sourceMuted = isSourceMuted(article.source, muted);
  const hasSource = article.source.trim() !== '' && article.source !== 'Unknown';

  if (suggestions.length === 0 && !hasSource) {
    return null;
  }

  return (
    <View style={styles.container}>
      {suggestions.length > 0 && (
        <>
          <AppText variant="label" color="textSecondary">
            Follow a topic from this article
          </AppText>
          <View style={styles.row}>
            {suggestions.map(topic => {
              const following = isFollowing(topics, topic);
              return (
                <Button
                  key={topic}
                  variant="ghost"
                  selected={following}
                  label={following ? `Following ${topic}` : `Follow ${topic}`}
                  accessibilityLabel={
                    following
                      ? `Stop following ${topic}`
                      : `Follow the topic ${topic}`
                  }
                  onPress={() =>
                    dispatch(
                      following ? unfollowTopic(topic) : followTopic(topic),
                    )
                  }
                />
              );
            })}
          </View>
        </>
      )}
      {hasSource && (
        <View style={styles.row}>
          <Button
            variant="ghost"
            selected={sourceMuted}
            label={
              sourceMuted
                ? `Unmute ${article.source}`
                : `Mute ${article.source}`
            }
            accessibilityLabel={
              sourceMuted
                ? `Show articles from ${article.source} again`
                : `Hide all articles from ${article.source}`
            }
            onPress={() =>
              dispatch(
                sourceMuted
                  ? unmuteSource(article.source)
                  : muteSource(article.source),
              )
            }
          />
        </View>
      )}
      {sourceMuted && (
        <AppText
          variant="meta"
          color="textSecondary"
          accessibilityLiveRegion="polite"
        >
          Articles from {article.source} are now hidden from the feed, For
          you and search.
        </AppText>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    gap: space.xs,
    marginBottom: space.lg,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.xs,
  },
});

export default ArticleQuickActions;
