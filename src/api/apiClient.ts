/**
 * Axios client instance with timeout, retry logic, and error normalization.
 */
import axios, {
  AxiosError,
  AxiosInstance,
  InternalAxiosRequestConfig,
} from 'axios';
import { API_CONFIG } from '../constants/config';
import type { ApiError } from '../types/api';
import { Platform } from 'react-native';

/**
 * Where the proxy lives: same origin on the web, the deployed site on
 * Android and iOS.
 */
export function proxyOrigin(): string {
  return Platform.OS === 'web' ? '' : API_CONFIG.PROXY_BASE_URL;
}

/**
 * Build the proxy URL for an upstream request. The upstream URL, with its
 * query parameters, travels in `targetUrl`; the proxy adds the API key.
 */
export function buildProxyUrl(
  upstreamUrl: string,
  params?: Record<string, unknown> | null,
  origin: string = proxyOrigin(),
): string {
  const query = Object.entries(params ?? {})
    .filter(([, value]) => value !== undefined && value !== null)
    .map(
      ([key, value]) =>
        `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`,
    )
    .join('&');
  const separator = upstreamUrl.includes('?') ? '&' : '?';
  const target = query ? `${upstreamUrl}${separator}${query}` : upstreamUrl;
  return `${origin}/api/proxy?targetUrl=${encodeURIComponent(target)}`;
}

/**
 * Create a pre-configured Axios instance.
 */
function createApiClient(baseURL: string): AxiosInstance {
  const client = axios.create({
    baseURL,
    timeout: API_CONFIG.TIMEOUT,
    headers: {
      'Content-Type': 'application/json',
    },
  });

  // Request interceptor for logging in dev and the proxy rewrite
  client.interceptors.request.use(
    (config: InternalAxiosRequestConfig) => {
      // Every request goes through the proxy, which holds the API keys
      const url = config.url || '';
      const base = config.baseURL || '';
      const fullPath = url.startsWith('http') ? url : `${base}${url}`;

      config.baseURL = '';
      config.url = buildProxyUrl(fullPath, config.params);
      // The params are part of targetUrl now; clear them so Axios does not
      // append them to the proxy URL as well
      config.params = {};

      if (__DEV__) {
        console.log(
          `[API] ${config.method?.toUpperCase()} ${config.baseURL || ''}${
            config.url
          }`,
        );
      }
      return config;
    },
    (error: AxiosError) => Promise.reject(error),
  );

  // Response interceptor for error normalization
  client.interceptors.response.use(
    response => {
      // Both services answer in JSON. Anything else (an HTML page from a
      // missing proxy, an empty body) is a failure, not an empty feed.
      if (response.data === null || typeof response.data !== 'object') {
        const badResponse: ApiError = {
          message: 'The news service returned an unexpected response.',
          code: 'BAD_RESPONSE',
          source: 'network',
        };
        return Promise.reject(badResponse);
      }
      return response;
    },
    (error: AxiosError) => {
      const apiError = normalizeError(error);
      return Promise.reject(apiError);
    },
  );

  return client;
}

/**
 * Normalize Axios errors into a consistent ApiError shape.
 */
function normalizeError(error: AxiosError): ApiError {
  if (error.response) {
    // Server responded with error status
    const data = error.response.data as Record<string, string> | undefined;
    return {
      message:
        data?.message ||
        data?.error ||
        `Server error: ${error.response.status}`,
      code: error.response.status.toString(),
      source: 'network',
    };
  } else if (error.request) {
    // Request made but no response (network error)
    return {
      message: 'Network error. Please check your connection.',
      code: 'NETWORK_ERROR',
      source: 'network',
    };
  } else {
    return {
      message: error.message || 'An unexpected error occurred.',
      code: 'UNKNOWN',
      source: 'network',
    };
  }
}

/**
 * Whether trying again could help. A refused request (a bad key, a quota,
 * a rate limit) or a malformed answer will fail the same way, and retrying
 * a rate-limited service only spends more of its allowance.
 */
export function isRetryable(error: unknown): boolean {
  if (!error || typeof error !== 'object' || !('code' in error)) {
    return true;
  }
  const code = String((error as { code: unknown }).code);
  if (code === 'BAD_RESPONSE') {
    return false;
  }
  const status = Number(code);
  return !(status >= 400 && status < 500);
}

/**
 * Execute a function with retry logic.
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  maxRetries: number = API_CONFIG.MAX_RETRIES,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (!isRetryable(error)) {
        break;
      }
      if (attempt < maxRetries) {
        // Exponential backoff: 1s, 2s, 4s...
        await new Promise<void>(resolve =>
          setTimeout(() => resolve(), Math.pow(2, attempt) * 1000),
        );
      }
    }
  }
  throw lastError;
}

/** Pre-configured client for NewsAPI */
export const newsApiClient = createApiClient(API_CONFIG.NEWS_API.BASE_URL);

/** Pre-configured client for GNews */
export const gnewsClient = createApiClient(API_CONFIG.GNEWS.BASE_URL);
