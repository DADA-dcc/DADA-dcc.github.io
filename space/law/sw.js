/**
 * sw.js — Service Worker（作用域 /space/law/）
 *
 * 策略（design.md D8）：
 *  - 预缓存：index.html / app.css / app.js / modules/* / data/laws.json / manifest.webmanifest
 *  - 静态资源 cache-first + 版本号失效；laws.json stale-while-revalidate
 *  - 只接管本站同源 GET 请求，不代理任何第三方请求
 */

const VERSION = 'v10';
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

async function cacheFirst(request, cacheKey) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(cacheKey || request);
  if (cached) {
    // 后台静默更新（不阻塞响应）
    fetch(request).then((res) => {
      if (res && res.ok) cache.put(cacheKey || request, res.clone());
    }).catch(() => {});
    return cached;
  }
  const res = await fetch(request);
  if (res && res.ok) cache.put(cacheKey || request, res.clone());
  return res;
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  const network = fetch(request).then((res) => {
    if (res && res.ok) cache.put(request, res.clone());
    return res;
  }).catch(() => null);
  if (cached) return cached;
  const res = await network;
  if (res) return res;
  return new Response(JSON.stringify({ error: 'offline', message: '离线且无缓存' }), {
    status: 503,
    headers: { 'Content-Type': 'application/json; charset=utf-8' }
  });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // 第三方请求一律不接管

  if (request.mode === 'navigate') {
    event.respondWith(cacheFirst(request, './index.html').catch(async () => {
      const cache = await caches.open(CACHE);
      const fallback = await cache.match('./index.html');
      if (fallback) return fallback;
      return new Response('离线且无缓存', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }));
    return;
  }

  if (url.pathname.endsWith('/data/laws.json')) {
    event.respondWith(staleWhileRevalidate(request));
    return;
  }

  event.respondWith(cacheFirst(request).catch(() => new Response('', { status: 504 })));
});
