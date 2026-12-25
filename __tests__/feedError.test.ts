import {
  NewsFetchError,
  classifyFailures,
  describeFailure,
  toFeedFailure,
} from '../src/utils/feedError';
import { isRetryable } from '../src/api/apiClient';

describe('classifyFailures', () => {
  it('is offline when no service could be reached', () => {
    expect(
      classifyFailures([{ code: 'NETWORK_ERROR' }, { code: 'NETWORK_ERROR' }]),
    ).toBe('offline');
  });

  it('is rate limited when any service answers 429', () => {
    expect(classifyFailures([{ code: '429' }, { code: 'NETWORK_ERROR' }])).toBe(
      'rateLimited',
    );
  });

  it('is unavailable for refusals, bad answers and unknown errors', () => {
    expect(classifyFailures([{ code: '401' }, { code: '403' }])).toBe(
      'unavailable',
    );
    expect(classifyFailures([{ code: 'BAD_RESPONSE' }])).toBe('unavailable');
    expect(classifyFailures([new Error('boom'), undefined])).toBe(
      'unavailable',
    );
    expect(classifyFailures([])).toBe('unavailable');
  });

  it('is not offline when only one of two services was unreachable', () => {
    expect(classifyFailures([{ code: 'NETWORK_ERROR' }, { code: '500' }])).toBe(
      'unavailable',
    );
  });
});

describe('toFeedFailure', () => {
  it('keeps the kind of a NewsFetchError', () => {
    expect(
      toFeedFailure(new NewsFetchError('offline', 'no network'), 'fallback'),
    ).toEqual({ kind: 'offline', message: 'no network' });
  });

  it('treats anything else as unavailable', () => {
    expect(toFeedFailure(new Error('odd'), 'fallback')).toEqual({
      kind: 'unavailable',
      message: 'odd',
    });
    expect(toFeedFailure('a string', 'fallback')).toEqual({
      kind: 'unavailable',
      message: 'fallback',
    });
  });
});

describe('describeFailure', () => {
  it('has a title and advice for every kind', () => {
    for (const kind of ['offline', 'rateLimited', 'unavailable'] as const) {
      const { title, advice } = describeFailure(kind);
      expect(title.length).toBeGreaterThan(0);
      expect(advice.length).toBeGreaterThan(0);
    }
  });
});

describe('isRetryable', () => {
  it('does not retry refused requests or malformed answers', () => {
    expect(isRetryable({ code: '429' })).toBe(false);
    expect(isRetryable({ code: '401' })).toBe(false);
    expect(isRetryable({ code: 'BAD_RESPONSE' })).toBe(false);
  });

  it('retries network failures, server errors and unknown errors', () => {
    expect(isRetryable({ code: 'NETWORK_ERROR' })).toBe(true);
    expect(isRetryable({ code: '503' })).toBe(true);
    expect(isRetryable(new Error('boom'))).toBe(true);
  });
});
