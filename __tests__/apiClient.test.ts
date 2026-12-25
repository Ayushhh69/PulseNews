import { buildProxyUrl } from '../src/api/apiClient';
import { API_CONFIG } from '../src/constants/config';

const targetOf = (proxyUrl: string) =>
  decodeURIComponent(proxyUrl.split('targetUrl=')[1]);

describe('buildProxyUrl', () => {
  it('uses the deployed proxy on native', () => {
    // Jest runs with the React Native preset, so Platform.OS is not "web"
    const url = buildProxyUrl('https://newsapi.org/v2/top-headlines');
    expect(url.startsWith(`${API_CONFIG.PROXY_BASE_URL}/api/proxy?`)).toBe(
      true,
    );
  });

  it('is relative when given an empty origin, as on the web', () => {
    expect(buildProxyUrl('https://gnews.io/api/v4/search', null, '')).toBe(
      '/api/proxy?targetUrl=https%3A%2F%2Fgnews.io%2Fapi%2Fv4%2Fsearch',
    );
  });

  it('carries the params inside targetUrl, encoded, skipping empty ones', () => {
    const url = buildProxyUrl(
      'https://gnews.io/api/v4/search',
      { q: 'rock & roll', max: 10, page: undefined, lang: null },
      '',
    );
    expect(url.split('?')).toHaveLength(2);
    expect(targetOf(url)).toBe(
      'https://gnews.io/api/v4/search?q=rock%20%26%20roll&max=10',
    );
  });

  it('never carries an API key', () => {
    const url = buildProxyUrl('https://newsapi.org/v2/everything', { q: 'x' });
    expect(targetOf(url).toLowerCase()).not.toContain('apikey');
  });
});
