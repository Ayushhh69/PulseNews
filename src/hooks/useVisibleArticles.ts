/**
 * The articles a list may show: the given ones without those from
 * publishers the reader has muted and those holding a muted keyword. Every
 * list of fetched articles (feed, search, For you) goes through this before
 * it is clustered or drawn. Feeds may also leave out what was already
 * opened (`hideRead`, Settings, Reading).
 */
import { useMemo } from 'react';
import { useAppSelector } from './useAppSelector';
import {
  selectMutedKeywords,
  selectMutedSources,
} from '../store/slices/preferencesSlice';
import { selectHideRead } from '../store/slices/settingsSlice';
import { filterHidden } from '../utils/personalization';

export function useVisibleArticles<
  T extends { id?: string; source: string; title: string; description?: string },
>(articles: T[], options: { feed?: boolean } = {}): T[] {
  const mutedSources = useAppSelector(selectMutedSources);
  const mutedKeywords = useAppSelector(selectMutedKeywords);
  const hideRead = useAppSelector(selectHideRead) && options.feed === true;
  const readIds = useAppSelector(state => state.history.readArticleIds);
  return useMemo(() => {
    const visible = filterHidden(articles, mutedSources, mutedKeywords);
    if (!hideRead || readIds.length === 0) {
      return visible;
    }
    const read = new Set(readIds);
    return visible.filter(a => a.id === undefined || !read.has(a.id));
  }, [articles, mutedSources, mutedKeywords, hideRead, readIds]);
}
