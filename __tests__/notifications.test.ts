import { configureStore } from '@reduxjs/toolkit';
import rootReducer from '../src/store/rootReducer';
import * as NewsAggregator from '../src/api/newsAggregator';
import {
  FCM_TOPIC_PREFIX,
  diffTopics,
  fcmNamesFor,
  topicToFcmName,
} from '../src/services/notifications/topics';
import {
  MAX_NOTIFICATIONS_PER_CHECK,
  newestPublished,
  pickArticlesToNotify,
} from '../src/services/notifications/topicWatcher';
import {
  createFcmNotificationService,
  createNotificationService,
  createWebNotificationService,
  inAppNotificationService,
  type NotificationService,
} from '../src/services/notifications/notificationService';
import {
  checkTopicNews,
  disableNotifications,
  enableNotifications,
  pushListener,
  syncPushTopics,
} from '../src/store/pushSync';
import {
  followTopic,
  muteSource,
  selectLastNotifiedAt,
  selectNotificationsEnabled,
  selectPushTopics,
  setNotificationsEnabled,
  unfollowTopic,
} from '../src/store/slices/preferencesSlice';
import { describeNotificationState } from '../src/components/settings/NotificationSettings';
import {
  articleFromFields,
  buildArticleLink,
  parseArticleLink,
} from '../src/utils/articleLink';
import { generateArticleId } from '../src/utils/deduplication';
import type { Article } from '../src/types/article';

const search = NewsAggregator.searchArticles as jest.Mock;

const article = (n: number, over: Partial<Article> = {}): Article => ({
  id: `a${n}`,
  title: `Climate talks enter day ${n}`,
  description: 'Delegates met again.',
  content: '',
  url: `https://news.example.com/story-${n}`,
  imageUrl: null,
  source: 'Example Times',
  author: null,
  publishedAt: new Date(Date.UTC(2026, 11, 1, 10, n)).toISOString(),
  category: 'general',
  apiSource: 'gnews',
  ...over,
});

const T0 = Date.UTC(2026, 11, 1, 10, 0);

/** A service that records what is asked of it */
function fakeService(over: Partial<NotificationService> = {}) {
  const calls: string[] = [];
  const shown: { title: string; body: string; tag: string; onPress?: () => void }[] = [];
  const service: NotificationService = {
    getStatus: jest.fn(async () => ({ kind: 'fcm' as const, permission: 'granted' as const })),
    requestPermission: jest.fn(async () => 'granted' as const),
    subscribe: jest.fn(async name => {
      calls.push(`+${name}`);
      return true;
    }),
    unsubscribe: jest.fn(async name => {
      calls.push(`-${name}`);
      return true;
    }),
    show: jest.fn(notification => {
      shown.push(notification);
      return true;
    }),
    consumeLaunchArticle: jest.fn(async () => null),
    ...over,
  };
  return { service, calls, shown };
}

const makeStore = () => configureStore({ reducer: rootReducer });

describe('topicToFcmName', () => {
  it('names a topic with only characters FCM allows', () => {
    expect(topicToFcmName('AI')).toBe('pulse-topic-ai');
    expect(topicToFcmName('  Climate   Change ')).toBe('pulse-topic-climate%20change');
    expect(topicToFcmName("Women's World Cup (2027)!")).toBe(
      'pulse-topic-women%27s%20world%20cup%20%282027%29%21',
    );
    expect(topicToFcmName('ИИ')).toBe('pulse-topic-%D0%B8%D0%B8');
    for (const topic of ['C++ & Rust/Go', '日本銀行', 'a*b~c_d.e', 'élection 2027']) {
      const name = topicToFcmName(topic)!;
      expect(name.startsWith(FCM_TOPIC_PREFIX)).toBe(true);
      expect(name).toMatch(/^[a-zA-Z0-9\-_.~%]{1,900}$/);
    }
  });

  it('gives the same name whatever the capitals and spacing', () => {
    expect(topicToFcmName('Climate Change')).toBe(topicToFcmName('climate  change'));
  });

  it('gives different topics different names', () => {
    expect(topicToFcmName('a b')).not.toBe(topicToFcmName('a-b'));
    expect(topicToFcmName('a%20b')).not.toBe(topicToFcmName('a b'));
  });

  it('has no name for an empty topic and a valid one for the longest', () => {
    expect(topicToFcmName('')).toBeNull();
    expect(topicToFcmName('   ')).toBeNull();
    // Topics are capped at 60 characters, so even the worst case fits FCM's 900
    expect(topicToFcmName('字'.repeat(200))!.length).toBeLessThanOrEqual(900);
  });

  it('lists names without repeats', () => {
    expect(fcmNamesFor(['AI', 'ai', '', 'Space'])).toEqual([
      'pulse-topic-ai',
      'pulse-topic-space',
    ]);
  });

  it('diffs what to subscribe and unsubscribe', () => {
    expect(diffTopics(['a', 'b'], ['b', 'c'])).toEqual({
      subscribe: ['a'],
      unsubscribe: ['c'],
    });
    expect(diffTopics([], [])).toEqual({ subscribe: [], unsubscribe: [] });
  });
});

describe('pickArticlesToNotify', () => {
  const options = { topics: ['climate'], mutedSources: [], since: T0 };

  it('picks new articles on followed topics, newest first', () => {
    const hits = pickArticlesToNotify(
      [article(1), article(3), article(2), article(0)],
      options,
    );
    expect(hits.map(h => h.article.id)).toEqual(['a3', 'a2', 'a1']);
    expect(hits[0].topic).toBe('climate');
  });

  it('skips old, muted, off-topic and repeated articles', () => {
    const hits = pickArticlesToNotify(
      [
        article(0), // not newer than `since`
        article(1, { source: 'Muted Daily' }),
        article(2, { title: 'Football results', description: 'Scores.' }),
        article(3),
        article(3),
        article(4, { publishedAt: 'not a date' }),
      ],
      { ...options, mutedSources: ['Muted Daily'] },
    );
    expect(hits.map(h => h.article.id)).toEqual(['a3']);
  });

  it('caps how many are announced at once', () => {
    const many = Array.from({ length: 10 }, (_, i) => article(i + 1));
    expect(pickArticlesToNotify(many, options)).toHaveLength(
      MAX_NOTIFICATIONS_PER_CHECK,
    );
    expect(pickArticlesToNotify(many, { ...options, max: 1 })).toHaveLength(1);
  });

  it('announces nothing when no topic is followed', () => {
    expect(pickArticlesToNotify([article(1)], { ...options, topics: [] })).toEqual([]);
  });

  it('finds the newest publication time', () => {
    expect(newestPublished([article(1), article(5), article(2)], 0)).toBe(
      Date.UTC(2026, 11, 1, 10, 5),
    );
    expect(newestPublished([], 42)).toBe(42);
  });
});

describe('notification services', () => {
  it('the in-app service delivers nothing and asks for nothing', async () => {
    expect(await inAppNotificationService.getStatus()).toEqual({
      kind: 'in-app',
      permission: 'default',
    });
    expect(await inAppNotificationService.requestPermission()).toBe('default');
    expect(await inAppNotificationService.subscribe('x')).toBe(false);
    expect(inAppNotificationService.show({ title: 't', body: 'b', tag: 'x' })).toBe(false);
  });

  it('is the in-app service where nothing else exists (Jest)', async () => {
    expect((await createNotificationService().getStatus()).kind).toBe('in-app');
  });

  describe('web', () => {
    function host(permission = 'default', answer = 'granted') {
      const created: any[] = [];
      class FakeNotification {
        static permission = permission;
        static requestPermission = jest.fn(async () => {
          FakeNotification.permission = answer;
          return answer;
        });
        onclick: (() => void) | null = null;
        close = jest.fn();
        constructor(public title: string, public options: any) {
          created.push(this);
        }
      }
      const focus = jest.fn();
      return { created, focus, api: FakeNotification, host: { Notification: FakeNotification as any, focus } };
    }

    it('falls back to in-app without the Notifications API', async () => {
      expect((await createWebNotificationService({}).getStatus()).kind).toBe('in-app');
    });

    it('reports the permission without asking for it', async () => {
      const h = host('default');
      const service = createWebNotificationService(h.host);
      expect(await service.getStatus()).toEqual({ kind: 'web', permission: 'default' });
      expect(h.api.requestPermission).not.toHaveBeenCalled();
    });

    it('asks only when requestPermission is called', async () => {
      const h = host('default', 'denied');
      const service = createWebNotificationService(h.host);
      expect(await service.requestPermission()).toBe('denied');
      expect(h.api.requestPermission).toHaveBeenCalledTimes(1);
      expect(await service.getStatus()).toEqual({ kind: 'web', permission: 'denied' });
    });

    it('shows nothing without permission', () => {
      const h = host('default');
      const service = createWebNotificationService(h.host);
      expect(service.show({ title: 't', body: 'b', tag: 'x' })).toBe(false);
      expect(h.created).toHaveLength(0);
    });

    it('shows a notification and opens the article when it is pressed', () => {
      const h = host('granted');
      const service = createWebNotificationService(h.host);
      const onPress = jest.fn();
      expect(service.show({ title: 'Title', body: 'Body', tag: 'a1', onPress })).toBe(true);
      expect(h.created[0]).toMatchObject({
        title: 'Title',
        options: { body: 'Body', tag: 'a1' },
      });
      h.created[0].onclick();
      expect(h.focus).toHaveBeenCalled();
      expect(onPress).toHaveBeenCalledTimes(1);
    });

    it('reports failure when the browser refuses to construct one', () => {
      const Throwing: any = function () {
        throw new TypeError('Illegal constructor');
      };
      Throwing.permission = 'granted';
      Throwing.requestPermission = jest.fn();
      const service = createWebNotificationService({ Notification: Throwing });
      expect(service.show({ title: 't', body: 'b', tag: 'x' })).toBe(false);
    });
  });

  describe('fcm', () => {
    function native(available = true, enabled = true) {
      return {
        isAvailable: jest.fn(async () => available),
        areNotificationsEnabled: jest.fn(async () => enabled),
        subscribe: jest.fn(async () => true),
        unsubscribe: jest.fn(async () => true),
        consumeLaunchArticle: jest.fn(async () => ({ url: 'https://x.example.com/a', title: 'T' })),
      };
    }

    it('is in-app when the build has no Firebase project', async () => {
      const n = native(false);
      const request = jest.fn();
      const service = createFcmNotificationService(n, { apiLevel: 34, request });
      expect(await service.getStatus()).toEqual({ kind: 'in-app', permission: 'default' });
      expect(await service.requestPermission()).toBe('default');
      expect(request).not.toHaveBeenCalled();
    });

    it('asks Android 13+ for the notification permission, only on request', async () => {
      const n = native(true, false);
      const request = jest.fn(async () => {
        n.areNotificationsEnabled.mockResolvedValue(true);
        return 'granted';
      });
      const service = createFcmNotificationService(n, { apiLevel: 34, request });
      expect(await service.getStatus()).toEqual({ kind: 'fcm', permission: 'default' });
      expect(request).not.toHaveBeenCalled();
      expect(await service.requestPermission()).toBe('granted');
      expect(request).toHaveBeenCalledWith('android.permission.POST_NOTIFICATIONS');
    });

    it('reports a refusal as denied', async () => {
      const service = createFcmNotificationService(native(true, false), {
        apiLevel: 34,
        request: async () => 'never_ask_again',
      });
      expect(await service.requestPermission()).toBe('denied');
    });

    it('does not ask older Android versions, which have no such permission', async () => {
      const request = jest.fn();
      const service = createFcmNotificationService(native(true, true), {
        apiLevel: 31,
        request,
      });
      expect(await service.requestPermission()).toBe('granted');
      expect(request).not.toHaveBeenCalled();
    });

    it('passes subscriptions to the module and survives its failures', async () => {
      const n = native();
      const service = createFcmNotificationService(n, { apiLevel: 34, request: jest.fn() });
      expect(await service.subscribe('pulse-topic-ai')).toBe(true);
      expect(n.subscribe).toHaveBeenCalledWith('pulse-topic-ai');
      n.unsubscribe.mockRejectedValue(new Error('no network'));
      expect(await service.unsubscribe('pulse-topic-ai')).toBe(false);
      expect(service.show({ title: 't', body: 'b', tag: 'x' })).toBe(false);
      expect(await service.consumeLaunchArticle()).toEqual({
        url: 'https://x.example.com/a',
        title: 'T',
      });
    });
  });
});

describe('turning notifications on and off', () => {
  it('asks for permission, then subscribes to every followed topic', async () => {
    const store = makeStore();
    store.dispatch(followTopic('AI'));
    store.dispatch(followTopic('Climate change'));
    const { service, calls } = fakeService({
      getStatus: jest.fn(async () => ({ kind: 'fcm' as const, permission: 'default' as const })),
    });
    const status = await store.dispatch(enableNotifications(service) as any);
    expect(status).toEqual({ kind: 'fcm', permission: 'granted' });
    expect(service.requestPermission).toHaveBeenCalledTimes(1);
    expect(selectNotificationsEnabled(store.getState())).toBe(true);
    expect([...calls].sort()).toEqual(['+pulse-topic-ai', '+pulse-topic-climate%20change']);
    expect([...selectPushTopics(store.getState())].sort()).toEqual([
      'pulse-topic-ai',
      'pulse-topic-climate%20change',
    ]);
    expect(selectLastNotifiedAt(store.getState())).toBeGreaterThan(0);
  });

  it('stays off when permission is refused', async () => {
    const store = makeStore();
    store.dispatch(followTopic('AI'));
    const { service, calls } = fakeService({
      getStatus: jest.fn(async () => ({ kind: 'web' as const, permission: 'default' as const })),
      requestPermission: jest.fn(async () => 'denied' as const),
    });
    const status = await store.dispatch(enableNotifications(service) as any);
    expect(status).toEqual({ kind: 'web', permission: 'denied' });
    expect(selectNotificationsEnabled(store.getState())).toBe(false);
    expect(calls).toEqual([]);
  });

  it('never asks where only the in-app banner exists', async () => {
    const store = makeStore();
    const requestPermission = jest.fn();
    const status = await store.dispatch(
      enableNotifications({ ...inAppNotificationService, requestPermission }) as any,
    );
    expect(status.kind).toBe('in-app');
    expect(requestPermission).not.toHaveBeenCalled();
    expect(selectNotificationsEnabled(store.getState())).toBe(false);
  });

  it('does not ask again when permission is already granted', async () => {
    const store = makeStore();
    const { service } = fakeService();
    await store.dispatch(enableNotifications(service) as any);
    expect(service.requestPermission).not.toHaveBeenCalled();
    expect(selectNotificationsEnabled(store.getState())).toBe(true);
  });

  it('follows the followed topics once on', async () => {
    const store = makeStore();
    const { service, calls } = fakeService();
    store.dispatch(followTopic('AI'));
    await store.dispatch(enableNotifications(service) as any);
    store.dispatch(followTopic('Space'));
    store.dispatch(unfollowTopic('AI'));
    await store.dispatch(syncPushTopics(service) as any);
    expect(calls).toEqual(['+pulse-topic-ai', '-pulse-topic-ai', '+pulse-topic-space']);
    expect(selectPushTopics(store.getState())).toEqual(['pulse-topic-space']);
    // Nothing to do: nothing is asked of the service
    calls.length = 0;
    await store.dispatch(syncPushTopics(service) as any);
    expect(calls).toEqual([]);
  });

  it('remembers what failed and tries it again next time', async () => {
    const store = makeStore();
    store.dispatch(followTopic('AI'));
    store.dispatch(followTopic('Space'));
    let online = false;
    const { service } = fakeService({
      subscribe: jest.fn(async name => online || name === 'pulse-topic-ai'),
    });
    await store.dispatch(enableNotifications(service) as any);
    expect(selectPushTopics(store.getState())).toEqual(['pulse-topic-ai']);
    online = true;
    await store.dispatch(syncPushTopics(service) as any);
    expect([...selectPushTopics(store.getState())].sort()).toEqual([
      'pulse-topic-ai',
      'pulse-topic-space',
    ]);
  });

  it('unsubscribes from everything when turned off', async () => {
    const store = makeStore();
    const { service, calls } = fakeService();
    store.dispatch(followTopic('AI'));
    await store.dispatch(enableNotifications(service) as any);
    await store.dispatch(disableNotifications(service) as any);
    expect(calls).toEqual(['+pulse-topic-ai', '-pulse-topic-ai']);
    expect(selectPushTopics(store.getState())).toEqual([]);
    expect(selectNotificationsEnabled(store.getState())).toBe(false);
    // Topics followed while off subscribe to nothing
    store.dispatch(followTopic('Space'));
    await store.dispatch(syncPushTopics(service) as any);
    expect(calls).toHaveLength(2);
  });

  it('syncs through the store listener when a topic is followed', async () => {
    const store = configureStore({
      reducer: rootReducer,
      middleware: getDefault => getDefault().prepend(pushListener.middleware),
    });
    // The real (in-app, under Jest) service is used: nothing is subscribed
    store.dispatch(setNotificationsEnabled(true));
    store.dispatch(followTopic('AI'));
    await new Promise<void>(resolve => setImmediate(resolve));
    expect(selectPushTopics(store.getState())).toEqual([]);
  });
});

describe('checkTopicNews (web)', () => {
  const webService = () =>
    fakeService({
      getStatus: jest.fn(async () => ({ kind: 'web' as const, permission: 'granted' as const })),
    });

  function ready() {
    const store = makeStore();
    store.dispatch(followTopic('climate'));
    store.dispatch(setNotificationsEnabled(true));
    return store;
  }

  beforeEach(() => {
    search.mockReset();
    search.mockResolvedValue({ articles: [], totalResults: 0, sources: [], hasMore: false });
  });

  it('shows a notification for each new article on a followed topic', async () => {
    const store = ready();
    search.mockResolvedValue({ articles: [article(1), article(2)] });
    const { service, shown } = webService();
    const onPress = jest.fn();
    const count = await store.dispatch(checkTopicNews(service, onPress) as any);
    expect(count).toBe(2);
    expect(shown.map(s => s.tag)).toEqual(['a2', 'a1']);
    expect(shown[0]).toMatchObject({
      title: 'Climate talks enter day 2',
      body: 'climate · Example Times',
    });
    shown[0].onPress!();
    expect(onPress).toHaveBeenCalledWith(expect.objectContaining({ id: 'a2' }));
    // The search uses the followed topics and the chosen edition
    expect(search).toHaveBeenCalledWith('climate', 1, 10, { country: 'us', language: 'en' });
  });

  it('announces an article once', async () => {
    const store = ready();
    search.mockResolvedValue({ articles: [article(1)] });
    const { service, shown } = webService();
    await store.dispatch(checkTopicNews(service) as any);
    await store.dispatch(checkTopicNews(service) as any);
    expect(shown).toHaveLength(1);
    search.mockResolvedValue({ articles: [article(1), article(2)] });
    await store.dispatch(checkTopicNews(service) as any);
    expect(shown.map(s => s.tag)).toEqual(['a1', 'a2']);
  });

  it('respects muted sources', async () => {
    const store = ready();
    store.dispatch(muteSource('Example Times'));
    search.mockResolvedValue({ articles: [article(1)] });
    const { service, shown } = webService();
    expect(await store.dispatch(checkTopicNews(service) as any)).toBe(0);
    expect(shown).toEqual([]);
  });

  it('fetches nothing when off, without topics, without permission or off the web', async () => {
    const { service } = webService();
    const off = makeStore();
    off.dispatch(followTopic('climate'));
    expect(await off.dispatch(checkTopicNews(service) as any)).toBe(0);

    const noTopics = makeStore();
    noTopics.dispatch(setNotificationsEnabled(true));
    expect(await noTopics.dispatch(checkTopicNews(service) as any)).toBe(0);

    const denied = fakeService({
      getStatus: jest.fn(async () => ({ kind: 'web' as const, permission: 'denied' as const })),
    });
    expect(await ready().dispatch(checkTopicNews(denied.service) as any)).toBe(0);

    // On Android Firebase delivers; the app does not poll
    expect(await ready().dispatch(checkTopicNews(fakeService().service) as any)).toBe(0);
    expect(search).not.toHaveBeenCalled();
  });

  it('survives a failed fetch', async () => {
    search.mockRejectedValue(new Error('offline'));
    const { service, shown } = webService();
    expect(await ready().dispatch(checkTopicNews(service) as any)).toBe(0);
    expect(shown).toEqual([]);
  });
});

describe('describeNotificationState', () => {
  it('has a plain line for every state', () => {
    expect(describeNotificationState(null, false, 0)).toMatch(/Checking/);
    expect(
      describeNotificationState({ kind: 'in-app', permission: 'default' }, false, 2),
    ).toMatch(/Latest banner/);
    expect(
      describeNotificationState({ kind: 'fcm', permission: 'denied' }, true, 2),
    ).toMatch(/blocked/);
    expect(
      describeNotificationState({ kind: 'web', permission: 'default' }, false, 2),
    ).toMatch(/^Off\..*while the app is open in a tab/);
    expect(
      describeNotificationState({ kind: 'fcm', permission: 'granted' }, false, 2),
    ).toMatch(/^Off\..*even when the app is closed/);
    expect(
      describeNotificationState({ kind: 'fcm', permission: 'granted' }, true, 0),
    ).toMatch(/follow no topics/);
    expect(
      describeNotificationState({ kind: 'fcm', permission: 'granted' }, true, 1),
    ).toBe('On for 1 topic.');
    expect(
      describeNotificationState({ kind: 'web', permission: 'granted' }, true, 3),
    ).toMatch(/^On for 3 topics\./);
  });
});

describe('article links (widget taps and notification data)', () => {
  const full = article(1, {
    imageUrl: 'https://img.example.com/a.jpg',
    title: 'Talks & “deals”: 50% done?',
  });

  it('round-trips an article through a link', () => {
    const link = buildArticleLink(full);
    expect(link.startsWith('pulsenews://article?url=https%3A%2F%2F')).toBe(true);
    expect(parseArticleLink(link)).toEqual({
      ...full,
      id: generateArticleId(full.url),
      content: '',
    });
  });

  it('builds an article from notification data', () => {
    expect(
      articleFromFields({
        url: 'https://news.example.com/x',
        title: '  A   headline ',
        source: 'Example Times',
      }),
    ).toMatchObject({
      id: generateArticleId('https://news.example.com/x'),
      title: 'A headline',
      source: 'Example Times',
      imageUrl: null,
    });
  });

  it.each([
    ['nothing', null],
    ['a number', 42],
    ['another scheme', 'https://news.example.com/?url=https://a.example.com&title=x'],
    ['another host of the scheme', 'pulsenews://settings?url=https://a.example.com&title=x'],
    ['a look-alike host', 'pulsenews://articles?url=https://a.example.com&title=x'],
    ['no url', 'pulsenews://article?title=x'],
    ['no title', 'pulsenews://article?url=https%3A%2F%2Fa.example.com%2F'],
    ['an http url', 'pulsenews://article?url=http%3A%2F%2Fa.example.com%2F&title=x'],
    ['a javascript url', 'pulsenews://article?url=javascript%3Aalert(1)&title=x'],
    ['a file url', 'pulsenews://article?url=file%3A%2F%2F%2Fetc%2Fpasswd&title=x'],
    ['a url with a space', 'pulsenews://article?url=https%3A%2F%2Fa.example.com%2F%20x&title=x'],
    ['broken escapes', 'pulsenews://article?url=%E0%A4%A&title=x'],
  ])('refuses %s', (_label, link) => {
    expect(parseArticleLink(link)).toBeNull();
  });

  it('drops an insecure image and caps long text', () => {
    const parsed = parseArticleLink(
      `pulsenews://article?url=${encodeURIComponent(
        'https://a.example.com/s',
      )}&title=${'t'.repeat(1000)}&image=${encodeURIComponent(
        'http://img.example.com/a.jpg',
      )}&publishedAt=garbage&url=${encodeURIComponent('https://second.example.com/')}`,
    )!;
    expect(parsed.url).toBe('https://a.example.com/s');
    expect(parsed.title).toHaveLength(300);
    expect(parsed.imageUrl).toBeNull();
    expect(Number.isNaN(new Date(parsed.publishedAt).getTime())).toBe(false);
  });

  it('refuses fields that are not strings', () => {
    expect(articleFromFields({ url: ['https://a.example.com'], title: 'x' })).toBeNull();
    expect(articleFromFields({ url: 'https://a.example.com/', title: { a: 1 } })).toBeNull();
    expect(articleFromFields(undefined)).toBeNull();
  });
});
