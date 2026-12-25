/**
 * Small pure pieces added with the web build: the proxy cache headers the
 * client reads, the keyboard shortcut table and the screen addresses.
 */
import { cacheAgeOf, staleAgeOf } from '../src/api/cacheHeaders';
import { shortcutFor, SHORTCUTS } from '../src/hooks/useWebShortcuts';
import { TAB_PATHS } from '../src/navigation/linking';

describe('proxy cache headers', () => {
  it('reports no age for a new answer', () => {
    expect(staleAgeOf({ 'x-pulse-cache': 'MISS' })).toBeNull();
    expect(cacheAgeOf({ 'x-pulse-cache': 'MISS', age: '40' })).toBe(0);
  });

  it('reports the age of a fresh cached answer without calling it stale', () => {
    const headers = { 'x-pulse-cache': 'HIT', age: '120' };
    expect(staleAgeOf(headers)).toBeNull();
    expect(cacheAgeOf(headers)).toBe(120);
  });

  it('reports the age of an older copy served after a failure', () => {
    const headers = { 'x-pulse-cache': 'stale', age: '3600' };
    expect(staleAgeOf(headers)).toBe(3600);
    expect(cacheAgeOf(headers)).toBe(3600);
  });

  it('reads header objects that expose get()', () => {
    const bag = new Map([
      ['x-pulse-cache', 'STALE'],
      ['age', '15'],
    ]);
    const headers = { get: (name: string) => bag.get(name) };
    expect(staleAgeOf(headers)).toBe(15);
    expect(cacheAgeOf(headers)).toBe(15);
  });

  it('treats a missing or unreadable age as zero and bad input as none', () => {
    expect(staleAgeOf({ 'x-pulse-cache': 'STALE' })).toBe(0);
    expect(staleAgeOf({ 'x-pulse-cache': 'STALE', age: 'soon' })).toBe(0);
    expect(cacheAgeOf({ 'x-pulse-cache': 'HIT', age: '-5' })).toBe(0);
    expect(staleAgeOf(null)).toBeNull();
    expect(staleAgeOf('STALE')).toBeNull();
    expect(cacheAgeOf(undefined)).toBe(0);
  });
});

describe('keyboard shortcuts', () => {
  it('lists every shortcut with a key and a description', () => {
    expect(SHORTCUTS.length).toBeGreaterThan(0);
    for (const entry of SHORTCUTS) {
      expect(typeof entry.keys).toBe('string');
      expect(entry.keys.length).toBeGreaterThan(0);
      expect(entry.does.length).toBeGreaterThan(0);
    }
  });

  it('maps the keys to their actions', () => {
    expect(shortcutFor({ key: 'j' })).toEqual({ kind: 'move', by: 1 });
    expect(shortcutFor({ key: 'k' })).toEqual({ kind: 'move', by: -1 });
    expect(shortcutFor({ key: '/' })).toEqual({ kind: 'search' });
    expect(shortcutFor({ key: 's' })).toEqual({ kind: 'save' });
    expect(shortcutFor({ key: '1' })).toEqual({ kind: 'tab', index: 0 });
    expect(shortcutFor({ key: '4' })).toEqual({ kind: 'tab', index: 3 });
    expect(shortcutFor({ key: '5' })).toBeNull();
    expect(shortcutFor({ key: 'x' })).toBeNull();
  });

  it('stays out of the way while typing or with a modifier held', () => {
    expect(shortcutFor({ key: 'j', typing: true })).toBeNull();
    expect(shortcutFor({ key: 's', ctrlKey: true })).toBeNull();
    expect(shortcutFor({ key: '1', metaKey: true })).toBeNull();
    expect(shortcutFor({ key: '/', altKey: true })).toBeNull();
  });

  it('lets Escape go back even from a field', () => {
    expect(shortcutFor({ key: 'Escape', typing: true })).toEqual({
      kind: 'back',
    });
  });
});

describe('screen addresses', () => {
  it('gives each tab its own path', () => {
    const paths = Object.values(TAB_PATHS);
    expect(new Set(paths).size).toBe(paths.length);
    for (const path of paths) {
      expect(path.startsWith('/')).toBe(true);
    }
  });
});
