import { configureStore } from '@reduxjs/toolkit';
import rootReducer from '../src/store/rootReducer';
import {
  WIDGET_MAX_ITEMS,
  buildWidgetPayload,
  createWidgetBridge,
  widgetBridge,
} from '../src/services/widget/widgetBridge';
import { widgetPayloadFromState } from '../src/store/widgetSync';
import { parseArticleLink } from '../src/utils/articleLink';
import { feedCacheKey, widgetCacheKey } from '../src/utils/cacheKeys';
import { muteSource } from '../src/store/slices/preferencesSlice';
import { setCountry } from '../src/store/slices/settingsSlice';
import type { Article } from '../src/types/article';

const TOPICS = [
  'Central bank holds interest rates steady',
  'Storm closes airports across the north',
  'Parliament passes new privacy law',
  'Champions crowned after dramatic final',
  'Scientists map deep ocean trench',
  'City unveils car-free centre plan',
  'Museum returns ancient bronze statues',
];

const article = (n: number, over: Partial<Article> = {}): Article => ({
  id: `a${n}`,
  title: TOPICS[n % TOPICS.length],
  description: 'Description.',
  content: '',
  url: `https://news.example.com/story-${n}`,
  imageUrl: null,
  source: `Source ${n}`,
  author: null,
  publishedAt: new Date(Date.UTC(2026, 11, 1, 10, n)).toISOString(),
  category: 'general',
  apiSource: 'gnews',
  ...over,
});

const feed = (count: number) => Array.from({ length: count }, (_, i) => article(i));

describe('buildWidgetPayload', () => {
  const options = { mutedSources: [], edition: { country: 'us', language: 'en' }, now: 1000 };

  it('takes the top headlines in feed order', () => {
    const payload = buildWidgetPayload(feed(7), options);
    expect(payload.key).toBe(widgetCacheKey({ country: 'us', language: 'en' }));
    expect(payload.updatedAt).toBe(1000);
    expect(payload.items).toHaveLength(WIDGET_MAX_ITEMS);
    expect(payload.items[0]).toEqual({
      title: TOPICS[0],
      source: 'Source 0',
      publishedMs: Date.UTC(2026, 11, 1, 10, 0),
      link: expect.stringMatching(/^pulsenews:\/\/article\?url=https%3A%2F%2F/),
    });
    expect(payload.items.map(item => item.title)).toEqual(TOPICS.slice(0, 5));
  });

  it('carries a link that opens the same article in the app', () => {
    const [first] = buildWidgetPayload(feed(1), options).items;
    expect(parseArticleLink(first.link)).toMatchObject({
      url: 'https://news.example.com/story-0',
      title: TOPICS[0],
      source: 'Source 0',
    });
  });

  it('leaves out muted publishers', () => {
    const payload = buildWidgetPayload(feed(4), {
      ...options,
      mutedSources: ['Source 0', 'source 2'],
    });
    expect(payload.items.map(item => item.source)).toEqual(['Source 1', 'Source 3']);
  });

  it('shows one row for a story several sources cover', () => {
    const payload = buildWidgetPayload(
      [
        article(0),
        article(0, { id: 'dup', source: 'Other Wire', url: 'https://other.example.com/x' }),
        article(1),
      ],
      options,
    );
    expect(payload.items.map(item => item.title)).toEqual([TOPICS[0], TOPICS[1]]);
  });

  it('skips articles it could not link to and tidies the text', () => {
    const payload = buildWidgetPayload(
      [
        article(0, { url: 'http://insecure.example.com/a' }),
        article(1, { title: '   ' }),
        article(2, { title: `  Spaced \n out   ${'x'.repeat(300)}`, publishedAt: 'garbage' }),
      ],
      options,
    );
    expect(payload.items).toHaveLength(1);
    expect(payload.items[0].title.startsWith('Spaced out x')).toBe(true);
    expect(payload.items[0].title.length).toBe(160);
    expect(payload.items[0].publishedMs).toBe(0);
  });

  it('keys the payload by edition', () => {
    const fr = buildWidgetPayload(feed(1), {
      ...options,
      edition: { country: 'fr', language: 'fr' },
    });
    expect(fr.key).not.toBe(buildWidgetPayload(feed(1), options).key);
    expect(buildWidgetPayload([], options).items).toEqual([]);
  });
});

describe('widget bridge', () => {
  it('sends the payload as JSON to the native module', () => {
    const setHeadlines = jest.fn();
    const bridge = createWidgetBridge(() => ({ setHeadlines }));
    const payload = buildWidgetPayload(feed(2), { mutedSources: [], now: 5 });
    expect(bridge.isAvailable()).toBe(true);
    expect(bridge.push(payload)).toBe(true);
    expect(JSON.parse(setHeadlines.mock.calls[0][0])).toEqual(payload);
  });

  it('does not resend the same headlines', () => {
    const setHeadlines = jest.fn();
    const bridge = createWidgetBridge(() => ({ setHeadlines }));
    bridge.push(buildWidgetPayload(feed(2), { mutedSources: [], now: 5 }));
    // Same content, written later
    expect(bridge.push(buildWidgetPayload(feed(2), { mutedSources: [], now: 99 }))).toBe(false);
    expect(bridge.push(buildWidgetPayload(feed(3), { mutedSources: [], now: 99 }))).toBe(true);
    expect(setHeadlines).toHaveBeenCalledTimes(2);
  });

  it('is a no-op without the module (iOS, web, Jest) and survives a throwing one', () => {
    const none = createWidgetBridge(() => undefined);
    expect(none.isAvailable()).toBe(false);
    expect(none.push(buildWidgetPayload(feed(1), { mutedSources: [] }))).toBe(false);
    expect(widgetBridge.isAvailable()).toBe(false);

    const broken = createWidgetBridge(() => ({
      setHeadlines: () => {
        throw new Error('dead');
      },
    }));
    expect(broken.push(buildWidgetPayload(feed(1), { mutedSources: [] }))).toBe(false);
  });
});

describe('widgetPayloadFromState', () => {
  const US = { country: 'us', language: 'en' };
  const stateWith = (news: object) => {
    const base = configureStore({ reducer: rootReducer }).getState();
    return { ...base, news: { ...base.news, ...news } };
  };

  it('uses the general feed of the chosen edition', () => {
    const state = stateWith({
      articles: feed(3),
      selectedCategory: 'general',
      feedKey: feedCacheKey('general', US),
    });
    const payload = widgetPayloadFromState(state, 7)!;
    expect(payload.items).toHaveLength(3);
    expect(payload.updatedAt).toBe(7);
  });

  it('sends nothing for another category, another edition or an empty feed', () => {
    expect(
      widgetPayloadFromState(
        stateWith({
          articles: feed(3),
          selectedCategory: 'sports',
          feedKey: feedCacheKey('sports', US),
        }),
      ),
    ).toBeNull();
    expect(
      widgetPayloadFromState(
        stateWith({
          articles: feed(3),
          selectedCategory: 'general',
          feedKey: feedCacheKey('general', { country: 'fr', language: 'fr' }),
        }),
      ),
    ).toBeNull();
    expect(
      widgetPayloadFromState(
        stateWith({
          articles: [],
          selectedCategory: 'general',
          feedKey: feedCacheKey('general', US),
        }),
      ),
    ).toBeNull();
  });

  it('follows the muted sources and the edition in settings', () => {
    const store = configureStore({ reducer: rootReducer });
    store.dispatch(muteSource('Source 1'));
    store.dispatch(setCountry('fr'));
    const state = {
      ...store.getState(),
      news: {
        ...store.getState().news,
        articles: feed(3),
        selectedCategory: 'general',
        feedKey: feedCacheKey('general', { country: 'fr', language: 'fr' }),
      },
    };
    const payload = widgetPayloadFromState(state)!;
    expect(payload.key).toBe(widgetCacheKey({ country: 'fr', language: 'fr' }));
    expect(payload.items.map(item => item.source)).toEqual(['Source 0', 'Source 2']);
  });
});
