/**
 * Keyboard shortcuts for the web build. Nothing here runs on Android or
 * iOS. Keys are ignored while a field has the focus or a modifier is held,
 * so they never fight typing or the browser's own shortcuts.
 *
 *   j / k   next / previous story in the list (moves the focus)
 *   /       go to Search and put the cursor in its field
 *   1 - 4   Today, For you, Search, Saved
 *   s       save or un-save the article that is open
 *   Escape  back from an article or a page one level down
 */
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { navigationRef } from '../navigation/navigationRef';

export const SHORTCUTS: { keys: string; does: string }[] = [
  { keys: 'j, k', does: 'Next and previous story' },
  { keys: 'Enter', does: 'Open the story that has the focus' },
  { keys: '/', does: 'Search' },
  { keys: '1 to 4', does: 'Today, For you, Search, Saved' },
  { keys: 's', does: 'Save the open article' },
  { keys: 'Esc', does: 'Back' },
];

const TABS = ['HomeTab', 'ForYouTab', 'SearchTab', 'BookmarksTab'] as const;

interface KeyEventLike {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  target: unknown;
  preventDefault(): void;
}

interface ElementLike {
  tagName?: string;
  isContentEditable?: boolean;
  focus?: () => void;
  click?: () => void;
  closest?: (selector: string) => unknown;
  getBoundingClientRect?: () => { width: number; height: number };
  scrollIntoView?: (options: { block: string }) => void;
}

interface DocumentLike {
  activeElement: ElementLike | null;
  querySelectorAll(selector: string): ArrayLike<ElementLike>;
  addEventListener(type: string, listener: (e: KeyEventLike) => void): void;
  removeEventListener(type: string, listener: (e: KeyEventLike) => void): void;
}

/** Which of the keys this is, or null when the event is not a shortcut */
export function shortcutFor(event: {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  typing?: boolean;
}):
  | { kind: 'move'; by: 1 | -1 }
  | { kind: 'search' }
  | { kind: 'tab'; index: number }
  | { kind: 'save' }
  | { kind: 'back' }
  | null {
  if (event.ctrlKey || event.metaKey || event.altKey) {
    return null;
  }
  if (event.key === 'Escape') {
    return { kind: 'back' };
  }
  if (event.typing) {
    return null;
  }
  switch (event.key) {
    case 'j':
      return { kind: 'move', by: 1 };
    case 'k':
      return { kind: 'move', by: -1 };
    case '/':
      return { kind: 'search' };
    case 's':
      return { kind: 'save' };
    case '1':
    case '2':
    case '3':
    case '4':
      return { kind: 'tab', index: Number(event.key) - 1 };
    default:
      return null;
  }
}

function visible(el: ElementLike): boolean {
  const rect = el.getBoundingClientRect?.();
  return (
    !!rect &&
    rect.width > 0 &&
    rect.height > 0 &&
    !el.closest?.('[aria-hidden="true"]')
  );
}

export function useWebShortcuts(): void {
  useEffect(() => {
    const doc = (globalThis as { document?: DocumentLike }).document;
    if (Platform.OS !== 'web' || !doc) {
      return;
    }

    const first = (selector: string): ElementLike | undefined =>
      Array.from(doc.querySelectorAll(selector)).filter(visible)[0];

    const onKey = (event: KeyEventLike) => {
      const target = event.target as ElementLike | null;
      const tag = target?.tagName ?? '';
      const typing =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable === true;
      const shortcut = shortcutFor({ ...event, key: event.key, typing });
      if (!shortcut) {
        return;
      }

      if (shortcut.kind === 'back') {
        if (typing) {
          return;
        }
        if (navigationRef.isReady() && navigationRef.canGoBack()) {
          event.preventDefault();
          navigationRef.goBack();
        }
        return;
      }
      if (shortcut.kind === 'move') {
        const stories = Array.from(
          doc.querySelectorAll('[data-testid="story-link"]'),
        ).filter(visible);
        if (stories.length === 0) {
          return;
        }
        const at = stories.indexOf(doc.activeElement as ElementLike);
        const next =
          at === -1
            ? shortcut.by === 1
              ? 0
              : stories.length - 1
            : Math.max(0, Math.min(stories.length - 1, at + shortcut.by));
        event.preventDefault();
        stories[next].focus?.();
        stories[next].scrollIntoView?.({ block: 'center' });
        return;
      }
      if (shortcut.kind === 'save') {
        const save = first('[data-testid="article-save"]');
        if (save) {
          event.preventDefault();
          save.click?.();
        }
        return;
      }
      if (!navigationRef.isReady()) {
        return;
      }
      event.preventDefault();
      if (shortcut.kind === 'tab') {
        navigationRef.navigate(TABS[shortcut.index] as never);
        return;
      }
      navigationRef.navigate('SearchTab' as never);
      setTimeout(() => first('[data-testid="search-field"]')?.focus?.(), 60);
    };

    doc.addEventListener('keydown', onKey);
    return () => doc.removeEventListener('keydown', onKey);
  }, []);
}
