/* 测试夹具：模拟业务侧按 T191 方案改造后的 sw.js（暴露 CACHE_VERSION / UPDATE_MODE / GET_VERSION） */
const CACHE_VERSION = 'space-v7';
const UPDATE_MODE = 'immediate';
const SHELL_CACHE = 'space-shell-' + CACHE_VERSION;
const PRECACHE = ['/space/'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await cache.addAll(PRECACHE.map((u) => new Request(u, { cache: 'reload' })));
    if (UPDATE_MODE === 'immediate') await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('space-shell-') && k !== SHELL_CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'GET_VERSION') {
    const port = event.ports && event.ports[0];
    if (port) port.postMessage({ version: CACHE_VERSION, mode: UPDATE_MODE });
  }
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});
