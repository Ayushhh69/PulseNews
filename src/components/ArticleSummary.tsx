/**
 * ArticleSummary - three bullet points summarising the article, written by
 * the summary function (Claude). Shown from the cache when the article has
 * been summarised before; otherwise fetched once. When the function is not
 * configured or cannot be reached the section says so quietly in one line.
 */
import React, { useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { useAppDispatch } from '../hooks/useAppDispatch';
import { useAppSelector } from '../hooks/useAppSelector';
import { selectAiSummaries } from '../store/slices/settingsSlice';
import { selectSummary, summaryCached } from '../store/slices/summariesSlice';
import { buildSummaryInput, fetchSummary } from '../api/summaryService';
import { useTheme } from '../hooks/useTheme';
import { radius, space } from '../constants/colors';
import type { Article } from '../types/article';
import AppText from './AppText';

interface ArticleSummaryProps {
  article: Article;
  /** Full text saved for offline reading, when the article has it */
  fullText?: string | null;
}

type Status = 'idle' | 'loading' | 'unavailable' | 'tooShort';

const ArticleSummary: React.FC<ArticleSummaryProps> = ({
  article,
  fullText,
}) => {
  const { colors } = useTheme();
  const dispatch = useAppDispatch();
  const enabled = useAppSelector(selectAiSummaries);
  const cached = useAppSelector(state => selectSummary(state, article.url));
  const [status, setStatus] = useState<Status>('idle');

  const hasCached = cached !== null;

  useEffect(() => {
    if (!enabled || hasCached) {
      return;
    }
    const input = buildSummaryInput(article, fullText);
    if (!input) {
      setStatus('tooShort');
      return;
    }
    let current = true;
    setStatus('loading');
    fetchSummary(input).then(result => {
      if (!current) {
        return;
      }
      if (result.status === 'ok') {
        dispatch(summaryCached({ url: article.url, bullets: result.bullets }));
        setStatus('idle');
      } else {
        setStatus('unavailable');
      }
    });
    return () => {
      current = false;
    };
    // The summary belongs to the article; text arriving later (the offline
    // copy) does not ask again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, hasCached, article.url, dispatch]);

  if (!enabled || (!cached && (status === 'idle' || status === 'tooShort'))) {
    return null;
  }

  if (!cached && status !== 'loading') {
    // Nothing to show: one quiet line, not an empty box.
    return (
      <AppText
        variant="meta"
        color="textTertiary"
        accessibilityLiveRegion="polite"
        style={styles.unavailable}
      >
        Summaries are unavailable right now.
      </AppText>
    );
  }

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.surfaceElevated,
        },
      ]}
    >
      <AppText variant="label" color="textSecondary" headingLevel={2}>
        Summary
      </AppText>
      {cached ? (
        <>
          <View accessibilityRole="list" style={styles.list}>
            {cached.bullets.map((bullet, index) => (
              <View key={index} style={styles.item}>
                <View
                  style={[styles.mark, { backgroundColor: colors.primary }]}
                />
                <AppText variant="body" style={styles.itemText}>
                  {bullet}
                </AppText>
              </View>
            ))}
          </View>
          <AppText variant="meta" color="textTertiary">
            Written by AI from the text the app has of this article. It can
            be wrong; the article itself is the source.
          </AppText>
        </>
      ) : (
        <AppText
          variant="meta"
          color="textTertiary"
          accessibilityLiveRegion="polite"
          style={styles.note}
        >
          {status === 'loading'
            ? 'Summarising…'
            : 'Summaries are unavailable right now.'}
        </AppText>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: space.md,
    marginTop: space.lg,
    borderRadius: radius.card,
  },
  list: {
    marginTop: space.xs,
    marginBottom: space.xs,
    gap: space.xs,
  },
  item: {
    flexDirection: 'row',
    gap: space.xs,
  },
  mark: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginTop: 10,
  },
  itemText: {
    flex: 1,
    minWidth: 0,
  },
  unavailable: {
    marginTop: space.md,
  },
  note: {
    marginTop: space.xxs,
  },
});

export default ArticleSummary;
