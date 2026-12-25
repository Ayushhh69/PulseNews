/**
 * Says why a feed request failed, in terms a reader can act on.
 *
 * The API clients reject with a normalized ApiError ({ message, code }),
 * where code is the HTTP status as a string, NETWORK_ERROR when no response
 * arrived, or BAD_RESPONSE when the answer was not the JSON the app expects.
 */

export type FeedErrorKind = 'offline' | 'rateLimited' | 'unavailable';

export interface FeedFailure {
  kind: FeedErrorKind;
  /** The services' own words, kept for the detail line */
  message: string;
}

/** Error thrown by the aggregator when no news service answered */
export class NewsFetchError extends Error {
  kind: FeedErrorKind;

  constructor(kind: FeedErrorKind, message: string) {
    super(message);
    this.name = 'NewsFetchError';
    this.kind = kind;
  }
}

function codeOf(reason: unknown): string {
  if (reason && typeof reason === 'object' && 'code' in reason) {
    return String((reason as { code: unknown }).code);
  }
  return 'UNKNOWN';
}

/**
 * Classify the failures of the services that were asked.
 * - every service unreachable        -> offline
 * - any service answered 429          -> rateLimited
 * - anything else (401, 403, 5xx ...) -> unavailable
 */
export function classifyFailures(reasons: unknown[]): FeedErrorKind {
  const codes = reasons.map(codeOf);

  if (codes.length > 0 && codes.every(code => code === 'NETWORK_ERROR')) {
    return 'offline';
  }
  if (codes.some(code => code === '429')) {
    return 'rateLimited';
  }
  return 'unavailable';
}

/** Read the kind off any thrown value; unknown errors are "unavailable" */
export function toFeedFailure(error: unknown, fallback: string): FeedFailure {
  if (error instanceof NewsFetchError) {
    return { kind: error.kind, message: error.message };
  }
  return {
    kind: 'unavailable',
    message: error instanceof Error ? error.message : fallback,
  };
}

/** The headline and the next step for each kind of failure */
export function describeFailure(kind: FeedErrorKind): {
  title: string;
  advice: string;
} {
  switch (kind) {
    case 'offline':
      return {
        title: 'You appear to be offline',
        advice:
          'The news services could not be reached. Saved articles and your reading history are still available.',
      };
    case 'rateLimited':
      return {
        title: 'The news services are rate limited',
        advice:
          'Too many requests were sent to NewsAPI and GNews. They accept more after a pause, so try again later.',
      };
    default:
      return {
        title: 'The news services did not answer',
        advice:
          'Neither NewsAPI nor GNews returned articles. Check the API keys and try again.',
      };
  }
}
