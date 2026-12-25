/**
 * Addresses for the web build: each tab and each page one level down has
 * its own URL, so the browser's Back button, a reload and a shared link
 * all land where the reader was.
 *
 *   /                 Today            /briefing          the daily briefing
 *   /for-you          For you          /search            Search
 *   /saved            Saved            /settings          Settings
 *   /settings/:page   one settings page (privacy, sources, topics, ...)
 *
 * An article, a story's sources and a list are opened with data the URL
 * cannot hold, so while one is open the address stays that of the screen
 * it was opened from, and a reload returns there.
 *
 * Android and iOS do not use this; their links (the widget, a notification)
 * are handled in hooks/useExternalOpens.
 */
import {
  getPathFromState as defaultGetPathFromState,
  type LinkingOptions,
} from '@react-navigation/native';
import type { TabParamList } from './types';

const config = {
  screens: {
    HomeTab: { screens: { HomeFeed: '', Briefing: 'briefing' } },
    ForYouTab: { screens: { ForYouFeed: 'for-you' } },
    SearchTab: { screens: { SearchMain: 'search' } },
    BookmarksTab: { screens: { BookmarksList: 'saved' } },
    SettingsTab: {
      screens: { SettingsHome: 'settings', SettingsPage: 'settings/:page' },
    },
  },
} as const;

/** The address of each tab's own screen, for the links in the tab bar */
export const TAB_PATHS: Record<string, string> = {
  HomeTab: '/',
  ForYouTab: '/for-you',
  SearchTab: '/search',
  BookmarksTab: '/saved',
  SettingsTab: '/settings',
};

/** Screens that have an address of their own */
const ADDRESSED = new Set([
  'HomeFeed',
  'Briefing',
  'ForYouFeed',
  'SearchMain',
  'BookmarksList',
  'SettingsHome',
  'SettingsPage',
]);

interface RouteLike {
  name: string;
  params?: object;
  state?: StateLike;
}
interface StateLike {
  index?: number;
  routes: RouteLike[];
}

/**
 * The state with every stack cut back to its last screen that has an
 * address. Tabs (whose routes hold a nested state) are kept as they are.
 */
export function addressableState(state: StateLike): StateLike {
  const routes = state.routes.map(route =>
    route.state ? { ...route, state: addressableState(route.state) } : route,
  );
  const isStack = routes.every(route => !route.state);
  if (!isStack) {
    return { ...state, routes };
  }
  const focused = state.index ?? routes.length - 1;
  let last = Math.min(focused, routes.length - 1);
  while (last > 0 && !ADDRESSED.has(routes[last].name)) {
    last -= 1;
  }
  if (!ADDRESSED.has(routes[last]?.name)) {
    return { ...state, routes };
  }
  return { ...state, index: last, routes: routes.slice(0, last + 1) };
}

export const webLinking: LinkingOptions<TabParamList> = {
  prefixes: [],
  config: config as unknown as LinkingOptions<TabParamList>['config'],
  getPathFromState(state, options) {
    return defaultGetPathFromState(
      addressableState(state as StateLike) as Parameters<
        typeof defaultGetPathFromState
      >[0],
      options,
    );
  },
};

/** Whether the page was opened at an address other than the front page */
export function openedAtInnerAddress(): boolean {
  const path = (globalThis as { location?: { pathname?: string } }).location
    ?.pathname;
  return typeof path === 'string' && path !== '/' && path !== '';
}
