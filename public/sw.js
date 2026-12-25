/* eslint-env serviceworker */
/**
 * PulseNews service worker (web build only).
 *
 * - The app shell (the page and its hashed assets) is cached, so the app
 *   opens with no connection.
 * - Photographs are kept, a bounded number of them, so a feed read online
 *   still has its pictures offline.
 * - The news itself is not handled here: the app keeps its own copy of the
 *   last feeds (src/api/requestCache.ts) and says how old it is. Requests
 *   to /api/ always go to the network.
 *
 * Bump VERSION to drop every cache on the next visit.
 */
const VERSION = 'pulse-v2';
const SHELL = `${VERSION}-shell`;
const ASSETS = `${VERSION}-assets`;
const IMAGES = `${VERSION}-images`;
const MAX_IMAGES = 40;

const SHELL_URLS = ['/', '/manifest.webmanifest', '/icon.svg'];

self.addEventListener('install', event => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then(cache => cache.addAll(SHELL_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys =>
        Promise.all(
          keys
            .filter(key => !key.startsWith(VERSION))
            .map(key => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  await Promise.all(
    keys.slice(0, Math.max(0, keys.length - max)).map(key => cache.delete(key)),
  );
}

async function networkFirstPage(request) {
  const cache = await caches.open(SHELL);
  try {
    const response = await fetch(request);
    if (response.ok) {
      cache.put('/', response.clone());
    }
    return response;
  } catch (error) {
    const cached = await cache.match('/');
    if (cached) {
      return cached;
    }
    throw error;
  }
}

async function cacheFirst(request, cacheName, max) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) {
    return cached;
  }
  const response = await fetch(request);
  // An opaque response is a cross-origin picture: kept as it came
  if (response.ok || response.type === 'opaque') {
    cache.put(request, response.clone());
    if (max) {
      trim(cacheName, max);
    }
  }
  return response;
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const fresh = fetch(request)
    .then(response => {
      if (response.ok) {
        cache.put(request, response.clone());
      }
      return response;
    })
    .catch(() => cached);
  return cached || fresh;
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') {
    return;
  }
  const url = new URL(request.url);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return;
  }
  const sameOrigin = url.origin === self.location.origin;

  if (sameOrigin && url.pathname.startsWith('/api/')) {
    return;
  }
  if (request.mode === 'navigate') {
    event.respondWith(networkFirstPage(request));
    return;
  }
  if (sameOrigin && url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(request, ASSETS));
    return;
  }
  if (sameOrigin) {
    event.respondWith(staleWhileRevalidate(request, SHELL));
    return;
  }
  if (request.destination === 'image') {
    event.respondWith(
      cacheFirst(request, IMAGES, MAX_IMAGES).catch(() => Response.error()),
    );
  }
});
