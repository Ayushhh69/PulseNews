/**
 * Whether the device seems to be online.
 *
 * On the web the browser says so (navigator.onLine and the online/offline
 * events). React Native has no such call without a native library, and this
 * project does not bundle one, so on Android and iOS the answer comes from
 * the requests themselves: one that fails with a network error marks the
 * app offline, the next that succeeds marks it online again.
 */
type Listener = (online: boolean) => void;

interface BrowserLike {
  navigator?: { onLine?: boolean };
  addEventListener?: (type: string, listener: () => void) => void;
}

const listeners = new Set<Listener>();
const browser = globalThis as BrowserLike;

let online =
  typeof browser.navigator?.onLine === 'boolean'
    ? browser.navigator.onLine
    : true;

function set(next: boolean): void {
  if (next !== online) {
    online = next;
    listeners.forEach(listener => listener(online));
  }
}

if (
  typeof browser.addEventListener === 'function' &&
  typeof browser.navigator?.onLine === 'boolean'
) {
  browser.addEventListener('online', () => set(true));
  browser.addEventListener('offline', () => set(false));
}

export function isOnline(): boolean {
  return online;
}

/** A request reached the network, or failed because it could not */
export function reportConnectivity(reachable: boolean): void {
  set(reachable);
}

export function subscribeConnectivity(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
