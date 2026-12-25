import axios from 'axios';
import { buildSummaryInput, fetchSummary } from '../src/api/summaryService';
import summariesReducer, {
  MAX_CACHED_SUMMARIES,
  selectSummary,
  summaryCached,
} from '../src/store/slices/summariesSlice';
import settingsReducer, {
  selectAiSummaries,
  setAiSummaries,
} from '../src/store/slices/settingsSlice';

jest.mock('axios');
jest.mock('../src/api/apiClient', () => ({
  proxyOrigin: () => 'https://proxy.test',
}));
const get = axios.get as jest.Mock;

const LONG =
  'The central bank held its key interest rate on Thursday, saying inflation had cooled faster than expected this spring.';

const article = (over = {}) => ({
  url: 'https://news.example/story',
  title: 'Central bank holds rates',
  source: 'Example Times',
  description: LONG,
  content: `${LONG} Markets rose on the news… [+2314 chars]`,
  ...over,
});

const input = buildSummaryInput(article())!;

describe('buildSummaryInput', () => {
  it('sends the content without the service’s truncation marker', () => {
    expect(input.text).toBe(`${LONG} Markets rose on the news`);
    expect(input.title).toBe('Central bank holds rates');
    expect(input.url).toBe('https://news.example/story');
  });

  it('joins a description and a content that say different things', () => {
    const built = buildSummaryInput(
      article({ description: 'A short standfirst about the decision.' }),
    )!;
    expect(built.text.startsWith('A short standfirst about the decision.')).toBe(
      true,
    );
    expect(built.text).toContain('Markets rose');
  });

  it('prefers the full text saved for offline reading', () => {
    const full = `Full text. ${'More of the article. '.repeat(10)}`;
    expect(buildSummaryInput(article(), full)!.text).toBe(full.trim());
  });

  it('caps the text and keeps the encoded request small', () => {
    const ascii = buildSummaryInput(article(), 'word '.repeat(5000))!;
    expect(ascii.text.length).toBeLessThanOrEqual(4000);

    const japanese = buildSummaryInput(article(), '日本銀行は '.repeat(2000))!;
    expect(encodeURIComponent(japanese.text).length).toBeLessThanOrEqual(6000);
    expect(japanese.text.length).toBeGreaterThan(100);
  });

  it('returns null when there is too little to summarise', () => {
    expect(
      buildSummaryInput(article({ description: 'Short.', content: '' })),
    ).toBeNull();
  });

  it('returns null for an article without an https address', () => {
    expect(buildSummaryInput(article({ url: 'http://x.example/a' }))).toBeNull();
  });
});

describe('fetchSummary', () => {
  beforeEach(() => get.mockReset());

  it('asks the summary function and returns its bullets', async () => {
    get.mockResolvedValue({ data: { bullets: ['a', 'b', 'c'] } });
    const result = await fetchSummary(input);

    expect(result).toEqual({ status: 'ok', bullets: ['a', 'b', 'c'] });
    const [url, config] = get.mock.calls[0];
    expect(url).toBe('https://proxy.test/api/summarize');
    expect(config.params).toEqual(input);
    // No key of any kind leaves the app
    expect(Object.keys(config.params).sort()).toEqual([
      'source',
      'text',
      'title',
      'url',
    ]);
    expect(config).not.toHaveProperty('headers');
  });

  it('is "unavailable" when the function is not configured (500)', async () => {
    get.mockRejectedValue({
      response: {
        status: 500,
        data: { error: 'the ANTHROPIC_API_KEY environment variable is missing' },
      },
    });
    await expect(fetchSummary(input)).resolves.toEqual({
      status: 'unavailable',
    });
  });

  it('is "unavailable" for a network failure or a malformed answer', async () => {
    get.mockRejectedValue(new Error('Network Error'));
    await expect(fetchSummary(input)).resolves.toEqual({
      status: 'unavailable',
    });

    get.mockResolvedValue({ data: { bullets: ['only one'] } });
    await expect(fetchSummary(input)).resolves.toEqual({
      status: 'unavailable',
    });

    get.mockResolvedValue({ data: '<html>not json</html>' });
    await expect(fetchSummary(input)).resolves.toEqual({
      status: 'unavailable',
    });
  });

  it('asks once for an article requested twice at the same time', async () => {
    get.mockResolvedValue({ data: { bullets: ['a', 'b', 'c'] } });
    const [one, two] = await Promise.all([
      fetchSummary(input),
      fetchSummary(input),
    ]);
    expect(get).toHaveBeenCalledTimes(1);
    expect(one).toEqual(two);
  });
});

describe('summaries cache', () => {
  const init = () => summariesReducer(undefined, { type: '@@init' });

  it('keeps a summary by article URL', () => {
    const state = summariesReducer(
      init(),
      summaryCached({ url: 'https://a.example/1', bullets: ['a', 'b', 'c'], at: 5 }),
    );
    expect(selectSummary({ summaries: state }, 'https://a.example/1')).toEqual({
      bullets: ['a', 'b', 'c'],
      at: 5,
    });
    expect(selectSummary({ summaries: state }, 'https://a.example/2')).toBeNull();
  });

  it('drops the least recently used beyond the cap', () => {
    let state = init();
    for (let i = 0; i < MAX_CACHED_SUMMARIES; i++) {
      state = summariesReducer(
        state,
        summaryCached({ url: `https://a.example/${i}`, bullets: ['a', 'b', 'c'] }),
      );
    }
    // Use the oldest again, then add one more
    state = summariesReducer(
      state,
      summaryCached({ url: 'https://a.example/0', bullets: ['a', 'b', 'c'] }),
    );
    state = summariesReducer(
      state,
      summaryCached({ url: 'https://a.example/new', bullets: ['a', 'b', 'c'] }),
    );
    expect(Object.keys(state.byUrl)).toHaveLength(MAX_CACHED_SUMMARIES);
    expect(state.byUrl['https://a.example/0']).toBeDefined();
    expect(state.byUrl['https://a.example/1']).toBeUndefined();
    expect(state.byUrl['https://a.example/new']).toBeDefined();
  });

  it('reads a store persisted before the slice existed', () => {
    expect(selectSummary({}, 'https://a.example/1')).toBeNull();
  });
});

describe('AI summaries setting', () => {
  it('is on by default, also for settings stored before it existed', () => {
    const old = {
      darkMode: 'dark' as const,
      lastCategory: 'general',
      lastScrollIndex: 0,
    };
    expect(selectAiSummaries({ settings: old })).toBe(true);
  });

  it('can be turned off', () => {
    const state = settingsReducer(undefined, setAiSummaries(false));
    expect(selectAiSummaries({ settings: state })).toBe(false);
  });
});
