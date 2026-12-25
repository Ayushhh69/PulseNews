/**
 * Where offline copies live on the device: the article text under one key
 * and its lead image (a data URI) under another, in AsyncStorage. Nothing
 * here is sent anywhere; the copies are the reader's own.
 *
 * Every function swallows storage failures and reports them in its result:
 * a full or unavailable store must not break saving an article.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const TEXT_PREFIX = '@pulse_offline:text:';
const IMAGE_PREFIX = '@pulse_offline:image:';

export interface OfflineCopy {
  text: string | null;
  /** data: URI of the lead image */
  image: string | null;
}

export async function writeOfflineText(
  id: string,
  text: string,
): Promise<boolean> {
  try {
    await AsyncStorage.setItem(TEXT_PREFIX + id, text);
    return true;
  } catch {
    return false;
  }
}

export async function writeOfflineImage(
  id: string,
  dataUri: string,
): Promise<boolean> {
  try {
    await AsyncStorage.setItem(IMAGE_PREFIX + id, dataUri);
    return true;
  } catch {
    return false;
  }
}

export async function readOfflineCopy(id: string): Promise<OfflineCopy> {
  const read = async (key: string) => {
    try {
      return await AsyncStorage.getItem(key);
    } catch {
      return null;
    }
  };
  const [text, image] = await Promise.all([
    read(TEXT_PREFIX + id),
    read(IMAGE_PREFIX + id),
  ]);
  return { text, image };
}

export async function removeOfflineCopies(ids: string[]): Promise<void> {
  await Promise.all(
    ids.flatMap(id => [
      AsyncStorage.removeItem(TEXT_PREFIX + id).catch(() => undefined),
      AsyncStorage.removeItem(IMAGE_PREFIX + id).catch(() => undefined),
    ]),
  );
}

interface ImageDeps {
  fetch?: typeof fetch;
  /** Blob to data URI; the default uses FileReader (web and React Native) */
  toDataUri?: (blob: Blob) => Promise<string>;
}

function blobToDataUri(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read failed'));
    reader.onload = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error('read failed'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Download an article's lead image as a data URI, or null when it cannot
 * be stored: not https, not an image, larger than `maxBytes`, or (on the
 * web) served without permission for other sites to read it. In that case
 * the article simply has no offline image.
 */
export async function fetchImageAsDataUri(
  url: string | null | undefined,
  maxBytes: number,
  deps: ImageDeps = {},
): Promise<string | null> {
  if (!url || !/^https:\/\//i.test(url)) {
    return null;
  }
  const doFetch = deps.fetch ?? (typeof fetch === 'function' ? fetch : null);
  if (!doFetch) {
    return null;
  }
  try {
    // No cookies or other credentials go to the image host
    const response = await doFetch(url, { credentials: 'omit' });
    if (!response.ok) {
      return null;
    }
    const blob = await response.blob();
    if (!blob || blob.size === 0 || blob.size > maxBytes) {
      return null;
    }
    if (!/^image\//i.test(blob.type || '')) {
      return null;
    }
    const dataUri = await (deps.toDataUri ?? blobToDataUri)(blob);
    return /^data:image\//i.test(dataUri) ? dataUri : null;
  } catch {
    return null;
  }
}
