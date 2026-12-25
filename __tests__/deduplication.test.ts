import {
  deduplicateArticles,
  generateArticleId,
} from '../src/utils/deduplication';

const article = (url: string, title: string) => ({ url, title });

describe('generateArticleId', () => {
  it('gives the same id for the same URL', () => {
    const url = 'https://example.com/story?id=1';
    expect(generateArticleId(url)).toBe(generateArticleId(url));
  });

  it('gives different ids for different URLs', () => {
    expect(generateArticleId('https://example.com/a')).not.toBe(
      generateArticleId('https://example.com/b'),
    );
  });

  it('returns a non-negative base-36 string, also for an empty URL', () => {
    expect(generateArticleId('https://example.com/a')).toMatch(/^[0-9a-z]+$/);
    expect(generateArticleId('')).toBe('0');
  });
});

describe('deduplicateArticles', () => {
  it('keeps distinct articles in their original order', () => {
    const articles = [
      article('https://a.com/1', 'Markets rally after rate decision'),
      article('https://b.com/2', 'New telescope images released'),
    ];
    expect(deduplicateArticles(articles)).toEqual(articles);
  });

  it('drops a repeated URL and keeps the first copy', () => {
    const first = article('https://a.com/1', 'Markets rally');
    const result = deduplicateArticles([
      first,
      article('https://a.com/1', 'A completely different headline'),
    ]);
    expect(result).toEqual([first]);
  });

  it('treats titles that differ only in case and punctuation as one story', () => {
    const first = article('https://a.com/1', 'Markets Rally: Stocks Up!');
    const result = deduplicateArticles([
      first,
      article('https://b.com/2', 'markets rally   stocks up'),
    ]);
    expect(result).toEqual([first]);
  });

  it('treats a truncated title as the same story', () => {
    const first = article(
      'https://a.com/1',
      'Markets rally after the central bank holds rates - Reuters',
    );
    const result = deduplicateArticles([
      first,
      article('https://b.com/2', 'Markets rally after the central bank'),
    ]);
    expect(result).toEqual([first]);
  });

  it('does not match short titles by substring', () => {
    const articles = [
      article('https://a.com/1', 'Markets'),
      article('https://b.com/2', 'Markets rally after rate decision'),
    ];
    expect(deduplicateArticles(articles)).toHaveLength(2);
  });

  it('keeps different stories whose titles have no letters or digits to compare', () => {
    const articles = [
      article('https://a.com/1', '速報：市場が急騰'),
      article('https://b.com/2', '新しい望遠鏡の画像'),
    ];
    expect(deduplicateArticles(articles)).toHaveLength(2);
    expect(
      deduplicateArticles([
        articles[0],
        article('https://c.com/3', '速報：市場が急騰'),
      ]),
    ).toHaveLength(1);
  });

  it('returns an empty list for no articles', () => {
    expect(deduplicateArticles([])).toEqual([]);
  });
});
