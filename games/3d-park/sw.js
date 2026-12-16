/* 3D 游乐园 Service Worker —— 浏览器端 "Cache Everything"
 *
 * 背景：xs06.is-a.dev 的 DNS 由 is-a.dev 团队托管，CF-Cache-Status 恒为 DYNAMIC，
 * 边缘不缓存任何东西；又因为 is-a.dev 不接受 NS 委派，无法把该 zone 接管到自己
 * 的 Cloudflare，所以 Cache Rule 这条路不通。退而求其次，在浏览器这一侧把
 * "缓存全部" 做掉：首屏 HTML 用 network-first（优先拿最新代码，离线才回退缓存），
 * vendor 下的 three.js 模块（内容固定）用 cache-first。
 *
 * 更新规则：每次部署改 3d-park/index.html 时，必须同步把下面的 VERSION 递增，
 * activate 阶段会清掉旧版本缓存，保证不会长期停在旧代码上。
 */
const VERSION = 'v19-20261216';
const CORE_CACHE = 'park-core-' + VERSION;
const VENDOR_CACHE = 'park-vendor-' + VERSION;

const CORE_ASSETS = ['./', './index.html', './ext/attractions.js', './ext/splat.js', './ext/outer.js', './ext/life.js', './ext/cablecar.js', './park.5cec5d33.js', './park-sw.366ea2c5.js'];

const VENDOR_ASSETS = [
  './vendor/three/three.module.js',
  './vendor/three/addons/environments/RoomEnvironment.js',
  './vendor/three/addons/objects/Reflector.js',
  './vendor/three/addons/postprocessing/EffectComposer.js',
  './vendor/three/addons/postprocessing/MaskPass.js',
  './vendor/three/addons/postprocessing/OutputPass.js',
  './vendor/three/addons/postprocessing/Pass.js',
  './vendor/three/addons/postprocessing/RenderPass.js',
  './vendor/three/addons/postprocessing/ShaderPass.js',
  './vendor/three/addons/postprocessing/UnrealBloomPass.js',
  './vendor/three/addons/shaders/CopyShader.js',
  './vendor/three/addons/shaders/LuminosityHighPassShader.js',
  './vendor/three/addons/shaders/OutputShader.js'
];

self.addEventListener('install', function (e) {
  e.waitUntil((async function () {
    // 核心壳立即缓存，保证装上就能离线秒开
    const core = await caches.open(CORE_CACHE);
    await Promise.all(CORE_ASSETS.map(function (u) { return core.add(u).catch(function () {}); }));
    // vendor 体积较大，逐个 add、单个失败不阻断整体
    const vendor = await caches.open(VENDOR_CACHE);
    await Promise.all(VENDOR_ASSETS.map(function (u) {
      return vendor.add(u).catch(function () {
        // 预缓存失败不致命，运行时会走网络并回填
      });
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', function (e) {
  e.waitUntil((async function () {
    const keys = await caches.keys();
    // 只清理本应用旧版本缓存，保留 space-*、law-* 等其他应用缓存
    await Promise.all(keys.map(function (k) {
      const own = k.indexOf('park-core-') === 0 || k.indexOf('park-vendor-') === 0;
      if (own && k !== CORE_CACHE && k !== VENDOR_CACHE) return caches.delete(k);
      return Promise.resolve();
    }));
    await self.clients.claim();
  })());
});

// 供页面主动触发更新（页面部署后调用）
self.addEventListener('message', function (e) {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch (x) { return; }
  if (url.origin !== self.location.origin) return;          // 只处理同源
  if (url.pathname.indexOf('/games/3d-park/') !== 0) return; // 只处理本页范围

  // 1) three.js 模块：cache-first（内容固定，命中即秒回）
  if (url.pathname.indexOf('/games/3d-park/vendor/') === 0) {
    e.respondWith((async function () {
      const hit = await caches.match(req, { ignoreSearch: false });
      if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res && res.ok) {
          const cp = res.clone();
          caches.open(VENDOR_CACHE).then(function (c) { c.put(req, cp); });
        }
        return res;
      } catch (err) {
        const fallback = await caches.match(req, { ignoreSearch: true });
        if (fallback) return fallback;
        throw err;
      }
    })());
    return;
  }

  // 2) 导航 / HTML：network-first（保证部署后立刻拿到最新代码，离线才回退缓存）
  const isNav = req.mode === 'navigate'
    || url.pathname === '/games/3d-park/'
    || url.pathname === '/games/3d-park/index.html';
  if (isNav) {
    e.respondWith((async function () {
      const cache = await caches.open(CORE_CACHE);
      try {
        const fresh = await fetch(req, { cache: 'no-store' });
        if (fresh && fresh.ok) cache.put(req, fresh.clone());
        return fresh;
      } catch (err) {
        const fallback = await cache.match(req, { ignoreSearch: true });
        if (fallback) return fallback;
        return new Response('离线且无缓存', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
    })());
    return;
  }

  // 3) 其它同源 GET 走网络（不干预）
});
