/**
 * The client cache of news answers: fresh copies are reused, concurrent
 * callers share one request, and a failed request falls back to an older
 * copy unless the reader asked for a refresh.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  CACHE_TTL,
  MAX_STALE_MS,
  MAX_STORED,
  cacheCounters,
  cachedRequest,
  clearMemoryCache,
  clearStoredCache,
} from '../src/api/requestCache';

const TTL = 60_000;
const START = 1_700_000_000_000;

let clock = START;
const now = () => clock;

/** A fetcher answering with each value in turn (an Error is thrown) */
function fetcherOf<T>(...answers: (T | Error)[]) {
  let call = 0;
  return jest.fn(async (): Promise<T> => {
    const answer = answers[Math.min(call, answers.length - 1)];
    call += 1;
    if (answer instanceof Error) {
      throw answer;
    }
    return answer;
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** The AsyncStorage keys under which the cache keeps the answer for `key` */
async function storedKeysFor(key: string): Promise<string[]> {
  const keys = await AsyncStorage.getAllKeys();
  return keys.filter(k => k.endsWith(`:${key}`));
}

beforeEach(async () => {
  clock = START;
  await clearStoredCache();
  await AsyncStorage.clear();
  jest.clearAllMocks();
});

describe('lifetimes', () => {
  it('keeps a feed for ten minutes and a search for fifteen', () => {
    expect(CACHE_TTL.feed).toBe(10 * 60 * 1000);
    expect(CACHE_TTL.search).toBe(15 * 60 * 1000);
  });

  it('never shows an answer older than a week', () => {
    expect(MAX_STALE_MS).toBe(7 * 24 * 60 * 60 * 1000);
  });
});

describe('cachedRequest: fresh copies', () => {
  it('fetches the first time and says the answer came from the network', async () => {
    const fetcher = fetcherOf('first');
    const result = await cachedRequest('k', TTL, fetcher, { now });
    expect(result).toEqual({ value: 'first', at: START, from: 'network' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('answers a second call inside the lifetime without fetching', async () => {
    const fetcher = fetcherOf('first', 'second');
    await cachedRequest('k', TTL, fetcher, { now });
    clock += TTL - 1;
    const again = await cachedRequest('k', TTL, fetcher, { now });
    expect(again).toEqual({ value: 'first', at: START, from: 'cache' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('fetches again exactly when the lifetime has passed', async () => {
    const fetcher = fetcherOf('first', 'second');
    await cachedRequest('k', TTL, fetcher, { now });
    clock += TTL;
    const again = await cachedRequest('k', TTL, fetcher, { now });
    expect(again).toEqual({ value: 'second', at: START + TTL, from: 'network' });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('measures the lifetime from the fetch, not from the last read', async () => {
    const fetcher = fetcherOf('first', 'second');
    await cachedRequest('k', TTL, fetcher, { now });
    clock += TTL / 2;
    await cachedRequest('k', TTL, fetcher, { now });
    clock += TTL / 2;
    const third = await cachedRequest('k', TTL, fetcher, { now });
    expect(third.from).toBe('network');
    expect(third.value).toBe('second');
  });

  it('keeps each key apart', async () => {
    const a = fetcherOf('a');
    const b = fetcherOf('b');
    await cachedRequest('key-a', TTL, a, { now });
    const other = await cachedRequest('key-b', TTL, b, { now });
    expect(other).toMatchObject({ value: 'b', from: 'network' });
    expect((await cachedRequest('key-a', TTL, a, { now })).value).toBe('a');
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it('caches an empty answer like any other', async () => {
    for (const [key, value] of [
      ['zero', 0],
      ['null', null],
      ['empty', ''],
      ['none', []],
    ] as const) {
      const fetcher = fetcherOf<unknown>(value);
      await cachedRequest(key, TTL, fetcher, { now });
      const again = await cachedRequest(key, TTL, fetcher, { now });
      expect(again.from).toBe('cache');
      expect(again.value).toEqual(value);
      expect(fetcher).toHaveBeenCalledTimes(1);
    }
  });

  it('does not treat a copy dated in the future as fresh', async () => {
    const fetcher = fetcherOf('before', 'after');
    await cachedRequest('k', TTL, fetcher, { now });
    // The device clock was set back an hour
    clock = START - 60 * 60 * 1000;
    const result = await cachedRequest('k', TTL, fetcher, { now });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(result).toEqual({ value: 'after', at: clock, from: 'network' });
  });

  it('uses the real clock when none is given', async () => {
    const before = Date.now();
    const result = await cachedRequest('k', TTL, fetcherOf('x'));
    expect(result.at).toBeGreaterThanOrEqual(before);
    expect(result.at).toBeLessThanOrEqual(Date.now());
  });
});

describe('cachedRequest: concurrent callers', () => {
  it('shares one request between two callers asking at the same time', async () => {
    const gate = deferred<string>();
    const fetcher = jest.fn(() => gate.promise);
    const first = cachedRequest('k', TTL, fetcher, { now });
    const second = cachedRequest('k', TTL, fetcher, { now });
    gate.resolve('shared');
    const [a, b] = await Promise.all([first, second]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(a).toEqual({ value: 'shared', at: START, from: 'network' });
    expect(b).toEqual(a);
  });

  it('rejects every caller when the shared request fails and nothing older is held', async () => {
    const gate = deferred<string>();
    const fetcher = jest.fn(() => gate.promise);
    const first = cachedRequest('k', TTL, fetcher, { now });
    const second = cachedRequest('k', TTL, fetcher, { now });
    const failure = new Error('down');
    gate.reject(failure);
    await expect(first).rejects.toBe(failure);
    await expect(second).rejects.toBe(failure);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('does not share between different keys', async () => {
    const a = fetcherOf('a');
    const b = fetcherOf('b');
    const [ra, rb] = await Promise.all([
      cachedRequest('key-a', TTL, a, { now }),
      cachedRequest('key-b', TTL, b, { now }),
    ]);
    expect(ra.value).toBe('a');
    expect(rb.value).toBe('b');
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it('asks again once the shared request is over', async () => {
    const fetcher = fetcherOf<string>(new Error('down'), 'back');
    await expect(cachedRequest('k', TTL, fetcher, { now })).rejects.toThrow(
      'down',
    );
    const result = await cachedRequest('k', TTL, fetcher, { now });
    expect(result).toMatchObject({ value: 'back', from: 'network' });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

describe('cachedRequest: a forced request', () => {
  it('skips a copy that is still fresh', async () => {
    const fetcher = fetcherOf('first', 'second');
    await cachedRequest('k', TTL, fetcher, { now });
    clock += 1000;
    const forced = await cachedRequest('k', TTL, fetcher, { now, force: true });
    expect(forced).toEqual({ value: 'second', at: START + 1000, from: 'network' });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('replaces the copy later callers are given', async () => {
    const fetcher = fetcherOf('first', 'second');
    await cachedRequest('k', TTL, fetcher, { now });
    clock += 1000;
    await cachedRequest('k', TTL, fetcher, { now, force: true });
    const later = await cachedRequest('k', TTL, fetcher, { now });
    expect(later).toEqual({ value: 'second', at: START + 1000, from: 'cache' });
  });

  it('reports its failure instead of falling back to the older copy', async () => {
    const failure = new Error('refresh failed');
    const fetcher = fetcherOf<string>('first', failure);
    await cachedRequest('k', TTL, fetcher, { now, persist: true });
    clock += 1000;
    await expect(
      cachedRequest('k', TTL, fetcher, { now, force: true, persist: true }),
    ).rejects.toBe(failure);
  });

  it('leaves the older copy in place when it fails', async () => {
    const fetcher = fetcherOf<string>('first', new Error('refresh failed'));
    await cachedRequest('k', TTL, fetcher, { now });
    await expect(
      cachedRequest('k', TTL, fetcher, { now, force: true }),
    ).rejects.toThrow('refresh failed');
    const later = await cachedRequest('k', TTL, fetcher, { now });
    expect(later).toEqual({ value: 'first', at: START, from: 'cache' });
  });
});

describe('cachedRequest: falling back to an older copy', () => {
  it('returns the older copy marked stale, with its own time and the failure', async () => {
    const failure = new Error('offline');
    const fetcher = fetcherOf<string>('first', failure);
    await cachedRequest('k', TTL, fetcher, { now });
    clock += TTL + 5000;
    const result = await cachedRequest('k', TTL, fetcher, { now });
    expect(result.from).toBe('stale');
    expect(result.value).toBe('first');
    expect(result.at).toBe(START);
    expect(result.error).toBe(failure);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('keeps trying the network on later calls while the copy is stale', async () => {
    const fetcher = fetcherOf<string>('first', new Error('offline'), 'second');
    await cachedRequest('k', TTL, fetcher, { now });
    clock += TTL;
    expect((await cachedRequest('k', TTL, fetcher, { now })).from).toBe('stale');
    const recovered = await cachedRequest('k', TTL, fetcher, { now });
    expect(recovered).toEqual({ value: 'second', at: clock, from: 'network' });
    expect(recovered.error).toBeUndefined();
  });

  it('gives the stale copy to every caller sharing the failed request', async () => {
    await cachedRequest('k', TTL, fetcherOf('first'), { now });
    clock += TTL;
    const gate = deferred<string>();
    const fetcher = jest.fn(() => gate.promise);
    const first = cachedRequest('k', TTL, fetcher, { now });
    const second = cachedRequest('k', TTL, fetcher, { now });
    gate.reject(new Error('offline'));
    const [a, b] = await Promise.all([first, second]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(a).toMatchObject({ value: 'first', at: START, from: 'stale' });
    expect(b).toMatchObject({ value: 'first', at: START, from: 'stale' });
  });

  it('still falls back just inside the longest age allowed', async () => {
    const fetcher = fetcherOf<string>('first', new Error('offline'));
    await cachedRequest('k', TTL, fetcher, { now });
    clock = START + MAX_STALE_MS - 1;
    const result = await cachedRequest('k', TTL, fetcher, { now });
    expect(result).toMatchObject({ value: 'first', from: 'stale' });
  });

  it('fails rather than show a copy as old as the longest age allowed', async () => {
    const failure = new Error('offline');
    const fetcher = fetcherOf<string>('first', failure);
    await cachedRequest('k', TTL, fetcher, { now, persist: true });
    clock = START + MAX_STALE_MS;
    await expect(
      cachedRequest('k', TTL, fetcher, { now, persist: true }),
    ).rejects.toBe(failure);
  });

  it('fails when nothing older is held', async () => {
    const failure = new Error('offline');
    await expect(
      cachedRequest('never-loaded', TTL, fetcherOf<string>(failure), { now }),
    ).rejects.toBe(failure);
  });
});

describe('cachedRequest: copies kept on the device', () => {
  it('answers from the stored copy after memory is cleared', async () => {
    const fetcher = fetcherOf({ articles: ['a', 'b'] }, { articles: ['c'] });
    await cachedRequest('k', TTL, fetcher, { now, persist: true });
    clearMemoryCache();
    clock += 1000;
    const result = await cachedRequest('k', TTL, fetcher, { now, persist: true });
    expect(result).toEqual({
      value: { articles: ['a', 'b'] },
      at: START,
      from: 'cache',
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('does not keep an answer that was not asked to be kept', async () => {
    const fetcher = fetcherOf('first', 'second');
    await cachedRequest('k', TTL, fetcher, { now });
    expect(await storedKeysFor('k')).toEqual([]);
    clearMemoryCache();
    const result = await cachedRequest('k', TTL, fetcher, { now });
    expect(result).toMatchObject({ value: 'second', from: 'network' });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('applies the lifetime to a stored copy too', async () => {
    const fetcher = fetcherOf('first', 'second');
    await cachedRequest('k', TTL, fetcher, { now, persist: true });
    clearMemoryCache();
    clock += TTL;
    const result = await cachedRequest('k', TTL, fetcher, { now, persist: true });
    expect(result).toMatchObject({ value: 'second', from: 'network' });
  });

  it('falls back to a stored copy when the request fails after a restart', async () => {
    const failure = new Error('offline');
    const fetcher = fetcherOf<string>('first', failure);
    await cachedRequest('k', TTL, fetcher, { now, persist: true });
    clearMemoryCache();
    clock += TTL * 3;
    const result = await cachedRequest('k', TTL, fetcher, { now, persist: true });
    expect(result).toEqual({
      value: 'first',
      at: START,
      from: 'stale',
      error: failure,
    });
  });

  it('stores the newer answer over the older one', async () => {
    const fetcher = fetcherOf('first', 'second', 'third');
    await cachedRequest('k', TTL, fetcher, { now, persist: true });
    clock += TTL;
    await cachedRequest('k', TTL, fetcher, { now, persist: true });
    clearMemoryCache();
    const result = await cachedRequest('k', TTL, fetcher, { now, persist: true });
    expect(result).toEqual({ value: 'second', at: START + TTL, from: 'cache' });
    expect(await storedKeysFor('k')).toHaveLength(1);
  });

  it('ignores a stored copy that is not readable JSON', async () => {
    const fetcher = fetcherOf('first', 'second');
    await cachedRequest('k', TTL, fetcher, { now, persist: true });
    const [storageKey] = await storedKeysFor('k');
    expect(storageKey).toBeDefined();
    await AsyncStorage.setItem(storageKey, '{"at": 17000000, "value": [');
    clearMemoryCache();
    const result = await cachedRequest('k', TTL, fetcher, { now, persist: true });
    expect(result).toMatchObject({ value: 'second', from: 'network' });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('ignores a stored copy of the wrong shape', async () => {
    for (const damaged of [
      'null',
      '42',
      '"text"',
      '[]',
      '{}',
      '{"value":"no time"}',
      '{"at":"yesterday","value":"x"}',
      `{"at":${START}}`,
    ]) {
      await clearStoredCache();
      const fetcher = fetcherOf('first', 'second');
      await cachedRequest('k', TTL, fetcher, { now, persist: true });
      const [storageKey] = await storedKeysFor('k');
      await AsyncStorage.setItem(storageKey, damaged);
      clearMemoryCache();
      const result = await cachedRequest('k', TTL, fetcher, {
        now,
        persist: true,
      });
      expect(result).toMatchObject({ value: 'second', from: 'network' });
    }
  });

  it('fails, rather than fall back, when the only stored copy is unreadable', async () => {
    const failure = new Error('offline');
    const fetcher = fetcherOf<string>('first', failure);
    await cachedRequest('k', TTL, fetcher, { now, persist: true });
    const [storageKey] = await storedKeysFor('k');
    await AsyncStorage.setItem(storageKey, 'not json at all');
    clearMemoryCache();
    await expect(
      cachedRequest('k', TTL, fetcher, { now, persist: true }),
    ).rejects.toBe(failure);
  });

  it('still answers from memory when the device storage refuses the write', async () => {
    jest
      .mocked(AsyncStorage.setItem)
      .mockRejectedValueOnce(new Error('QuotaExceededError'));
    const fetcher = fetcherOf('first', 'second');
    const result = await cachedRequest('k', TTL, fetcher, { now, persist: true });
    expect(result).toMatchObject({ value: 'first', from: 'network' });
    const again = await cachedRequest('k', TTL, fetcher, { now, persist: true });
    expect(again).toMatchObject({ value: 'first', from: 'cache' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('still fetches when the device storage cannot be read', async () => {
    jest
      .mocked(AsyncStorage.getItem)
      .mockRejectedValueOnce(new Error('storage unavailable'));
    const result = await cachedRequest('k', TTL, fetcherOf('first'), { now });
    expect(result).toMatchObject({ value: 'first', from: 'network' });
  });
});

describe('cachedRequest: the limit on stored answers', () => {
  const failing = () => fetcherOf<string>(new Error('offline'));

  /** Whether an answer for the key is still on the device */
  async function isStored(key: string): Promise<boolean> {
    try {
      const result = await cachedRequest(key, TTL, failing(), {
        now,
        persist: true,
      });
      return result.from === 'stale';
    } catch {
      return false;
    }
  }

  it('keeps at most MAX_STORED answers and drops the one written longest ago', async () => {
    for (let i = 0; i <= MAX_STORED; i++) {
      clock += 1;
      await cachedRequest(`key-${i}`, TTL, fetcherOf(`value ${i}`), {
        now,
        persist: true,
      });
    }
    clearMemoryCache();
    clock += TTL;

    expect(await isStored('key-0')).toBe(false);
    let kept = 0;
    for (let i = 1; i <= MAX_STORED; i++) {
      if (await isStored(`key-${i}`)) {
        kept += 1;
      }
    }
    expect(kept).toBe(MAX_STORED);
    expect(await storedKeysFor('key-0')).toEqual([]);
  });

  it('counts an answer written again as the most recent', async () => {
    for (let i = 0; i < MAX_STORED; i++) {
      clock += 1;
      await cachedRequest(`key-${i}`, TTL, fetcherOf(`value ${i}`), {
        now,
        persist: true,
      });
    }
    // key-0 is refreshed, so key-1 is now the one written longest ago
    clock += 1;
    await cachedRequest('key-0', TTL, fetcherOf('value 0 again'), {
      now,
      persist: true,
      force: true,
    });
    clock += 1;
    await cachedRequest('one-more', TTL, fetcherOf('extra'), {
      now,
      persist: true,
    });
    clearMemoryCache();
    clock += TTL;

    expect(await isStored('key-1')).toBe(false);
    expect(await isStored('key-0')).toBe(true);
    expect(await isStored('key-2')).toBe(true);
    expect(await isStored('one-more')).toBe(true);
  });

  it('does not count an answer twice when it is written twice', async () => {
    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < MAX_STORED; i++) {
        clock += 1;
        await cachedRequest(`key-${i}`, TTL, fetcherOf(`value ${i}`), {
          now,
          persist: true,
          force: true,
        });
      }
    }
    clearMemoryCache();
    clock += TTL;
    for (let i = 0; i < MAX_STORED; i++) {
      expect(await isStored(`key-${i}`)).toBe(true);
    }
  });
});

describe('clearMemoryCache', () => {
  it('forgets what is held in memory and keeps the stored copies', async () => {
    const kept = fetcherOf('kept', 'kept again');
    const session = fetcherOf('session', 'session again');
    await cachedRequest('kept', TTL, kept, { now, persist: true });
    await cachedRequest('session', TTL, session, { now });
    clearMemoryCache();
    expect((await cachedRequest('kept', TTL, kept, { now })).from).toBe('cache');
    expect((await cachedRequest('session', TTL, session, { now })).from).toBe(
      'network',
    );
  });
});

describe('clearStoredCache', () => {
  it('removes every stored answer', async () => {
    const failure = new Error('offline');
    await cachedRequest('a', TTL, fetcherOf('a'), { now, persist: true });
    await cachedRequest('b', TTL, fetcherOf('b'), { now, persist: true });
    await clearStoredCache();
    await expect(
      cachedRequest('a', TTL, fetcherOf<string>(failure), { now }),
    ).rejects.toBe(failure);
    await expect(
      cachedRequest('b', TTL, fetcherOf<string>(failure), { now }),
    ).rejects.toBe(failure);
    expect(await AsyncStorage.getAllKeys()).toEqual([]);
  });

  it('leaves everything else on the device alone', async () => {
    await AsyncStorage.setItem('persist:pulse_root', '{"bookmarks":"{}"}');
    await AsyncStorage.setItem('@pulse_offline:abc', 'article text');
    await AsyncStorage.setItem('unrelated', '1');
    await cachedRequest('a', TTL, fetcherOf('a'), { now, persist: true });
    expect((await AsyncStorage.getAllKeys()).length).toBeGreaterThan(3);

    await clearStoredCache();

    expect((await AsyncStorage.getAllKeys()).sort()).toEqual([
      '@pulse_offline:abc',
      'persist:pulse_root',
      'unrelated',
    ]);
    expect(await AsyncStorage.getItem('persist:pulse_root')).toBe(
      '{"bookmarks":"{}"}',
    );
  });

  it('also forgets the copies held in memory', async () => {
    const fetcher = fetcherOf('first', 'second');
    await cachedRequest('k', TTL, fetcher, { now });
    await clearStoredCache();
    expect((await cachedRequest('k', TTL, fetcher, { now })).from).toBe(
      'network',
    );
  });

  it('does not fail when storage cannot be listed', async () => {
    jest
      .mocked(AsyncStorage.getAllKeys)
      .mockRejectedValueOnce(new Error('storage unavailable'));
    await expect(clearStoredCache()).resolves.toBeUndefined();
  });
});

describe('cacheCounters', () => {
  it('counts how each call was answered', async () => {
    expect(cacheCounters()).toEqual({ network: 0, cache: 0, stale: 0, shared: 0 });

    const fetcher = fetcherOf<string>('first', new Error('offline'));
    await cachedRequest('k', TTL, fetcher, { now });
    await cachedRequest('k', TTL, fetcher, { now });
    await cachedRequest('k', TTL, fetcher, { now });
    clock += TTL;
    await cachedRequest('k', TTL, fetcher, { now });

    const gate = deferred<string>();
    const slow = jest.fn(() => gate.promise);
    const first = cachedRequest('other', TTL, slow, { now });
    const second = cachedRequest('other', TTL, slow, { now });
    gate.resolve('x');
    await Promise.all([first, second]);

    expect(cacheCounters()).toEqual({ network: 2, cache: 2, stale: 1, shared: 1 });
  });

  it('starts again from zero when memory is cleared', async () => {
    await cachedRequest('k', TTL, fetcherOf('x'), { now });
    clearMemoryCache();
    expect(cacheCounters()).toEqual({ network: 0, cache: 0, stale: 0, shared: 0 });
  });

  it('hands out a copy, so a caller cannot change the counts', async () => {
    const counts = cacheCounters();
    counts.network = 99;
    expect(cacheCounters().network).toBe(0);
  });
});
