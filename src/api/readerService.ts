/**
 * Client for the reader function (api/reader.js), which returns the
 * readable text of an article's page. Only the article's address is sent.
 * Any failure comes back as "unavailable": the app then keeps the
 * description and says the full text could not be saved.
 */
import axios from 'axios';
import { proxyOrigin } from './apiClient';

export type ReaderResult =
  | { status: 'ok'; text: string; truncated: boolean }
  | { status: 'unavailable' };

/** The function's own cap; anything longer is not what it sent */
const MAX_TEXT_CHARS = 60000;
const MIN_TEXT_CHARS = 400;

const inFlight = new Map<string, Promise<ReaderResult>>();

export function fetchReaderText(url: string): Promise<ReaderResult> {
  if (!/^https:\/\//i.test(url)) {
    return Promise.resolve({ status: 'unavailable' });
  }
  const pending = inFlight.get(url);
  if (pending) {
    return pending;
  }
  const request = axios
    .get(`${proxyOrigin()}/api/reader`, { params: { url }, timeout: 20000 })
    .then((response): ReaderResult => {
      const data = response.data as {
        text?: unknown;
        truncated?: unknown;
      } | null;
      const text = typeof data?.text === 'string' ? data.text.trim() : '';
      if (text.length < MIN_TEXT_CHARS) {
        return { status: 'unavailable' };
      }
      return {
        status: 'ok',
        text: text.slice(0, MAX_TEXT_CHARS),
        truncated: data?.truncated === true || text.length > MAX_TEXT_CHARS,
      };
    })
    .catch((): ReaderResult => ({ status: 'unavailable' }))
    .finally(() => {
      inFlight.delete(url);
    });
  inFlight.set(url, request);
  return request;
}
