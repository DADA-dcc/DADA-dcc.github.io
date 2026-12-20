/**
 * sw.js — Service Worker（作用域 /space/law/）
 *
 * 策略（design.md D8）：
 *  - 预缓存：index.html / app.css / app.js / modules/* / data/laws.json / manifest.webmanifest
 *  - 仅预缓存清单内的资源使用 stale-while-revalidate，版本号控制失效
 *  - 只接管本站同源 GET 请求，不代理任何第三方请求
 */

const VERSION = 'v11';
const CACHE = `law-agent-${VERSION}`;

const PRECACHE = [
  './',
  './index.html',
  './app.css',
  './app.js',
  './modules/lawdb.js',
  './modules/draft.js',
  './modules/cite.js',
  './modules/redact.js',
  './modules/ai.js',
  './modules/store.js',
  './modules/ui.js',
  './data/laws.json',
  './manifest.webmanifest'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    // 只清理本应用旧版本缓存，保留 space-*、park-* 等其他应用缓存
    await Promise.all(keys
      .filter((key) => key.startsWith('law-agent-') && key !== CACHE)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
    // 通知已打开的页面：新版本已接管，可刷新取新版
    const clients = await self.clients.matchAll({ type: 'window' });
    clients.forEach((client) => client.postMessage({ type: 'SW_UPDATED', version: VERSION }));
  })());
});

// A navigation can target a JSON or module URL. Only the two actual
// entry points share the HTML cache key, including their query variants.
const ROOT = new URL('./', self.location.href);
const ASSETS = new Set(PRECACHE.map(path => new URL(path, ROOT).href));
const ENTRY = new URL('index.html', ROOT).href;
const SNAPSHOT = new URL('data/laws.json', ROOT).href;

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('range')) return;

  const url = new URL(request.url);
  if (url.origin !== ROOT.origin) return;
  const path = url.origin + url.pathname;
  const isPage = request.mode === 'navigate' && (path === ROOT.href || path === ENTRY);
  const key = isPage ? ENTRY : url.href;
  if (!ASSETS.has(key)) return;

  const storage = caches.open(CACHE);
  const cached = storage.then(cache => cache.match(key)).catch(() => undefined);
  const network = fetch(request);

  // Keep the refresh alive even when the cached response wins the race.
  event.waitUntil(network.then(response => {
    if (response.status !== 200 || response.redirected) return;
    const type = response.headers.get('content-type') || '';
    if (key === SNAPSHOT && !type.includes('application/json')) return;
    if (key === ENTRY && !type.includes('text/html')) return;
    const copy = response.clone();
    return storage.then(cache => cache.put(key, copy));
  }).catch(() => {}));

  event.respondWith(cached.then(hit => hit || network).catch(() => {
    if (key === SNAPSHOT) {
      return new Response(JSON.stringify({ error: 'offline', message: '离线且无缓存' }), {
        status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8' }
      });
    }
    return new Response('离线且无缓存', {
      status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }));
});
