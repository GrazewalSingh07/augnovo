/// <reference lib="webworker" />
import { precacheAndRoute, cleanupOutdatedCaches } from 'workbox-precaching';
import { clientsClaim } from 'workbox-core';

declare const self: ServiceWorkerGlobalScope;
export {};

// Skip waiting and claim clients immediately so this SW activates on first
// install / update without requiring a tab close. Without this, the old SW
// (serving the static manifest) stays in control and the custom manifest
// is never written to CacheStorage.
self.addEventListener('install', () => self.skipWaiting());
clientsClaim();
cleanupOutdatedCaches();

const MANIFEST_CACHE = 'pwa-manifest-v1';

// Must be registered BEFORE precacheAndRoute so this handler wins for
// the manifest URL. Serves the bot-specific manifest from CacheStorage
// if one has been stored (from previous visit), otherwise falls through
// to the network (static manifest from S3).
self.addEventListener('fetch', (event: FetchEvent) => {
  if (new URL(event.request.url).pathname === '/manifest.webmanifest') {
    event.respondWith(
      caches.open(MANIFEST_CACHE).then(cache =>
        cache.match('/manifest.webmanifest').then(cached => cached || fetch(event.request))
      )
    );
  }
});

// self.__WB_MANIFEST is replaced at build time by vite-plugin-pwa
precacheAndRoute((self as any).__WB_MANIFEST);

// App sends bot config here after loading. Manifest is persisted in
// CacheStorage so it's available on the NEXT page load, before
// beforeinstallprompt fires.
self.addEventListener('message', (event: ExtendableMessageEvent) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (event.data?.type === 'SET_MANIFEST') {
    caches.open(MANIFEST_CACHE).then(cache =>
      cache.put(
        '/manifest.webmanifest',
        new Response(JSON.stringify(event.data.manifest), {
          headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'no-store' },
        })
      )
    );
  }
});
