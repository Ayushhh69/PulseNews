import { listSources, refineResults } from '../src/utils/searchFilters';
import type { Article } from '../src/types/article';

const article = (id: string, source: string, publishedAt: string): Article => ({
  id,
  title: `Title ${id}`,
  description: '',
  content: '',
  url: `https://example.test/${id}`,
  imageUrl: null,
  source,
  author: null,
  publishedAt,
  category: 'search',
  apiSource: 'newsapi',
});

const results = [
  article('a', 'Alpha', '2026-01-02T10:00:00Z'),
  article('b', 'Beta', '2026-01-03T10:00:00Z'),
  article('c', 'Alpha', '2026-01-01T10:00:00Z'),
  article('d', 'Gamma', 'not a date'),
];

describe('listSources', () => {
  it('lists each source once, most frequent first, then by name', () => {
    expect(listSources(results)).toEqual(['Alpha', 'Beta', 'Gamma']);
  });

  it('is empty for no results', () => {
    expect(listSources([])).toEqual([]);
  });
});

describe('refineResults', () => {
  it('sorts newest first, with undated articles last', () => {
    expect(refineResults(results, 'newest', null).map(a => a.id)).toEqual([
      'b',
      'a',
      'c',
      'd',
    ]);
  });

  it('sorts oldest first', () => {
    expect(refineResults(results, 'oldest', null).map(a => a.id)).toEqual([
      'd',
      'c',
      'a',
      'b',
    ]);
  });

  it('keeps only the chosen source', () => {
    expect(refineResults(results, 'newest', 'Alpha').map(a => a.id)).toEqual([
      'a',
      'c',
    ]);
  });

  it('does not reorder the array it was given', () => {
    const before = results.map(a => a.id);
    refineResults(results, 'oldest', null);
    expect(results.map(a => a.id)).toEqual(before);
  });
});
