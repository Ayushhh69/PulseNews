/**
 * Keeps notifications in step with the reader's choices.
 *
 * - Turning notifications on (a button in settings) asks for permission
 *   and subscribes the device to one delivery topic per followed topic.
 * - Following or unfollowing a topic afterwards subscribes or unsubscribes.
 * - Turning them off unsubscribes from everything.
 * - On the web, where the app itself has to look for news, checkTopicNews
 *   fetches the followed topics and shows a notification for new articles.
 *
 * The delivery topics the device is known to be subscribed to are kept in
 * the preferences slice, so a change that failed (no network) is retried
 * the next time anything changes or the app starts.
 */
import { createListenerMiddleware, isAnyOf } from '@reduxjs/toolkit';
import { REHYDRATE } from 'redux-persist';
import * as NewsAggregator from '../api/newsAggregator';
import { API_CONFIG } from '../constants/config';
import { normalizeEdition } from '../constants/regions';
import {
  followTopic,
  notifiedUntil,
  pushTopicsSynced,
  selectFollowedTopics,
  selectLastNotifiedAt,
  selectMutedSources,
  selectNotificationsEnabled,
  selectPushTopics,
  setNotificationsEnabled,
  unfollowTopic,
} from './slices/preferencesSlice';
import {
  notificationService,
  type NotificationPermission,
  type NotificationService,
  type NotificationStatus,
} from '../services/notifications/notificationService';
import { diffTopics, fcmNamesFor } from '../services/notifications/topics';
import {
  newestPublished,
  pickArticlesToNotify,
} from '../services/notifications/topicWatcher';
import { buildForYouQuery } from '../utils/personalization';
import type { Article } from '../types/article';
import type { RootState } from './rootReducer';

type Dispatch = (action: any) => any;
type GetState = () => RootState;

/** Subscribe and unsubscribe until the device matches the followed topics */
export const syncPushTopics =
  (service: NotificationService = notificationService) =>
  async (dispatch: Dispatch, getState: GetState): Promise<void> => {
    const state = getState();
    const current = selectPushTopics(state);
    const enabled = selectNotificationsEnabled(state);
    const desired = enabled ? fcmNamesFor(selectFollowedTopics(state)) : [];
    const { subscribe, unsubscribe } = diffTopics(desired, current);
    if (subscribe.length === 0 && unsubscribe.length === 0) {
      return;
    }
    const subscribed = new Set(current);
    for (const name of unsubscribe) {
      if (await service.unsubscribe(name)) {
        subscribed.delete(name);
      }
    }
    for (const name of subscribe) {
      if (await service.subscribe(name)) {
        subscribed.add(name);
      }
    }
    dispatch(pushTopicsSynced([...subscribed]));
  };

/**
 * Turn notifications on. Asks for permission, so it must only be called
 * from a press. Resolves with what the reader (or the system) answered.
 */
export const enableNotifications =
  (service: NotificationService = notificationService) =>
  async (dispatch: Dispatch): Promise<NotificationStatus> => {
    const before = await service.getStatus();
    if (before.kind === 'in-app') {
      return before;
    }
    const permission: NotificationPermission =
      before.permission === 'granted'
        ? 'granted'
        : await service.requestPermission();
    if (permission === 'granted') {
      // Only articles published from now on are announced
      dispatch(notifiedUntil(Date.now()));
      dispatch(setNotificationsEnabled(true));
      await dispatch(syncPushTopics(service));
    }
    return { kind: before.kind, permission };
  };

export const disableNotifications =
  (service: NotificationService = notificationService) =>
  async (dispatch: Dispatch): Promise<void> => {
    dispatch(setNotificationsEnabled(false));
    await dispatch(syncPushTopics(service));
  };

/**
 * The web's stand-in for push: fetch the followed topics and show a
 * notification for each new matching article (a few at most). Does nothing
 * unless notifications are on, permitted, and of the "web" kind.
 * Resolves with the number of notifications shown.
 */
export const checkTopicNews =
  (
    service: NotificationService = notificationService,
    onPress?: (article: Article) => void,
  ) =>
  async (dispatch: Dispatch, getState: GetState): Promise<number> => {
    const state = getState();
    const topics = selectFollowedTopics(state);
    if (!selectNotificationsEnabled(state) || topics.length === 0) {
      return 0;
    }
    const status = await service.getStatus();
    if (status.kind !== 'web' || status.permission !== 'granted') {
      return 0;
    }
    const { query } = buildForYouQuery(topics);
    if (!query) {
      return 0;
    }
    let articles: Article[];
    try {
      const result = await NewsAggregator.searchArticles(
        query,
        1,
        API_CONFIG.PAGE_SIZE,
        normalizeEdition(state.settings),
      );
      articles = result.articles;
    } catch {
      return 0;
    }
    const since = selectLastNotifiedAt(getState());
    const hits = pickArticlesToNotify(articles, {
      topics,
      mutedSources: selectMutedSources(getState()),
      since,
    });
    let shown = 0;
    for (const { article, topic } of hits) {
      const displayed = service.show({
        title: article.title,
        body: `${topic} · ${article.source}`,
        tag: article.id,
        onPress: onPress ? () => onPress(article) : undefined,
      });
      if (displayed) {
        shown++;
      }
    }
    // Everything fetched now counts as seen, shown or not
    dispatch(notifiedUntil(newestPublished(articles, since)));
    return shown;
  };

export const pushListener = createListenerMiddleware();

pushListener.startListening({
  matcher: isAnyOf(followTopic, unfollowTopic),
  effect: async (_action, api) => {
    await api.dispatch(syncPushTopics() as any);
  },
});

pushListener.startListening({
  predicate: action => action.type === REHYDRATE,
  effect: async (_action, api) => {
    // Retries subscriptions that did not go through last time
    await api.dispatch(syncPushTopics() as any);
  },
});
