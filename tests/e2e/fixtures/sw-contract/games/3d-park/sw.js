/* 测试夹具：模拟业务侧按 T191 方案改造后的 3d-park sw.js（暴露 CACHE_VERSION / UPDATE_MODE / GET_VERSION） */
const CACHE_VERSION = 'park-v19';
const UPDATE_MODE = 'immediate';
const CORE_CACHE = 'park-core-' + CACHE_VERSION;
const CORE_ASSETS = ['./', './index.html'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CORE_CACHE);
    await Promise.all(CORE_ASSETS.map((u) => cache.add(u).catch(() => {})));
    if (UPDATE_MODE === 'immediate') await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('park-core-') && k !== CORE_CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (data && data.type === 'GET_VERSION') {
    const port = event.ports && event.ports[0];
    if (port) port.postMessage({ version: CACHE_VERSION, mode: UPDATE_MODE });
  }
  if (data === 'SKIP_WAITING' || (data && data.type === 'SKIP_WAITING')) self.skipWaiting();
});
