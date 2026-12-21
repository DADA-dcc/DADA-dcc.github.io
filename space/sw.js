'use strict';

// 更新 PRECACHE 内容（包括 offline.html）时，必须同步递增 VERSION。
// R4.1：fetch handler 变更（?r= 跳过 SW）也递增，避免旧缓存命名复用。
const VERSION = 'v1-20261217b';
const KILL_SWITCH = false;
const SCOPE_PATH = '/space/';
const LAW_PATH = '/space/law/';
const OFFLINE_URL = '/space/offline.html';
const SHELL_CACHE = `space-shell-${VERSION}`;
const ASSETS_CACHE = 'space-assets';
const PAGES_CACHE = 'space-pages';
const NAV_TIMEOUT = 3000;
const MAX_PAGES = 40;
const MAX_ASSETS = 200;
const HASHED_ASSET = /\.[0-9a-f]{8}\.[a-z0-9]+$/i;

// 仅预缓存首页外壳和离线页；不预缓存笔记、模型、桌宠动画或 law 资源。
const PRECACHE = [
  '/space/',
  '/space/assets/app.e451d8c8.js',
  '/space/assets/app.20ea2ae2.css',
  '/space/assets/shim.7d38af06.js',
  OFFLINE_URL
];

function isLawPath(pathname) {
  return pathname === '/space/law' || pathname.startsWith(LAW_PATH);
}

function isHashedUrl(url) {
  return HASHED_ASSET.test(new URL(url, self.location.origin).pathname);
}

function freshRequest(url) {
  return new Request(url, { cache: 'reload' });
}

async function trimCache(cache, limit) {
  const keys = await cache.keys();
  const expired = keys.slice(0, Math.max(0, keys.length - limit));
  await Promise.all(expired.map((key) => cache.delete(key)));
}

async function isLawClient(clientId) {
  if (!clientId) return false;
  try {
    const client = await self.clients.get(clientId);
    return !!client && isLawPath(new URL(client.url).pathname);
  } catch (error) {
    return false;
  }
}

function pageCacheKey(request) {
  const url = new URL(request.url);
  if (url.pathname === '/space/index.html') url.pathname = '/space/';
  url.hash = '';
  for (const key of Array.from(url.searchParams.keys())) {
    const lower = key.toLowerCase();
    if (lower === 'source' || lower.startsWith('utm_')) url.searchParams.delete(key);
  }
  return url.href;
}

function canCache(response) {
  return response && response.status === 200 && response.type === 'basic' && !response.redirected;
}

function navigationNetwork(event) {
  // Navigation Preload 复用浏览器已发出的请求；否则强制重新验证 HTML。
  return Promise.resolve(event.preloadResponse).then((response) => {
    return response || fetch(event.request, { cache: 'no-cache' });
  });
}

async function cachedNavigation(cacheKey) {
  try {
    const pages = await caches.open(PAGES_CACHE);
    const cached = await pages.match(cacheKey);
    if (cached) return cached;

    const shell = await caches.open(SHELL_CACHE);
    if (new URL(cacheKey).pathname === '/space/') {
      const home = await shell.match('/space/');
      if (home) return home;
    }
    return (await shell.match(OFFLINE_URL)) || Response.error();
  } catch (error) {
    return Response.error();
  }
}

async function handleNavigation(event) {
  const request = event.request;
  if (await isLawClient(event.clientId)) return fetch(request);

  const cacheKey = pageCacheKey(request);
  let timer;
  const timeout = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error('navigation timeout')), NAV_TIMEOUT);
  });

  try {
    // 网络返回的任何状态码（包括 404）都原样返回，只有失败或超时才回退。
    const response = await Promise.race([navigationNetwork(event), timeout]);
    if (canCache(response)) {
      try {
        const pages = await caches.open(PAGES_CACHE);
        await pages.put(cacheKey, response.clone());
        await trimCache(pages, MAX_PAGES);
      } catch (error) {
        // 配额或 Cache API 失败不影响网络响应。
      }
    }
    return response;
  } catch (error) {
    return cachedNavigation(cacheKey);
  } finally {
    clearTimeout(timer);
  }
}

async function handleHashedAsset(event) {
  const request = event.request;
  if (await isLawClient(event.clientId)) return fetch(request);

  let cache = null;
  try {
    cache = await caches.open(ASSETS_CACHE);
    const cached = await cache.match(request);
    if (cached) return cached;
  } catch (error) {
    // Cache API 不可用时仍可直接访问网络。
  }

  const response = await fetch(request);
  if (cache && canCache(response)) {
    try {
      await cache.put(request, response.clone());
      await trimCache(cache, MAX_ASSETS);
    } catch (error) {
      // 内容不可变的资源可在下次访问时重试缓存。
    }
  }
  return response;
}

async function runKillSwitch() {
  const keys = await caches.keys().catch(() => []);
  await Promise.all(keys
    .filter((key) => key.startsWith('space-'))
    .map((key) => caches.delete(key).catch(() => false)));
  await self.registration.unregister();

  const clients = await self.clients.matchAll({ type: 'window' });
  await Promise.all(clients.map((client) => {
    const pathname = new URL(client.url).pathname;
    if (!pathname.startsWith(SCOPE_PATH) || isLawPath(pathname)) return Promise.resolve();
    return Promise.resolve().then(() => client.navigate(client.url)).catch(() => null);
  }));
}

if (KILL_SWITCH) {
  // 紧急停用：改为 true 并部署。只清理 space- 缓存，不碰 law-/park- 缓存。
  self.addEventListener('install', (event) => {
    event.waitUntil(self.skipWaiting());
  });
  self.addEventListener('activate', (event) => {
    event.waitUntil(runKillSwitch());
  });
} else {
  self.addEventListener('install', (event) => {
    event.waitUntil((async () => {
      const shell = await caches.open(SHELL_CACHE);
      const assets = await caches.open(ASSETS_CACHE);
      const shellUrls = PRECACHE.filter((url) => !isHashedUrl(url));
      const assetUrls = PRECACHE.filter(isHashedUrl);
      await Promise.all([
        shell.addAll(shellUrls.map(freshRequest)),
        assets.addAll(assetUrls.map(freshRequest))
      ]);
      await trimCache(assets, MAX_ASSETS);
      // 正常更新不自动 skipWaiting，等待页面提示并由用户确认。
    })());
  });

  self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
      const keys = await caches.keys();
      await Promise.all(keys
        .filter((key) => key.startsWith('space-shell-') && key !== SHELL_CACHE)
        .map((key) => caches.delete(key)));
      if (self.registration.navigationPreload) {
        await self.registration.navigationPreload.enable().catch(() => {});
      }
      await self.clients.claim();
    })());
  });

  self.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
  });

  self.addEventListener('fetch', (event) => {
    const request = event.request;
    if (request.method !== 'GET' || request.headers.has('range')) return;

    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;
    if (!url.pathname.startsWith(SCOPE_PATH) || isLawPath(url.pathname)) return;
    if (url.pathname === '/space/sw.js' || url.pathname.startsWith('/cdn-cgi/')) return;
    // R4.1：带 ?r= 的重试请求不走 SW 缓存（T206 L289），直接走网络，避免污染 space-assets。
    if (url.searchParams.has('r')) return;

    if (request.mode === 'navigate') {
      event.respondWith(handleNavigation(event));
    } else if (HASHED_ASSET.test(url.pathname)) {
      event.respondWith(handleHashedAsset(event));
    }
  });
}
