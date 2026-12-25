/**
 * Sends the home feed's top headlines to the Android widget whenever they
 * change: after the "general" feed loads or refreshes, and when a publisher
 * is muted or unmuted (so a muted source leaves the widget too).
 */
import { createListenerMiddleware, isAnyOf } from '@reduxjs/toolkit';
import { DEFAULT_CATEGORY } from '../constants/categories';
import { normalizeEdition } from '../constants/regions';
import { feedCacheKey } from '../utils/cacheKeys';
import { fetchArticles, refreshArticles } from './slices/newsSlice';
import {
  muteSource,
  selectMutedSources,
  unmuteSource,
} from './slices/preferencesSlice';
import {
  buildWidgetPayload,
  widgetBridge,
  type WidgetPayload,
} from '../services/widget/widgetBridge';
import type { RootState } from './rootReducer';

/**
 * The payload for the widget from the current state, or null when the feed
 * on screen is not the top headlines of the chosen edition (another
 * category, or an edition whose articles have not arrived yet).
 */
export function widgetPayloadFromState(
  state: RootState,
  now?: number,
): WidgetPayload | null {
  const edition = normalizeEdition(state.settings);
  const { articles, selectedCategory, feedKey } = state.news;
  if (
    selectedCategory !== DEFAULT_CATEGORY ||
    feedKey !== feedCacheKey(DEFAULT_CATEGORY, edition) ||
    articles.length === 0
  ) {
    return null;
  }
  return buildWidgetPayload(articles, {
    mutedSources: selectMutedSources(state),
    edition,
    now,
  });
}

export const widgetListener = createListenerMiddleware();

widgetListener.startListening({
  matcher: isAnyOf(
    fetchArticles.fulfilled,
    refreshArticles.fulfilled,
    muteSource,
    unmuteSource,
  ),
  effect: (_action, api) => {
    if (!widgetBridge.isAvailable()) {
      return;
    }
    const payload = widgetPayloadFromState(api.getState() as RootState);
    if (payload) {
      widgetBridge.push(payload);
    }
  },
});
