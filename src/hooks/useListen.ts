/**
 * useListen - the Listen controls for components: whether speech exists on
 * this device, and actions that start and steer it.
 */
import { useCallback, useMemo } from 'react';
import { listenController } from '../services/listen';
import { buildSpokenChunks } from '../services/listen/chunks';
import type { ListenItem } from '../services/listen/ListenController';
import { speechLocale } from '../constants/regions';
import { useEdition } from './useEdition';
import type { Article } from '../types/article';

/** The most articles put in one queue ("listen to my feed") */
export const MAX_QUEUE = 20;

export function toListenItem(
  article: Article,
  lang: string,
  fullText?: string | null,
): ListenItem {
  return {
    id: article.id,
    title: article.title,
    source: article.source,
    chunks: buildSpokenChunks(article, fullText),
    lang,
  };
}

export function useListen() {
  const edition = useEdition();
  const lang = speechLocale(edition);

  /** Read one article, with its full text when the app has it */
  const playArticle = useCallback(
    (article: Article, fullText?: string | null) => {
      listenController.play([toListenItem(article, lang, fullText)]);
    },
    [lang],
  );

  /** Read a list of articles in order, from the first */
  const playQueue = useCallback(
    (articles: Article[]) => {
      listenController.play(
        articles.slice(0, MAX_QUEUE).map(item => toListenItem(item, lang)),
      );
    },
    [lang],
  );

  return useMemo(
    () => ({
      available: listenController.isAvailable(),
      playArticle,
      playQueue,
      pause: () => listenController.pause(),
      resume: () => listenController.resume(),
      stop: () => listenController.stop(),
      next: () => listenController.next(),
      previous: () => listenController.previous(),
    }),
    [playArticle, playQueue],
  );
}
