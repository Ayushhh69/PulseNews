/**
 * A handle on the navigator for code outside the screens: a notification
 * that was tapped, a link from the home-screen widget.
 */
import { createNavigationContainerRef } from '@react-navigation/native';
import type { Article } from '../types/article';
import type { TabParamList } from './types';

export const navigationRef = createNavigationContainerRef<TabParamList>();

/** An article asked for before the navigator was ready */
let pending: Article | null = null;

/** Open an article's page in the Home tab */
export function openArticle(article: Article): void {
  if (!navigationRef.isReady()) {
    pending = article;
    return;
  }
  navigationRef.navigate('HomeTab', {
    screen: 'ArticleDetail',
    params: { article },
    // Keep the feed under the article, so Back has somewhere to go
    initial: false,
  });
}

/** Called by the navigation container when it is ready */
export function flushPendingArticle(): void {
  if (pending && navigationRef.isReady()) {
    const article = pending;
    pending = null;
    openArticle(article);
  }
}
