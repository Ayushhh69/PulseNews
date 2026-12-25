/**
 * The client's cache of news answers.
 *
 * The free plans of both news services allow about a hundred requests a
 * day, so the app asks as rarely as it honestly can:
 *
 * - an answer is reused while it is fresh (ten minutes for a feed, fifteen
 *   for a search), in memory and across restarts (AsyncStorage);
 * - two callers asking for the same thing at the same time share one
 *   request;
 * - when a request fails and an older answer is on the device, that answer
 *   is returned marked `stale`, with the time it was fetched, so the feed
 *   stays readable offline and the screen can say how old it is.
 *
 * A forced request (the reader pressed Refresh) skips the fresh copy and
 * reports its failure instead of falling back.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export const CACHE_TTL = {
  feed: 10 * 60 * 1000,
  search: 15 * 60 * 1000,
} as const;

/** An answer older than this is not shown even when nothing else is there */
export const MAX_STALE_MS = 7 * 24 * 60 * 60 * 1000;

/** Answers kept on the device; the ones written longest ago go first */
export const MAX_STORED = 24;

const PREFIX = '@pulse_cache:';
const INDEX_KEY = '@pulse_cache_index';

interface Entry<T> {
  at: number;
  value: T;
}

export interface CachedResult<T> {
  value: T;
  /** When the value was fetched from the network (epoch ms) */
  at: number;
  /** network: just fetched. cache: still fresh. stale: the request failed */
  from: 'network' | 'cache' | 'stale';
  /** The failure a stale answer stands in for */
  error?: unknown;
}

export interface CacheOptions {
  /** Skip the fresh copy, and fail rather than fall back */
  force?: boolean;
  /** Keep the answer across restarts (first pages only, to bound storage) */
  persist?: boolean;
  now?: () => number;
}

const memory = new Map<string, Entry<unknown>>();
const inflight = new Map<string, Promise<CachedResult<unknown>>>();
let counters = { network: 0, cache: 0, stale: 0, shared: 0 };

async function readStored<T>(key: string): Promise<Entry<T> | null> {
  try {
    const raw = await AsyncStorage.getItem(PREFIX + key);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Entry<T>;
    return parsed && typeof parsed.at === 'number' && 'value' in parsed
      ? parsed
      : null;
  } catch {
    return null;
  }
}

/** Writes run one after another: each reads and rewrites the index */
let writing: Promise<void> = Promise.resolve();

function writeStored<T>(key: string, entry: Entry<T>): Promise<void> {
  writing = writing.then(() => writeStoredNow(key, entry));
  return writing;
}

async function writeStoredNow<T>(key: string, entry: Entry<T>): Promise<void> {
  try {
    const rawIndex = await AsyncStorage.getItem(INDEX_KEY);
    let index: string[] = [];
    try {
      const parsed = rawIndex ? JSON.parse(rawIndex) : [];
      index = Array.isArray(parsed)
        ? parsed.filter((k): k is string => typeof k === 'string')
        : [];
    } catch {
      index = [];
    }
    index = [key, ...index.filter(k => k !== key)];
    const evicted = index.slice(MAX_STORED);
    index = index.slice(0, MAX_STORED);
    await AsyncStorage.setItem(PREFIX + key, JSON.stringify(entry));
    await AsyncStorage.setItem(INDEX_KEY, JSON.stringify(index));
    await Promise.all(evicted.map(k => AsyncStorage.removeItem(PREFIX + k)));
  } catch {
    // Storage is full or unavailable: the memory copy still serves
  }
}

async function lookup<T>(key: string): Promise<Entry<T> | null> {
  const held = memory.get(key) as Entry<T> | undefined;
  if (held) {
    return held;
  }
  const stored = await readStored<T>(key);
  if (stored) {
    memory.set(key, stored);
  }
  return stored;
}

export async function cachedRequest<T>(
  key: string,
  ttlMs: number,
  fetcher: () => Promise<T>,
  options: CacheOptions = {},
): Promise<CachedResult<T>> {
  const now = options.now ?? Date.now;

  if (!options.force) {
    const existing = await lookup<T>(key);
    if (existing && now() - existing.at < ttlMs && now() >= existing.at) {
      counters.cache += 1;
      return { value: existing.value, at: existing.at, from: 'cache' };
    }
  }

  // One network request per key at a time. What each caller does with its
  // failure is the caller's own: a forced caller is told, another falls
  // back to the older copy.
  let running = inflight.get(key) as Promise<CachedResult<T>> | undefined;
  if (running) {
    counters.shared += 1;
  } else {
    running = (async (): Promise<CachedResult<T>> => {
      const value = await fetcher();
      const entry: Entry<T> = { at: now(), value };
      memory.set(key, entry);
      if (options.persist) {
        await writeStored(key, entry);
      }
      counters.network += 1;
      return { value, at: entry.at, from: 'network' };
    })();
    inflight.set(key, running as Promise<CachedResult<unknown>>);
    const done = () => {
      if (inflight.get(key) === running) {
        inflight.delete(key);
      }
    };
    running.then(done, done);
  }

  try {
    return await running;
  } catch (error) {
    if (!options.force) {
      const old = await lookup<T>(key);
      if (old && now() - old.at < MAX_STALE_MS) {
        counters.stale += 1;
        return { value: old.value, at: old.at, from: 'stale', error };
      }
    }
    throw error;
  }
}

/** How the cache has answered since launch (for tests and diagnostics) */
export function cacheCounters(): typeof counters {
  return { ...counters };
}

/** Forget everything held in memory; the stored copies stay */
export function clearMemoryCache(): void {
  memory.clear();
  inflight.clear();
  counters = { network: 0, cache: 0, stale: 0, shared: 0 };
}

/** Remove every stored answer (Settings, "Clear cached news") */
export async function clearStoredCache(): Promise<void> {
  clearMemoryCache();
  try {
    const keys = await AsyncStorage.getAllKeys();
    await Promise.all(
      keys
        .filter(k => k.startsWith(PREFIX) || k === INDEX_KEY)
        .map(k => AsyncStorage.removeItem(k)),
    );
  } catch {
    // Nothing to clear
  }
}
