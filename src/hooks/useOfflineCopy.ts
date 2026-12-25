/**
 * useOfflineCopy - the offline copy of one article: its index entry from
 * the store and, once read from the device, its text and lead image.
 */
import { useEffect, useState } from 'react';
import { useAppSelector } from './useAppSelector';
import { selectOfflineEntry } from '../store/slices/offlineSlice';
import { readOfflineCopy, type OfflineCopy } from '../utils/offlineStore';
import type { OfflineEntry } from '../utils/offlineBudget';

const EMPTY: OfflineCopy = { text: null, image: null };

export function useOfflineCopy(articleId: string): {
  entry: OfflineEntry | null;
  text: string | null;
  image: string | null;
} {
  const entry = useAppSelector(state => selectOfflineEntry(state, articleId));
  const [copy, setCopy] = useState<OfflineCopy>(EMPTY);

  const holdsSomething =
    entry !== null && entry.textChars + entry.imageChars > 0;
  // Read again when the copy is replaced
  const version = entry ? `${entry.status}:${entry.savedAt}` : '';

  useEffect(() => {
    if (!holdsSomething) {
      setCopy(EMPTY);
      return;
    }
    let current = true;
    readOfflineCopy(articleId).then(read => {
      if (current) {
        setCopy(read);
      }
    });
    return () => {
      current = false;
    };
  }, [articleId, holdsSomething, version]);

  return {
    entry,
    text: entry?.status === 'full' ? copy.text : null,
    image: entry && entry.imageChars > 0 ? copy.image : null,
  };
}
