/**
 * useExternalOpens - the ways an article is opened from outside the app,
 * mounted once next to the navigator:
 *
 * - a pulsenews://article link (the Android home-screen widget);
 * - a tap on a push notification that started or resumed the app;
 * - on the web, the periodic look for new articles on followed topics,
 *   whose notifications open the article when pressed.
 */
import { useEffect } from 'react';
import { AppState, Linking } from 'react-native';
import { useAppDispatch } from './useAppDispatch';
import { useAppSelector } from './useAppSelector';
import { APP_CONFIG } from '../constants/config';
import { openArticle } from '../navigation/navigationRef';
import { notificationService } from '../services/notifications/notificationService';
import { selectNotificationsEnabled } from '../store/slices/preferencesSlice';
import { checkTopicNews } from '../store/pushSync';
import { articleFromFields, parseArticleLink } from '../utils/articleLink';

/** The first look after the app opens, so a short visit still gets one */
const FIRST_CHECK_DELAY_MS = 60 * 1000;

export function useExternalOpens(): void {
  const dispatch = useAppDispatch();
  const notificationsOn = useAppSelector(selectNotificationsEnabled);

  // Links from the widget
  useEffect(() => {
    const open = (link: string | null | undefined) => {
      const article = parseArticleLink(link);
      if (article) {
        openArticle(article);
      }
    };
    Promise.resolve(Linking.getInitialURL?.())
      .then(open)
      .catch(() => undefined);
    const subscription = Linking.addEventListener?.('url', event =>
      open(event?.url),
    );
    return () => subscription?.remove?.();
  }, []);

  // A notification that opened the app
  useEffect(() => {
    const check = () => {
      notificationService
        .consumeLaunchArticle()
        .then(fields => {
          const article = articleFromFields(fields);
          if (article) {
            openArticle(article);
          }
        })
        .catch(() => undefined);
    };
    check();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') {
        check();
      }
    });
    return () => subscription.remove();
  }, []);

  // The web's stand-in for push
  useEffect(() => {
    if (!notificationsOn) {
      return;
    }
    let interval: ReturnType<typeof setInterval> | null = null;
    let first: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;
    const look = () => {
      dispatch(checkTopicNews(undefined, openArticle) as any);
    };
    notificationService.getStatus().then(status => {
      if (cancelled || status.kind !== 'web') {
        return;
      }
      first = setTimeout(look, FIRST_CHECK_DELAY_MS);
      interval = setInterval(look, APP_CONFIG.TOPIC_CHECK_INTERVAL);
    });
    return () => {
      cancelled = true;
      if (first) {
        clearTimeout(first);
      }
      if (interval) {
        clearInterval(interval);
      }
    };
  }, [dispatch, notificationsOn]);
}
