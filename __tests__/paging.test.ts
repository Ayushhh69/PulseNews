import {
  NEWSAPI_RESULT_CAP,
  mergePage,
  serviceHasMore,
} from '../src/utils/paging';
import type { Article } from '../src/types/article';

const article = (id: string, title: string): Article => ({
  id,
  title,
  description: '',
  content: '',
  url: `https://example.test/${id}`,
  imageUrl: null,
  source: 'Source',
  author: null,
  publishedAt: '2026-01-01T10:00:00Z',
  category: 'general',
  apiSource: 'gnews',
});

describe('serviceHasMore', () => {
  it('is false when the service did not answer', () => {
    expect(serviceHasMore(null, 1, 10)).toBe(false);
  });

  it('is false when the page came back short', () => {
    expect(serviceHasMore({ received: 7, totalResults: 500 }, 1, 10)).toBe(
      false,
    );
  });

  it('is true for a full page with more counted beyond it', () => {
    expect(serviceHasMore({ received: 10, totalResults: 500 }, 2, 10)).toBe(
      true,
    );
  });

  it('is false once the pages cover the total', () => {
    expect(serviceHasMore({ received: 10, totalResults: 20 }, 2, 10)).toBe(
      false,
    );
  });

  it('stops at the cap even when the service counts far more', () => {
    const full = { received: 10, totalResults: 5000 };
    expect(serviceHasMore(full, 9, 10, NEWSAPI_RESULT_CAP)).toBe(true);
    expect(serviceHasMore(full, 10, 10, NEWSAPI_RESULT_CAP)).toBe(false);
  });
});

describe('mergePage', () => {
  const first = [
    article('1', 'Markets rally after rate decision'),
    article('2', 'City council approves transit plan'),
  ];

  it('appends new articles after the existing ones, in order', () => {
    const next = [article('3', 'New telescope images released today')];
    const { articles, added } = mergePage(first, next);
    expect(articles.map(a => a.id)).toEqual(['1', '2', '3']);
    expect(added).toBe(1);
  });

  it('drops an article whose id is already in the list', () => {
    const { articles, added } = mergePage(first, [first[1]]);
    expect(articles.map(a => a.id)).toEqual(['1', '2']);
    expect(added).toBe(0);
  });

  it('drops the other service copy of a story already shown', () => {
    const copy = article('9', 'Markets rally after rate decision');
    const { articles, added } = mergePage(first, [copy]);
    expect(articles.map(a => a.id)).toEqual(['1', '2']);
    expect(added).toBe(0);
  });

  it('reports nothing added for a page of repeats, so paging can stop', () => {
    expect(mergePage(first, [...first]).added).toBe(0);
    expect(mergePage(first, []).added).toBe(0);
  });
});
