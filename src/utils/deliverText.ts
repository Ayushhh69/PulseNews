/**
 * Hand a piece of text to the reader: as a downloaded file on the web, in
 * the system share sheet on Android and iOS; or copy it to the clipboard
 * (web only: React Native has no clipboard call without a native library,
 * and the share sheet offers Copy).
 */
import { Platform, Share } from 'react-native';

export type DeliverOutcome = 'downloaded' | 'shared' | 'copied' | 'dismissed' | 'failed';

interface WebGlobals {
  document?: {
    createElement(tag: string): {
      href: string;
      download: string;
      style: { display: string };
      click(): void;
      remove(): void;
    };
    body?: { appendChild(node: unknown): void };
  };
  URL?: { createObjectURL(blob: unknown): string; revokeObjectURL(url: string): void };
  Blob?: new (parts: string[], options: { type: string }) => unknown;
  navigator?: { clipboard?: { writeText(text: string): Promise<void> } };
}

const web = globalThis as unknown as WebGlobals;

export async function saveTextFile(
  fileName: string,
  text: string,
  mime: string = 'text/plain',
): Promise<DeliverOutcome> {
  if (Platform.OS !== 'web') {
    try {
      const result = await Share.share({ message: text, title: fileName });
      return result.action === Share.dismissedAction ? 'dismissed' : 'shared';
    } catch {
      return 'failed';
    }
  }
  try {
    if (!web.document || !web.URL || !web.Blob) {
      return 'failed';
    }
    const url = web.URL.createObjectURL(
      new web.Blob([text], { type: `${mime};charset=utf-8` }),
    );
    const link = web.document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.style.display = 'none';
    web.document.body?.appendChild(link);
    link.click();
    link.remove();
    web.URL.revokeObjectURL(url);
    return 'downloaded';
  } catch {
    return 'failed';
  }
}

export async function copyText(text: string): Promise<DeliverOutcome> {
  if (Platform.OS !== 'web') {
    try {
      const result = await Share.share({ message: text });
      return result.action === Share.dismissedAction ? 'dismissed' : 'shared';
    } catch {
      return 'failed';
    }
  }
  try {
    if (!web.navigator?.clipboard?.writeText) {
      return 'failed';
    }
    await web.navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'failed';
  }
}

/** Whether copying to the clipboard is a separate action here */
export const canCopy = Platform.OS === 'web';

interface FilePickerDocument {
  createElement(tag: 'input'): {
    type: string;
    accept: string;
    files: ArrayLike<{ text(): Promise<string>; size: number }> | null;
    onchange: (() => void) | null;
    click(): void;
  };
}

/** Whether a file can be chosen here (the web); elsewhere the text is pasted */
export const canPickFile =
  Platform.OS === 'web' &&
  typeof (globalThis as { document?: unknown }).document !== 'undefined';

/**
 * Let the reader choose a text file and read it (web). Resolves null when
 * the file is over the limit or cannot be read. Never resolves if the
 * reader closes the chooser, so nothing should wait on it.
 */
export function pickTextFile(maxBytes: number = 5 * 1024 * 1024): Promise<string | null> {
  return new Promise(resolve => {
    const doc = (globalThis as { document?: FilePickerDocument }).document;
    if (!canPickFile || !doc) {
      resolve(null);
      return;
    }
    const input = doc.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json,text/plain';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file || file.size > maxBytes) {
        resolve(null);
        return;
      }
      file.text().then(resolve, () => resolve(null));
    };
    input.click();
  });
}
