import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const VERSION = readFileSync(fileURLToPath(new URL('./version.txt', import.meta.url)), 'utf8').trim();
const COMMIT = process.env.GITHUB_SHA?.slice(0, 7) || 'dev';
const PUBLIC_DIR = fileURLToPath(new URL('./public/', import.meta.url));

/** Paths under `public/`, relative to it and sorted, subfolders included. */
function publicFiles(dir = ''): string[] {
  return readdirSync(PUBLIC_DIR + dir, { withFileTypes: true })
    .flatMap((entry) => (entry.isDirectory() ? publicFiles(`${dir}${entry.name}/`) : [`${dir}${entry.name}`]))
    .sort();
}

/**
 * Emits `sw.js` at build time: precaches the bundle, serves same-origin GETs
 * cache-first and falls back to the cached `index.html` for navigations. The
 * cache name carries a hash of the bundle and the `public/` files, so each change
 * to either replaces the last cache.
 */
function serviceWorker(): Plugin {
  return {
    name: 'tenfold-service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const names = Object.keys(bundle)
        .filter((name) => name !== 'sw.js')
        .sort();
      const publics = publicFiles();
      const hash = createHash('sha256');
      for (const name of names) {
        const item = bundle[name];
        hash.update(`${name}\0`).update(item.type === 'chunk' ? item.code : item.source);
      }
      for (const name of publics) {
        hash.update(`${name}\0`).update(readFileSync(PUBLIC_DIR + name));
      }
      const files = [...new Set(['./', './index.html', ...[...names, ...publics].map((name) => `./${name}`)])];
      const cache = `tenfold-${hash.digest('hex').slice(0, 16)}`;
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: `const CACHE = ${JSON.stringify(cache)};
const PRECACHE = ${JSON.stringify(files, null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' }))))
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
  define: {
    __APP_VERSION__: JSON.stringify(VERSION),
    __APP_COMMIT__: JSON.stringify(COMMIT),
  },
  plugins: [serviceWorker()],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
