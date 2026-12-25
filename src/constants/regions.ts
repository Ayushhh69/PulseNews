/**
 * Region (country) and language of the news the app asks for, and how each
 * choice is spelled for the two services.
 *
 * The supported values below are the ones each service documents:
 * - NewsAPI /v2/top-headlines takes `country`, and documents `us` as its only
 *   option. It has no language parameter.
 * - NewsAPI /v2/everything takes `language` (14 values) and has no country.
 * - GNews /top-headlines and /search both take `lang` (26 values) and
 *   `country` (37 values).
 * A value a service does not support is never sent to it; see the mapping
 * functions at the end of the file for what happens instead.
 */

export interface RegionOption {
  code: string;
  label: string;
}

/** A region and a language together: one "edition" of the news */
export interface Edition {
  country: string;
  language: string;
}

export const DEFAULT_EDITION: Edition = { country: 'us', language: 'en' };

/** Countries offered in settings: the ones GNews documents */
export const COUNTRIES: RegionOption[] = [
  { code: 'ar', label: 'Argentina' },
  { code: 'au', label: 'Australia' },
  { code: 'bd', label: 'Bangladesh' },
  { code: 'br', label: 'Brazil' },
  { code: 'ca', label: 'Canada' },
  { code: 'cn', label: 'China' },
  { code: 'co', label: 'Colombia' },
  { code: 'eg', label: 'Egypt' },
  { code: 'fr', label: 'France' },
  { code: 'de', label: 'Germany' },
  { code: 'gr', label: 'Greece' },
  { code: 'hk', label: 'Hong Kong' },
  { code: 'in', label: 'India' },
  { code: 'id', label: 'Indonesia' },
  { code: 'ie', label: 'Ireland' },
  { code: 'il', label: 'Israel' },
  { code: 'it', label: 'Italy' },
  { code: 'jp', label: 'Japan' },
  { code: 'my', label: 'Malaysia' },
  { code: 'mx', label: 'Mexico' },
  { code: 'nl', label: 'Netherlands' },
  { code: 'no', label: 'Norway' },
  { code: 'pk', label: 'Pakistan' },
  { code: 'pe', label: 'Peru' },
  { code: 'ph', label: 'Philippines' },
  { code: 'pt', label: 'Portugal' },
  { code: 'ro', label: 'Romania' },
  { code: 'ru', label: 'Russia' },
  { code: 'sg', label: 'Singapore' },
  { code: 'es', label: 'Spain' },
  { code: 'se', label: 'Sweden' },
  { code: 'ch', label: 'Switzerland' },
  { code: 'tw', label: 'Taiwan' },
  { code: 'tr', label: 'Turkey' },
  { code: 'ua', label: 'Ukraine' },
  { code: 'gb', label: 'United Kingdom' },
  { code: 'us', label: 'United States' },
];

/** Languages offered in settings: the ones GNews documents */
export const LANGUAGES: RegionOption[] = [
  { code: 'ar', label: 'Arabic' },
  { code: 'bn', label: 'Bengali' },
  { code: 'zh', label: 'Chinese' },
  { code: 'nl', label: 'Dutch' },
  { code: 'en', label: 'English' },
  { code: 'fr', label: 'French' },
  { code: 'de', label: 'German' },
  { code: 'el', label: 'Greek' },
  { code: 'he', label: 'Hebrew' },
  { code: 'hi', label: 'Hindi' },
  { code: 'id', label: 'Indonesian' },
  { code: 'it', label: 'Italian' },
  { code: 'ja', label: 'Japanese' },
  { code: 'ml', label: 'Malayalam' },
  { code: 'mr', label: 'Marathi' },
  { code: 'no', label: 'Norwegian' },
  { code: 'pt', label: 'Portuguese' },
  { code: 'pa', label: 'Punjabi' },
  { code: 'ro', label: 'Romanian' },
  { code: 'ru', label: 'Russian' },
  { code: 'es', label: 'Spanish' },
  { code: 'sv', label: 'Swedish' },
  { code: 'ta', label: 'Tamil' },
  { code: 'te', label: 'Telugu' },
  { code: 'tr', label: 'Turkish' },
  { code: 'uk', label: 'Ukrainian' },
];

/** The language a country's headlines are most likely wanted in */
const COUNTRY_LANGUAGE: Record<string, string> = {
  ar: 'es',
  au: 'en',
  bd: 'bn',
  br: 'pt',
  ca: 'en',
  cn: 'zh',
  co: 'es',
  eg: 'ar',
  fr: 'fr',
  de: 'de',
  gr: 'el',
  hk: 'zh',
  in: 'en',
  id: 'id',
  ie: 'en',
  il: 'he',
  it: 'it',
  jp: 'ja',
  my: 'en',
  mx: 'es',
  nl: 'nl',
  no: 'no',
  pk: 'en',
  pe: 'es',
  ph: 'en',
  pt: 'pt',
  ro: 'ro',
  ru: 'ru',
  sg: 'en',
  es: 'es',
  se: 'sv',
  ch: 'de',
  tw: 'zh',
  tr: 'tr',
  ua: 'uk',
  gb: 'en',
  us: 'en',
};

const COUNTRY_CODES = new Set(COUNTRIES.map(c => c.code));
const LANGUAGE_CODES = new Set(LANGUAGES.map(l => l.code));

/** NewsAPI /v2/top-headlines: the documented `country` options */
const NEWSAPI_HEADLINE_COUNTRIES = new Set(['us']);

/** NewsAPI /v2/everything: the documented `language` options */
const NEWSAPI_SEARCH_LANGUAGES = new Set([
  'ar',
  'de',
  'en',
  'es',
  'fr',
  'he',
  'it',
  'nl',
  'no',
  'pt',
  'ru',
  'sv',
  'ud',
  'zh',
]);

export function isSupportedCountry(code: unknown): code is string {
  return typeof code === 'string' && COUNTRY_CODES.has(code);
}

export function isSupportedLanguage(code: unknown): code is string {
  return typeof code === 'string' && LANGUAGE_CODES.has(code);
}

export function defaultLanguageFor(country: string): string {
  return COUNTRY_LANGUAGE[country] ?? DEFAULT_EDITION.language;
}

/** Any stored or passed value, made into an edition the app supports */
export function normalizeEdition(
  value?: { country?: unknown; language?: unknown } | null,
): Edition {
  const country = isSupportedCountry(value?.country)
    ? value.country
    : DEFAULT_EDITION.country;
  const language = isSupportedLanguage(value?.language)
    ? value.language
    : defaultLanguageFor(country);
  return { country, language };
}

/**
 * The part of a cache key that names the edition. Every key under which
 * articles are kept (feed, search, For you, widget) includes it, so one
 * region's articles are never shown as another's.
 */
export function editionKey(edition?: Partial<Edition> | null): string {
  const { country, language } = normalizeEdition(edition);
  return `${country}-${language}`;
}

export function countryLabel(code: string): string {
  return COUNTRIES.find(c => c.code === code)?.label ?? code.toUpperCase();
}

export function languageLabel(code: string): string {
  return LANGUAGES.find(l => l.code === code)?.label ?? code;
}

// ─── What each service is sent ──────────────────────────────────

/**
 * NewsAPI top headlines. It only serves US headlines (in English), so it is
 * asked only for the US-English edition; for every other edition the
 * function returns null and the feed is GNews alone, instead of US stories
 * appearing in another country's or language's front page.
 */
export function newsApiHeadlineParams(
  edition: Edition,
): { country: string } | null {
  if (
    NEWSAPI_HEADLINE_COUNTRIES.has(edition.country) &&
    edition.language === 'en'
  ) {
    return { country: edition.country };
  }
  return null;
}

/**
 * NewsAPI search (/everything) has a language but no country. A language it
 * does not document returns null: the search is GNews alone, rather than
 * NewsAPI results in every language mixed in.
 */
export function newsApiSearchParams(
  edition: Edition,
): { language: string } | null {
  return NEWSAPI_SEARCH_LANGUAGES.has(edition.language)
    ? { language: edition.language }
    : null;
}

/**
 * GNews takes both. Every country and language the app offers is one GNews
 * documents; anything else (a stored value from a later version) is left
 * out, which GNews reads as "any".
 */
export function gnewsParams(edition: Edition): {
  lang?: string;
  country?: string;
} {
  const params: { lang?: string; country?: string } = {};
  if (LANGUAGE_CODES.has(edition.language)) {
    params.lang = edition.language;
  }
  if (COUNTRY_CODES.has(edition.country)) {
    params.country = edition.country;
  }
  return params;
}

/** BCP 47 tag for speech and other locale-aware platform features */
export function speechLocale(edition: Edition): string {
  return `${edition.language}-${edition.country.toUpperCase()}`;
}
