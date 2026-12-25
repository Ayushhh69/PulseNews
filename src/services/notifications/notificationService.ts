/**
 * The notification service: one small interface over whatever the platform
 * can do, so the rest of the app never asks which platform it is on.
 *
 * - "fcm":    Android with a Firebase project configured. Followed topics
 *             are Firebase Cloud Messaging topic subscriptions; Firebase
 *             delivers and shows the notifications, app open or not.
 * - "web":    a browser with the Notifications API. There is no push
 *             server, so the app itself checks the followed topics while
 *             it is open and shows a system notification for new articles.
 * - "in-app": everything else (Android built without google-services.json,
 *             iOS, browsers without notifications). Nothing is delivered
 *             outside the app; the "Latest" banner on the home screen is
 *             what announces new articles.
 *
 * Permission is only ever requested by requestPermission(), which the
 * settings screen calls from a button press.
 */
import * as ReactNative from 'react-native';

const { NativeModules, Platform } = ReactNative;
// react-native-web has no PermissionsAndroid export, and a named import of
// it stops the web app from loading at all; read it off the namespace.
const PermissionsAndroid = (
  ReactNative as unknown as {
    PermissionsAndroid?: { request(permission: string): Promise<string> };
  }
).PermissionsAndroid;
import type { ArticleLinkFields } from '../../utils/articleLink';

export type NotificationKind = 'fcm' | 'web' | 'in-app';
export type NotificationPermission = 'granted' | 'denied' | 'default';

export interface NotificationStatus {
  kind: NotificationKind;
  permission: NotificationPermission;
}

export interface LocalNotification {
  title: string;
  body: string;
  /** Replaces an earlier notification with the same tag */
  tag: string;
  onPress?: () => void;
}

export interface NotificationService {
  getStatus(): Promise<NotificationStatus>;
  /** Ask the reader for permission. Call only from a press. */
  requestPermission(): Promise<NotificationPermission>;
  /** Subscribe this device to a delivery topic; false if it did not work */
  subscribe(name: string): Promise<boolean>;
  unsubscribe(name: string): Promise<boolean>;
  /** Show a notification from the app itself (web); false if not shown */
  show(notification: LocalNotification): boolean;
  /**
   * The article of the notification that opened the app, once (fcm), or
   * null. The fields are untrusted; see articleFromFields.
   */
  consumeLaunchArticle(): Promise<ArticleLinkFields | null>;
}

export const inAppNotificationService: NotificationService = {
  getStatus: async () => ({ kind: 'in-app', permission: 'default' }),
  requestPermission: async () => 'default',
  subscribe: async () => false,
  unsubscribe: async () => false,
  show: () => false,
  consumeLaunchArticle: async () => null,
};

// ─── Web ────────────────────────────────────────────────────────

interface WebNotification {
  onclick: (() => void) | null;
  close?: () => void;
}

interface WebNotificationHost {
  Notification?: {
    new (title: string, options?: { body?: string; tag?: string }): WebNotification;
    permission: string;
    requestPermission(): Promise<string>;
  };
  focus?: () => void;
}

const toPermission = (value: unknown): NotificationPermission =>
  value === 'granted' || value === 'denied' ? value : 'default';

export function createWebNotificationService(
  host: WebNotificationHost,
): NotificationService {
  const api = host.Notification;
  if (!api || typeof api.requestPermission !== 'function') {
    return inAppNotificationService;
  }
  return {
    getStatus: async () => ({
      kind: 'web',
      permission: toPermission(api.permission),
    }),
    async requestPermission() {
      try {
        return toPermission(await api.requestPermission());
      } catch {
        return toPermission(api.permission);
      }
    },
    // No server-side topics on the web: following a topic is enough
    subscribe: async () => true,
    unsubscribe: async () => true,
    show(notification) {
      if (api.permission !== 'granted') {
        return false;
      }
      try {
        const shown = new api(notification.title, {
          body: notification.body,
          tag: notification.tag,
        });
        shown.onclick = () => {
          host.focus?.();
          notification.onPress?.();
          shown.close?.();
        };
        return true;
      } catch {
        // Some mobile browsers only allow notifications from a service worker
        return false;
      }
    },
    consumeLaunchArticle: async () => null,
  };
}

// ─── Android (Firebase Cloud Messaging) ─────────────────────────

/** android/app/src/main/java/com/pulsenews/PulseMessagingModule.kt */
export interface NativeMessagingModule {
  /** Whether a Firebase project is configured in this build */
  isAvailable(): Promise<boolean>;
  /** Whether the system currently lets the app post notifications */
  areNotificationsEnabled(): Promise<boolean>;
  subscribe(name: string): Promise<boolean>;
  unsubscribe(name: string): Promise<boolean>;
  consumeLaunchArticle(): Promise<ArticleLinkFields | null>;
}

interface AndroidPermissions {
  /** Android version (API level) */
  apiLevel: number;
  request(permission: string): Promise<string>;
}

const POST_NOTIFICATIONS = 'android.permission.POST_NOTIFICATIONS';

export function createFcmNotificationService(
  native: NativeMessagingModule,
  permissions: AndroidPermissions,
): NotificationService {
  const safely = async <T>(work: () => Promise<T>, fallback: T): Promise<T> => {
    try {
      return await work();
    } catch {
      return fallback;
    }
  };
  const available = () => safely(() => native.isAvailable(), false);

  return {
    async getStatus() {
      if (!(await available())) {
        return { kind: 'in-app', permission: 'default' };
      }
      const enabled = await safely(() => native.areNotificationsEnabled(), false);
      return { kind: 'fcm', permission: enabled ? 'granted' : 'default' };
    },
    async requestPermission() {
      if (!(await available())) {
        return 'default';
      }
      // Before Android 13 there is no run-time permission to ask for
      if (permissions.apiLevel >= 33) {
        const answer = await safely(
          () => permissions.request(POST_NOTIFICATIONS),
          'denied',
        );
        if (answer !== 'granted') {
          return 'denied';
        }
      }
      const enabled = await safely(() => native.areNotificationsEnabled(), false);
      return enabled ? 'granted' : 'denied';
    },
    subscribe: name => safely(() => native.subscribe(name), false),
    unsubscribe: name => safely(() => native.unsubscribe(name), false),
    // Firebase shows the notifications itself
    show: () => false,
    consumeLaunchArticle: () => safely(() => native.consumeLaunchArticle(), null),
  };
}

// ─── Selection ──────────────────────────────────────────────────

export function createNotificationService(): NotificationService {
  if (Platform.OS === 'web') {
    return createWebNotificationService(globalThis as WebNotificationHost);
  }
  if (Platform.OS === 'android') {
    const native = (NativeModules as { PulseMessaging?: NativeMessagingModule })
      .PulseMessaging;
    if (native && typeof native.isAvailable === 'function') {
      return createFcmNotificationService(native, {
        apiLevel: typeof Platform.Version === 'number' ? Platform.Version : 0,
        request: permission =>
          PermissionsAndroid
            ? PermissionsAndroid.request(permission)
            : Promise.resolve('denied'),
      });
    }
  }
  return inAppNotificationService;
}

export const notificationService = createNotificationService();
