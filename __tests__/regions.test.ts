import {
  COUNTRIES,
  LANGUAGES,
  DEFAULT_EDITION,
  defaultLanguageFor,
  editionKey,
  gnewsParams,
  newsApiHeadlineParams,
  newsApiSearchParams,
  normalizeEdition,
  speechLocale,
} from '../src/constants/regions';
import {
  feedCacheKey,
  forYouCacheKey,
  searchCacheKey,
  widgetCacheKey,
} from '../src/utils/cacheKeys';

describe('regions', () => {
  it('offers the countries and languages GNews documents', () => {
    expect(COUNTRIES).toHaveLength(37);
    expect(LANGUAGES).toHaveLength(26);
    expect(new Set(COUNTRIES.map(c => c.code)).size).toBe(37);
    expect(new Set(LANGUAGES.map(l => l.code)).size).toBe(26);
  });

  it('gives every country a language the app offers', () => {
    const languages = new Set(LANGUAGES.map(l => l.code));
    for (const country of COUNTRIES) {
      expect(languages.has(defaultLanguageFor(country.code))).toBe(true);
    }
  });

  describe('normalizeEdition', () => {
    it('defaults to US English', () => {
      expect(normalizeEdition(undefined)).toEqual(DEFAULT_EDITION);
      expect(normalizeEdition({})).toEqual({ country: 'us', language: 'en' });
    });

    it('replaces values the app does not offer', () => {
      expect(normalizeEdition({ country: 'zz', language: 'xx' })).toEqual(
        DEFAULT_EDITION,
      );
      expect(normalizeEdition({ country: 42, language: null })).toEqual(
        DEFAULT_EDITION,
      );
    });

    it('fills a missing language from the country', () => {
      expect(normalizeEdition({ country: 'jp' })).toEqual({
        country: 'jp',
        language: 'ja',
      });
    });

    it('keeps a language that differs from the country default', () => {
      expect(normalizeEdition({ country: 'ch', language: 'fr' })).toEqual({
        country: 'ch',
        language: 'fr',
      });
    });
  });

  describe('NewsAPI parameters', () => {
    it('asks for US headlines only in the US-English edition', () => {
      expect(newsApiHeadlineParams({ country: 'us', language: 'en' })).toEqual({
        country: 'us',
      });
    });

    it.each([
      { country: 'gb', language: 'en' },
      { country: 'de', language: 'de' },
      { country: 'us', language: 'es' },
    ])('does not ask for headlines for %o', edition => {
      expect(newsApiHeadlineParams(edition)).toBeNull();
    });

    it('searches in a language NewsAPI documents, whatever the country', () => {
      expect(newsApiSearchParams({ country: 'de', language: 'de' })).toEqual({
        language: 'de',
      });
      expect(newsApiSearchParams({ country: 'se', language: 'sv' })).toEqual({
        language: 'sv',
      });
    });

    it.each(['ja', 'hi', 'el', 'uk', 'tr', 'bn'])(
      'does not search in %s, which NewsAPI does not document',
      language => {
        expect(newsApiSearchParams({ country: 'us', language })).toBeNull();
      },
    );
  });

  describe('GNews parameters', () => {
    it('sends lang and country under GNews names', () => {
      expect(gnewsParams({ country: 'jp', language: 'ja' })).toEqual({
        lang: 'ja',
        country: 'jp',
      });
    });

    it('leaves out a value GNews does not document', () => {
      expect(gnewsParams({ country: 'zz', language: 'en' })).toEqual({
        lang: 'en',
      });
      expect(gnewsParams({ country: 'us', language: 'ud' })).toEqual({
        country: 'us',
      });
    });
  });

  it('builds a speech locale', () => {
    expect(speechLocale({ country: 'gb', language: 'en' })).toBe('en-GB');
  });
});

describe('cache keys', () => {
  const us = { country: 'us', language: 'en' };
  const de = { country: 'de', language: 'de' };
  const ch = { country: 'ch', language: 'fr' };

  it('names the edition', () => {
    expect(editionKey(us)).toBe('us-en');
    expect(editionKey(undefined)).toBe('us-en');
    expect(editionKey(ch)).toBe('ch-fr');
  });

  it('never gives two editions the same key', () => {
    const builders = [
      (e: typeof us) => feedCacheKey('general', e),
      (e: typeof us) => searchCacheKey('climate', e),
      (e: typeof us) => forYouCacheKey(['climate'], e),
      (e: typeof us) => widgetCacheKey(e),
    ];
    for (const build of builders) {
      const keys = [us, de, ch, { country: 'ch', language: 'de' }].map(build);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  it('separates categories, queries and topic sets within an edition', () => {
    expect(feedCacheKey('general', us)).not.toBe(feedCacheKey('sports', us));
    expect(searchCacheKey('a', us)).not.toBe(searchCacheKey('b', us));
    expect(forYouCacheKey(['a'], us)).not.toBe(forYouCacheKey(['a', 'b'], us));
  });

  it('ignores case, spacing and topic order', () => {
    expect(searchCacheKey('  Climate ', us)).toBe(searchCacheKey('climate', us));
    expect(forYouCacheKey(['b', 'A'], us)).toBe(forYouCacheKey(['a', 'B'], us));
  });
});
