import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** Files copied from `public/` that the service worker precaches next to the bundle. */
const PUBLIC_FILES = [
  'apple-touch-icon.png',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'icon.svg',
  'manifest.webmanifest',
];

/** FNV-1a over a string, as 8 hex digits. */
function fingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * Emits `sw.js` at build time: precaches the bundle, serves same-origin GETs
 * cache-first and falls back to the cached `index.html` for navigations. The
 * cache name carries a hash of the bundle, so each build replaces the last.
 */
function serviceWorker(): Plugin {
  return {
    name: 'tenfold-service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const names = Object.keys(bundle).filter((name) => name !== 'sw.js');
      const content = names
        .sort()
        .map((name) => {
          const item = bundle[name];
          if (item.type === 'chunk') return item.code;
          return typeof item.source === 'string' ? item.source : name;
        })
        .join('\n');
      const files = new Set(['./', './index.html', ...names.map((name) => `./${name}`), ...PUBLIC_FILES.map((name) => `./${name}`)]);
      const cache = `tenfold-${fingerprint(names.join('|') + content)}`;
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: `const CACHE = ${JSON.stringify(cache)};
const PRECACHE = ${JSON.stringify([...files], null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('tenfold-') && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  const navigation = request.mode === 'navigate';
  event.respondWith(
    caches.match(request, { ignoreSearch: navigation }).then(
      (hit) =>
        hit ||
        fetch(request).catch(() => (navigation ? caches.match('./index.html') : Response.error())),
    ),
  );
});
`,
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [serviceWorker()],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
