import {
  clusterArticles,
  deduplicateArticles,
  isSameStory,
  publisherKey,
  stripPublisherSuffix,
  titleSimilarity,
  titleTokens,
} from '../src/utils/deduplication';
import { mergePage } from '../src/utils/paging';
import type { Article } from '../src/types/article';

let counter = 0;
const article = (
  title: string,
  source: string,
  publishedAt = '2026-03-01T10:00:00Z',
): Article => {
  counter += 1;
  return {
    id: `id${counter}`,
    title,
    description: '',
    content: '',
    url: `https://example.test/${counter}`,
    imageUrl: null,
    source,
    author: null,
    publishedAt,
    category: 'general',
    apiSource: 'gnews',
  };
};

describe('titleTokens', () => {
  it('lowercases, drops punctuation and stop words, and removes repeats', () => {
    expect(titleTokens('The Fed holds rates: what the Fed said!')).toEqual([
      'fed',
      'hold',
      'rate',
    ]);
  });

  it('drops a trailing publisher credit', () => {
    expect(stripPublisherSuffix('Markets rally after rate cut - Reuters')).toBe(
      'Markets rally after rate cut',
    );
    expect(stripPublisherSuffix('Markets rally after rate cut | BBC News')).toBe(
      'Markets rally after rate cut',
    );
    expect(titleTokens('Markets rally after rate cut - Reuters')).not.toContain(
      'reuter',
    );
  });

  it('keeps a dash that is part of the headline', () => {
    const title =
      'Storm warning - thousands told to leave their homes before nightfall';
    expect(stripPublisherSuffix(title)).toBe(title);
    expect(stripPublisherSuffix('Up - Down')).toBe('Up - Down');
  });

  it('treats a possessive and a plural as the bare word', () => {
    expect(titleTokens("Germany's banks raise rates")).toEqual(
      titleTokens('Germanys bank raise rate'),
    );
  });

  it('tokenizes Cyrillic, Greek, Arabic and accented Latin on spaces', () => {
    expect(titleTokens('Рынки растут после решения')).toEqual([
      'рынки',
      'растут',
      'после',
      'решения',
    ]);
    expect(titleTokens('Οι αγορές ανεβαίνουν')).toHaveLength(3);
    expect(titleTokens('الأسواق ترتفع بعد القرار')).toHaveLength(4);
    expect(titleTokens('Élections: résultats à Lyon')).toEqual([
      'élections',
      'résultats',
      'à',
      'lyon',
    ]);
  });

  it('cuts Chinese and Japanese into character pairs', () => {
    expect(titleTokens('市場が急騰')).toEqual(['市場', '場が', 'が急', '急騰']);
    expect(titleTokens('速報：市場')).toEqual(['速報', '市場']);
  });

  it('gives no tokens for a headline of symbols only', () => {
    expect(titleTokens('!!! ??? —')).toEqual([]);
    expect(titleTokens('')).toEqual([]);
  });
});

describe('titleSimilarity', () => {
  it('is 1 for the same words in another order or case', () => {
    expect(
      titleSimilarity('Markets Rally After Rate Cut', 'rate cut: markets rally'),
    ).toBe(1);
  });

  it('is 0 for headlines with nothing in common', () => {
    expect(
      titleSimilarity('Markets rally after rate cut', 'Telescope images released'),
    ).toBe(0);
  });

  it('is the share of significant words in common', () => {
    // {market, rally, rate, cut} and {market, fall, rate, cut}: 3 of 5
    expect(
      titleSimilarity('Markets rally after rate cut', 'Markets fall after rate cut'),
    ).toBeCloseTo(0.6);
  });

  it('is 0, not 1, when neither headline has any token', () => {
    expect(titleSimilarity('???', '!!!')).toBe(0);
  });
});

describe('isSameStory', () => {
  const at = (title: string, publishedAt?: string) => ({ title, publishedAt });

  it('matches two publishers wording one story alike', () => {
    expect(
      isSameStory(
        at('Central bank holds interest rates steady - Reuters'),
        at('Central bank holds rates steady as inflation cools | AP News'),
      ),
    ).toBe(true);
  });

  it('matches a headline with the same headline cut short', () => {
    expect(
      isSameStory(
        at('Markets rally after the central bank holds rates and signals cuts'),
        at('Markets rally after the central bank holds rates'),
      ),
    ).toBe(true);
  });

  it('does not match different stories that share a word or two', () => {
    expect(
      isSameStory(
        at('Central bank holds interest rates steady'),
        at('Central station closed after signal failure'),
      ),
    ).toBe(false);
    expect(
      isSameStory(
        at('Apple unveils new iPhone at September event'),
        at('Apple harvest hits record high in Washington'),
      ),
    ).toBe(false);
  });

  it('does not match a very short headline by overlap', () => {
    expect(isSameStory(at('Markets'), at('Markets rally after rate cut'))).toBe(
      false,
    );
    expect(isSameStory(at('Markets rally'), at('Rally markets'))).toBe(true);
  });

  it('respects the time window', () => {
    const title = 'Central bank holds interest rates steady';
    expect(
      isSameStory(
        at(title, '2026-03-01T10:00:00Z'),
        at(title, '2026-03-02T09:00:00Z'),
      ),
    ).toBe(true);
    // The same words a month later are the next meeting, not this one
    expect(
      isSameStory(
        at(title, '2026-03-01T10:00:00Z'),
        at(title, '2026-04-01T10:00:00Z'),
      ),
    ).toBe(false);
    expect(
      isSameStory(
        at(title, '2026-03-01T10:00:00Z'),
        at(title, '2026-03-02T09:00:00Z'),
        { windowHours: 6 },
      ),
    ).toBe(false);
  });

  it('does not apply the window when a date is missing or unreadable', () => {
    const title = 'Central bank holds interest rates steady';
    expect(isSameStory(at(title, 'not a date'), at(title, undefined))).toBe(
      true,
    );
  });

  it('takes the threshold as an option', () => {
    const a = at('Markets rally after rate cut');
    const b = at('Markets fall after rate cut');
    expect(isSameStory(a, b)).toBe(true);
    expect(isSameStory(a, b, { threshold: 0.7 })).toBe(false);
  });

  describe('titles without ASCII letters', () => {
    it('does not call different non-ASCII headlines the same story', () => {
      // The earlier bug: these normalised to nothing and so "matched"
      expect(isSameStory(at('速報：市場が急騰'), at('新しい望遠鏡の画像'))).toBe(
        false,
      );
      expect(
        isSameStory(at('Рынки растут после решения'), at('Новые снимки телескопа')),
      ).toBe(false);
      expect(isSameStory(at('الأسواق ترتفع'), at('صور جديدة للتلسكوب'))).toBe(
        false,
      );
    });

    it('does match the same non-ASCII story', () => {
      expect(
        isSameStory(
          at('日銀が金利を据え置き、市場は急騰'),
          at('日銀が金利を据え置き 市場は急騰'),
        ),
      ).toBe(true);
      expect(
        isSameStory(
          at('Рынки растут после решения центробанка'),
          at('Рынки растут после решения центробанка - ТАСС'),
        ),
      ).toBe(true);
    });

    it('compares symbol-only headlines as written', () => {
      expect(isSameStory(at('???'), at('!!!'))).toBe(false);
      expect(isSameStory(at('???'), at(' ??? '))).toBe(true);
      expect(isSameStory(at(''), at('Markets rally after rate cut'))).toBe(
        false,
      );
    });
  });
});

describe('publisherKey', () => {
  it('ignores case, "The", "News" and punctuation', () => {
    expect(publisherKey('The BBC News')).toBe(publisherKey('bbc'));
    expect(publisherKey('Reuters.com')).toBe(publisherKey('Reuters'));
    expect(publisherKey('AP News')).not.toBe(publisherKey('BBC News'));
  });
});

describe('deduplicateArticles and publishers', () => {
  it('still drops one publisher’s story arriving from both services', () => {
    const first = article('Markets rally after rate cut', 'Reuters');
    const copy = article('Markets Rally After Rate Cut!', 'reuters');
    expect(deduplicateArticles([first, copy])).toEqual([first]);
  });

  it('keeps the same headline from another publisher, for clustering', () => {
    const first = article('Markets rally after rate cut', 'Reuters');
    const other = article('Markets rally after rate cut', 'AP News');
    expect(deduplicateArticles([first, other])).toEqual([first, other]);
  });
});

describe('clusterArticles', () => {
  const fedA = () => article('Central bank holds interest rates steady', 'Reuters');
  const fedB = () =>
    article('Central bank holds rates steady as inflation cools', 'AP News');
  const fedC = () =>
    article('Central bank holds interest rates steady - BBC', 'BBC News');
  const telescope = () => article('New telescope images released today', 'Space');
  const transit = () => article('City council approves transit plan', 'Gazette');

  it('groups one story from several publishers into one cluster', () => {
    const a = fedA();
    const t = telescope();
    const b = fedB();
    const c = fedC();
    const clusters = clusterArticles([a, t, b, c]);

    expect(clusters).toHaveLength(2);
    expect(clusters[0].id).toBe(a.id);
    expect(clusters[0].primary).toBe(a);
    expect(clusters[0].articles).toEqual([a, b, c]);
    expect(clusters[0].sources).toEqual(['Reuters', 'AP News', 'BBC News']);
    expect(clusters[1].articles).toEqual([t]);
    expect(clusters[1].sources).toEqual(['Space']);
  });

  it('counts a publisher once however many of its articles join', () => {
    const a = fedA();
    const again = article(
      'Central bank holds interest rates steady, again',
      'reuters',
    );
    const [cluster] = clusterArticles([a, again]);
    expect(cluster.articles).toHaveLength(2);
    expect(cluster.sources).toEqual(['Reuters']);
  });

  it('keeps every article exactly once', () => {
    const list = [fedA(), telescope(), fedB(), transit(), fedC()];
    const clusters = clusterArticles(list);
    const all = clusters.flatMap(c => c.articles);
    expect(all).toHaveLength(list.length);
    expect(new Set(all.map(a => a.id)).size).toBe(list.length);
  });

  it('ignores a repeated id', () => {
    const a = fedA();
    expect(clusterArticles([a, a])[0].articles).toEqual([a]);
  });

  it('separates the same headline published outside the time window', () => {
    const march = article(
      'Central bank holds interest rates steady',
      'Reuters',
      '2026-03-01T10:00:00Z',
    );
    const april = article(
      'Central bank holds interest rates steady',
      'AP News',
      '2026-04-01T10:00:00Z',
    );
    expect(clusterArticles([march, april])).toHaveLength(2);
  });

  it('does not chain: a member that drifts does not pull in a third story', () => {
    const lead = article('Storm closes northern airports overnight', 'A');
    const near = article('Storm closes northern airports and rail lines', 'B');
    const far = article('Rail lines closed by strike in the south', 'C');
    const clusters = clusterArticles([lead, near, far]);
    expect(clusters).toHaveLength(2);
    expect(clusters[0].articles).toEqual([lead, near]);
    expect(clusters[1].articles).toEqual([far]);
  });

  it('never clusters different non-ASCII headlines together', () => {
    const list = [
      article('速報：市場が急騰', 'NHK'),
      article('新しい望遠鏡の画像', 'Asahi'),
      article('Рынки растут после решения', 'ТАСС'),
      article('!!!', 'X'),
      article('???', 'Y'),
    ];
    expect(clusterArticles(list)).toHaveLength(5);
  });

  it('clusters the same non-ASCII story from two publishers', () => {
    const a = article('日銀が金利を据え置き、市場は急騰', 'NHK');
    const b = article('日銀が金利を据え置き 市場は急騰', 'Asahi');
    const clusters = clusterArticles([a, b]);
    expect(clusters).toHaveLength(1);
    expect(clusters[0].sources).toEqual(['NHK', 'Asahi']);
  });

  it('returns nothing for an empty list', () => {
    expect(clusterArticles([])).toEqual([]);
  });

  describe('across pages loaded by infinite scroll', () => {
    it('keeps the clusters on screen and lets a later page add sources', () => {
      const a = fedA();
      const t = telescope();
      const page1 = [a, t];
      const before = clusterArticles(page1);

      const b = fedB();
      const tr = transit();
      const merged = mergePage(page1, [tr, b]);
      expect(merged.added).toBe(2);

      const after = clusterArticles(merged.articles);
      // Same clusters, same order, same lead articles
      expect(after.slice(0, 2).map(c => c.id)).toEqual(before.map(c => c.id));
      expect(after[0].primary).toBe(a);
      // The story gained a source; the new story went to the end
      expect(after[0].sources).toEqual(['Reuters', 'AP News']);
      expect(after[0].articles).toEqual([a, b]);
      expect(after[2].primary).toBe(tr);
    });

    it('gives the same clusters however the list was paged', () => {
      const list = [fedA(), telescope(), fedB(), transit(), fedC()];
      const whole = clusterArticles(list);

      let shown: Article[] = [];
      for (const pageOfTwo of [list.slice(0, 2), list.slice(2, 4), list.slice(4)]) {
        shown = mergePage(shown, pageOfTwo).articles;
      }
      const paged = clusterArticles(shown);

      expect(paged.map(c => c.articles.map(a => a.id))).toEqual(
        whole.map(c => c.articles.map(a => a.id)),
      );
    });

    it('does not count a page of other publishers’ copies as empty', () => {
      const page1 = [fedA()];
      const { added } = mergePage(page1, [fedB()]);
      expect(added).toBe(1);
    });

    it('still drops the other service copy of the same publisher’s article', () => {
      const a = fedA();
      const copy = article('Central bank holds interest rates steady', 'Reuters');
      expect(mergePage([a], [copy]).added).toBe(0);
    });
  });
});
