import {
  newestArticle,
  newestTime,
  pickLatestToAnnounce,
} from '../src/utils/latestArticle';
import type { Article } from '../src/types/article';

const article = (id: string, publishedAt: string): Article => ({
  id,
  title: `Title ${id}`,
  description: '',
  content: '',
  url: `https://example.test/${id}`,
  imageUrl: null,
  source: 'Source',
  author: null,
  publishedAt,
  category: 'general',
  apiSource: 'newsapi',
});

const morning = article('a', '2026-01-01T08:00:00Z');
const noon = article('b', '2026-01-01T12:00:00Z');
const evening = article('c', '2026-01-01T18:00:00Z');
const at = (a: Article) => new Date(a.publishedAt).getTime();

describe('newestArticle', () => {
  it('finds the most recently published article whatever the order', () => {
    expect(newestArticle([noon, evening, morning])).toBe(evening);
    expect(newestTime([noon, evening, morning])).toBe(at(evening));
  });

  it('returns null for an empty feed', () => {
    expect(newestArticle([])).toBeNull();
    expect(newestTime([])).toBeNull();
  });

  it('ranks an unreadable date below every real one', () => {
    const undated = article('x', 'not a date');
    expect(newestArticle([undated, morning])).toBe(morning);
  });
});

describe('pickLatestToAnnounce', () => {
  const none = new Set<string>();

  it('announces nothing on the first load, before any baseline exists', () => {
    expect(pickLatestToAnnounce([morning, noon], null, none)).toBeNull();
  });

  it('announces nothing when the feed holds nothing newer than was seen', () => {
    expect(pickLatestToAnnounce([morning, noon], at(noon), none)).toBeNull();
  });

  it('announces the newest article once one arrives after the baseline', () => {
    expect(pickLatestToAnnounce([noon, evening, morning], at(noon), none)).toBe(
      evening,
    );
  });

  it('always picks the newest, never an older unseen one', () => {
    expect(pickLatestToAnnounce([noon, evening], at(morning), none)).toBe(
      evening,
    );
  });

  it('never repeats an article the reader already dismissed', () => {
    expect(
      pickLatestToAnnounce([noon, evening], at(noon), new Set(['c'])),
    ).toBeNull();
  });

  it('announces nothing for an empty feed', () => {
    expect(pickLatestToAnnounce([], at(noon), none)).toBeNull();
  });
});
