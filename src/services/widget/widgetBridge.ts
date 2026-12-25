/**
 * The bridge to the Android home-screen widget.
 *
 * The widget does no fetching of its own: it draws the headlines the app
 * last loaded. Whenever the home feed's top headlines change, the app
 * writes a small payload to storage the widget can read (SharedPreferences,
 * through the PulseWidget native module) and the widget redraws.
 *
 * On iOS, the web and under Jest there is no module and nothing is sent.
 */
import { NativeModules } from 'react-native';
import { buildArticleLink } from '../../utils/articleLink';
import { widgetCacheKey } from '../../utils/cacheKeys';
import { clusterArticles } from '../../utils/deduplication';
import { filterMuted } from '../../utils/personalization';
import type { Edition } from '../../constants/regions';
import type { Article } from '../../types/article';

/** Headlines sent; the widget shows as many as fit its size */
export const WIDGET_MAX_ITEMS = 5;
const MAX_TITLE = 160;
const MAX_SOURCE = 40;

export interface WidgetItem {
  title: string;
  source: string;
  /** Publication time, epoch ms (0 when unknown) */
  publishedMs: number;
  /** pulsenews://article?... link that opens the article in the app */
  link: string;
}

export interface WidgetPayload {
  /** Edition the headlines were loaded for (see widgetCacheKey) */
  key: string;
  /** When the app wrote this (epoch ms) */
  updatedAt: number;
  items: WidgetItem[];
}

/**
 * The widget's content from the home feed: the lead article of each story
 * (so one story is one row), without muted publishers, in feed order.
 */
export function buildWidgetPayload(
  articles: Article[],
  options: {
    mutedSources: readonly string[];
    edition?: Partial<Edition> | null;
    now?: number;
    max?: number;
  },
): WidgetPayload {
  const { mutedSources, edition, now = Date.now(), max = WIDGET_MAX_ITEMS } =
    options;
  const stories = clusterArticles(filterMuted(articles, mutedSources));
  const items: WidgetItem[] = [];
  for (const story of stories) {
    const article = story.primary;
    const title = article.title.replace(/\s+/g, ' ').trim();
    if (!title || !/^https:\/\//i.test(article.url)) {
      continue;
    }
    const time = new Date(article.publishedAt).getTime();
    items.push({
      title: title.slice(0, MAX_TITLE),
      source: article.source.trim().slice(0, MAX_SOURCE),
      publishedMs: Number.isNaN(time) ? 0 : time,
      link: buildArticleLink(article),
    });
    if (items.length >= max) {
      break;
    }
  }
  return { key: widgetCacheKey(edition), updatedAt: now, items };
}

/** android/app/src/main/java/com/pulsenews/PulseWidgetModule.kt */
interface NativeWidgetModule {
  setHeadlines(json: string): void;
}

/** What identifies a payload's content, ignoring when it was written */
const contentOf = (payload: WidgetPayload) =>
  JSON.stringify([payload.key, payload.items]);

export function createWidgetBridge(
  getModule: () => NativeWidgetModule | null | undefined,
) {
  let lastContent: string | null = null;
  return {
    isAvailable: () => typeof getModule()?.setHeadlines === 'function',
    /** Send the payload to the widget; false if nothing was sent */
    push(payload: WidgetPayload): boolean {
      const module = getModule();
      if (!module || typeof module.setHeadlines !== 'function') {
        return false;
      }
      // The same headlines again: leave the widget alone
      const content = contentOf(payload);
      if (content === lastContent) {
        return false;
      }
      try {
        module.setHeadlines(JSON.stringify(payload));
        lastContent = content;
        return true;
      } catch {
        return false;
      }
    },
  };
}

export const widgetBridge = createWidgetBridge(
  () => (NativeModules as { PulseWidget?: NativeWidgetModule }).PulseWidget,
);
