/**
 * Share an article with whatever the platform offers.
 *
 * iOS and Android open the system share sheet. On the web the same Share
 * API only exists where the browser implements navigator.share (mostly
 * phones); desktop browsers get the link copied to the clipboard instead,
 * so the Share button always does something a reader can see.
 */
import { Platform, Share } from 'react-native';
import type { Article } from '../types/article';

export type ShareOutcome = 'shared' | 'copied' | 'dismissed' | 'failed';

interface WebNavigator {
  share?: (data: {
    title?: string;
    text?: string;
    url?: string;
  }) => Promise<void>;
  clipboard?: { writeText(text: string): Promise<void> };
}

function webNavigator(): WebNavigator | undefined {
  return (globalThis as { navigator?: WebNavigator }).navigator;
}

export async function shareArticle(article: Article): Promise<ShareOutcome> {
  if (Platform.OS !== 'web') {
    try {
      const result = await Share.share({
        message: `${article.title}\n\n${article.url}`,
        title: article.title,
      });
      return result.action === Share.dismissedAction ? 'dismissed' : 'shared';
    } catch {
      return 'failed';
    }
  }

  const nav = webNavigator();

  if (nav?.share) {
    try {
      await nav.share({ title: article.title, url: article.url });
      return 'shared';
    } catch (error) {
      // The reader closed the sheet: not a failure, and nothing to copy.
      if (error instanceof Error && error.name === 'AbortError') {
        return 'dismissed';
      }
    }
  }

  if (nav?.clipboard?.writeText) {
    try {
      await nav.clipboard.writeText(article.url);
      return 'copied';
    } catch {
      return 'failed';
    }
  }

  return 'failed';
}
