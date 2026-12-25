/**
 * ArticleBody - the text of an article on its page.
 *
 * A saved article shows the full text kept on the device for offline
 * reading, with the publisher named and the original one press away.
 * Otherwise (not saved, still saving, or the publisher's page could not be
 * read) it shows what the news service supplied, and says so when a saved
 * article has no full text.
 */
import React from 'react';
import { View, StyleSheet } from 'react-native';
import AppText from './AppText';
import { space } from '../constants/colors';
import type { Article } from '../types/article';
import type { OfflineEntry } from '../utils/offlineBudget';

interface ArticleBodyProps {
  article: Article;
  /** The article's offline entry, when it is saved */
  entry: OfflineEntry | null;
  /** The stored full text, once read from the device */
  offlineText: string | null;
}

/** What the news service supplied, without its "[+123 chars]" marker */
export function suppliedText(
  article: Pick<Article, 'content' | 'description'>,
): string {
  return (
    article.content ||
    article.description ||
    'No content available.'
  ).replace(/\s*(…|\.\.\.)?\s*\[\+?\d+ chars\]\s*$/, '…');
}

/** The one-line note under the text of a saved article, or null */
export function offlineNote(
  entry: OfflineEntry | null,
  hasText: boolean,
  source: string,
): string | null {
  if (!entry) {
    return null;
  }
  switch (entry.status) {
    case 'full':
      return hasText
        ? `Saved on this device for offline reading. Text from ${source}; the original is linked below.`
        : null;
    case 'saving':
      return 'Saving the full text for offline reading…';
    case 'unavailable':
      return `Full text unavailable: the page at ${source} could not be read. This is the description the news service supplied; the original is linked below.`;
    case 'removed':
      return 'The offline copy of this article was removed to free space. This is the description the news service supplied.';
    default:
      return null;
  }
}

const ArticleBody: React.FC<ArticleBodyProps> = ({
  article,
  entry,
  offlineText,
}) => {
  const paragraphs = offlineText
    ? offlineText.split(/\n{2,}/).filter(part => part.trim() !== '')
    : null;
  const note = offlineNote(entry, paragraphs !== null, article.source);

  return (
    <View style={styles.container}>
      {paragraphs ? (
        <View style={styles.paragraphs}>
          {paragraphs.map((paragraph, index) => (
            <AppText key={index} variant="reading">
              {paragraph}
            </AppText>
          ))}
        </View>
      ) : (
        <AppText variant="reading">{suppliedText(article)}</AppText>
      )}
      {note ? (
        <AppText
          variant="meta"
          color="textTertiary"
          accessibilityLiveRegion="polite"
          style={styles.note}
        >
          {note}
        </AppText>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { marginTop: space.lg, marginBottom: space.lg },
  paragraphs: { gap: space.md },
  note: { marginTop: space.md },
});

export default ArticleBody;
