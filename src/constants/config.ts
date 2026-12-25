/**
 * Application configuration constants.
 *
 * The NewsAPI and GNews keys are NOT part of the app. They live in the
 * NEWSAPI_KEY and GNEWS_KEY environment variables of the proxy (api/proxy.js),
 * which adds them to each request. See .env.example and the README.
 */

export const API_CONFIG = {
  NEWS_API: {
    BASE_URL: 'https://newsapi.org/v2',
  },
  GNEWS: {
    BASE_URL: 'https://gnews.io/api/v4',
  },
  /**
   * Where the proxy is deployed. Android and iOS call it by this absolute
   * address; the web build calls the same-origin /api/proxy instead.
   */
  PROXY_BASE_URL: 'https://pulse-news-lac.vercel.app',
  /** Request timeout in milliseconds */
  TIMEOUT: 10000,
  /** Number of articles per page */
  PAGE_SIZE: 10,
  /** Max retry attempts on failure */
  MAX_RETRIES: 2,
} as const;

export const APP_CONFIG = {
  /** App name */
  APP_NAME: 'PulseNews',
  /** Max number of recently viewed articles to cache */
  MAX_RECENT_VIEWED: 20,
  /** Max number of recent searches to store */
  MAX_RECENT_SEARCHES: 10,
  /** Debounce delay for search input (ms) */
  SEARCH_DEBOUNCE_MS: 300,
  /** Notification check interval (ms) - 5 minutes */
  NOTIFICATION_INTERVAL: 5 * 60 * 1000,
  /**
   * How often the web app looks for new articles on followed topics to
   * notify about (ms) - 30 minutes. Each look is one search on each news
   * service, so this is kept well inside the free plans' daily limits.
   */
  TOPIC_CHECK_INTERVAL: 30 * 60 * 1000,
} as const;
