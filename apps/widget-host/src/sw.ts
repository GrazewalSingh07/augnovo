/// <reference lib="webworker" />
import { precacheAndRoute, cleanupOutdatedCaches } from 'workbox-precaching';
import { clientsClaim } from 'workbox-core';

declare const self: ServiceWorkerGlobalScope;
export {};

self.addEventListener('install', () => self.skipWaiting());
clientsClaim();
cleanupOutdatedCaches();

const MANIFEST_CACHE = 'pwa-manifest-v2';
const API = 'https://api.augnovo.com/api';

// Extract bot slug from a URL hostname (e.g. intarcs.chat.augnovo.com → intarcs)
function slugFromUrl(url: string): string {
  try {
    const hostname = new URL(url).hostname; // intarcs.chat.augnovo.com
    const sub = hostname.split('.')[0];
    return sub && sub !== 'chat' && sub !== 'localhost' ? sub : '';
  } catch { return ''; }
}

// Serve /manifest.webmanifest from the API so Chrome always reads the
// bot-specific manifest (correct name, icon, start_url) from same-origin.
// Same-origin = no CORS needed, no crossorigin attribute, no opaque response.
self.addEventListener('fetch', (event: FetchEvent) => {
  if (new URL(event.request.url).pathname !== '/manifest.webmanifest') return;

  event.respondWith((async () => {
    // Get slug from the referring page or the client URL
    let slug = slugFromUrl(event.request.referrer);
    if (!slug && event.clientId) {
      const client = await (self as any).clients.get(event.clientId);
      if (client) slug = slugFromUrl(client.url);
    }

    if (slug) {
      // Check cache first
      const cache = await caches.open(MANIFEST_CACHE);
      const cached = await cache.match(`/manifest/${slug}`);
      if (cached) return cached;

      // Fetch bot-specific manifest from backend
      try {
        const res = await fetch(`${API}/widget/slug/${slug}/manifest.webmanifest`);
        if (res.ok) {
          const text = await res.text();
          const response = new Response(text, {
            headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'public, max-age=300' },
          });
          await cache.put(`/manifest/${slug}`, response.clone());
          return response;
        }
      } catch { /* fall through to static */ }
    }

    // Fallback: serve static manifest from S3
    return fetch(event.request);
  })());
});

// self.__WB_MANIFEST is replaced at build time by vite-plugin-pwa
precacheAndRoute((self as any).__WB_MANIFEST);

self.addEventListener('message', (event: ExtendableMessageEvent) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});
