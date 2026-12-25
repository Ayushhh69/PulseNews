/**
 * The storage budget for offline copies, as pure functions.
 *
 * An offline copy is the readable text of a saved article plus, when it
 * could be fetched, its lead image as a data URI. Both live in the device's
 * key-value storage (AsyncStorage: SQLite on Android, localStorage on the
 * web), which holds a few megabytes in all, so the total is capped and the
 * copies saved longest ago are dropped first. A dropped copy takes nothing
 * else with it: the article stays saved, with its link and description.
 */

export type OfflineStatus =
  /** The reader is being asked for the text */
  | 'saving'
  /** The full text is stored on the device */
  | 'full'
  /** The publisher's page could not be read; only the description is kept */
  | 'unavailable'
  /** The copy was removed to make room, or by the reader in settings */
  | 'removed';

export interface OfflineEntry {
  /** Article id */
  id: string;
  /** The original article, kept next to every copy */
  url: string;
  status: OfflineStatus;
  /** Characters of text stored (0 unless status is 'full') */
  textChars: number;
  /** Characters of the stored image data URI (0 when no image is stored) */
  imageChars: number;
  /** When the copy was made (epoch ms) */
  savedAt: number;
}

export interface OfflineLimits {
  /** Total characters of text and image data kept on the device */
  maxTotalChars: number;
  /** Most articles that keep a copy */
  maxCopies: number;
  /** Largest lead image stored, in bytes of the original file */
  maxImageBytes: number;
}

/** Android's AsyncStorage database holds 6 MB by default */
export const NATIVE_LIMITS: OfflineLimits = {
  maxTotalChars: 3_500_000,
  maxCopies: 60,
  maxImageBytes: 300 * 1024,
};

/** localStorage holds about 5 MB per site, shared with the saved settings */
export const WEB_LIMITS: OfflineLimits = {
  maxTotalChars: 2_000_000,
  maxCopies: 40,
  maxImageBytes: 150 * 1024,
};

export function entrySize(
  entry: Pick<OfflineEntry, 'textChars' | 'imageChars'>,
): number {
  return (entry.textChars || 0) + (entry.imageChars || 0);
}

/** Entries that hold something on the device */
function stored(entries: OfflineEntry[]): OfflineEntry[] {
  return entries.filter(entry => entrySize(entry) > 0);
}

export function totalSize(entries: OfflineEntry[]): number {
  return entries.reduce((sum, entry) => sum + entrySize(entry), 0);
}

/**
 * Which copies to drop so the rest fit the limits: the ones saved longest
 * ago first (ties broken by id, so the answer does not depend on order).
 * `keepId`, the copy just made, is dropped only if it alone is over the
 * total, in which case nothing else needs to go for it.
 */
export function planEviction(
  entries: OfflineEntry[],
  limits: Pick<OfflineLimits, 'maxTotalChars' | 'maxCopies'>,
  keepId?: string,
): string[] {
  const holding = stored(entries);
  const evicted: string[] = [];
  let total = totalSize(holding);
  let count = holding.length;

  const kept = keepId ? holding.find(entry => entry.id === keepId) : undefined;
  if (kept && entrySize(kept) > limits.maxTotalChars) {
    evicted.push(kept.id);
    total -= entrySize(kept);
    count -= 1;
  }

  const oldestFirst = holding
    .filter(entry => entry.id !== keepId)
    .sort((a, b) => a.savedAt - b.savedAt || (a.id < b.id ? -1 : 1));

  for (const entry of oldestFirst) {
    if (total <= limits.maxTotalChars && count <= limits.maxCopies) {
      break;
    }
    evicted.push(entry.id);
    total -= entrySize(entry);
    count -= 1;
  }
  return evicted;
}

/** "1.2 MB", "340 KB": a size for the settings page */
export function formatSize(chars: number): string {
  if (chars >= 1_000_000) {
    return `${(chars / 1_000_000).toFixed(1)} MB`;
  }
  if (chars >= 1000) {
    return `${Math.round(chars / 1000)} KB`;
  }
  return chars > 0 ? '1 KB' : '0 KB';
}
