/* /space/ Service Worker 真实浏览器端到端验证（本地静态服务器 + Playwright Chromium）
 * 用法：node sw-e2e.js [1|2|3|4|5 ...]   不传参数跑全部
 * 浏览器：默认使用 Playwright 自带 Chromium；可用 CHROME_PATH 环境变量覆盖可执行文件路径
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium, devices } = require('playwright');

const CHROME = process.env.CHROME_PATH || undefined;
const SRC = path.resolve(__dirname, '../..');
const LAW_SW_SOURCE = fs.readFileSync(path.join(SRC, 'space/law/sw.js'), 'utf8');
const LAW_VERSION = (LAW_SW_SOURCE.match(/const VERSION = '([^']+)'/) || [null, null])[1];
if (!LAW_VERSION) throw new Error('无法从 space/law/sw.js 读取 VERSION');
const LAW_CACHE = `law-agent-${LAW_VERSION}`;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.wasm': 'application/wasm',
  '.mp4': 'video/mp4', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8'
};

let swOverride = null; // 覆盖 /space/sw.js 内容（仅测试用）
const serverLog = [];

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://localhost');
      let pathname;
      try { pathname = decodeURIComponent(u.pathname); } catch (e) { res.writeHead(400); return res.end('bad'); }
      serverLog.push(pathname);
      if (pathname === '/space/sw.js' && swOverride !== null) {
        res.writeHead(200, { 'Content-Type': MIME['.js'], 'Cache-Control': 'no-store' });
        return res.end(swOverride);
      }
      let file = path.join(SRC, pathname);
      if (!path.normalize(file).startsWith(path.normalize(SRC))) { res.writeHead(403); return res.end('forbidden'); }
      try {
        if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
        if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('not found: ' + pathname); }
        const body = fs.readFileSync(file);
        const ext = path.extname(file).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME[ext] || 'application/octet-stream',
          'Content-Length': body.length,
          'Cache-Control': pathname.endsWith('/sw.js') ? 'no-cache' : 'no-cache',
          'Service-Worker-Allowed': '/'
        });
        res.end(body);
      } catch (e) { res.writeHead(500); res.end(String(e)); }
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

const results = [];
function check(name, cond, detail) {
  results.push({ name, ok: !!cond, detail: detail === undefined ? '' : String(detail) });
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  | ' + detail : ''));
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function poll(fn, timeout = 20000, interval = 200) {
  const t0 = Date.now();
  let last;
  while (Date.now() - t0 < timeout) {
    try { last = await fn(); if (last) return last; } catch (e) { last = 'ERR:' + e.message; }
    await sleep(interval);
  }
  throw new Error('poll timeout: ' + JSON.stringify(last));
}

async function newCtx(browser, base) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  // 阻断外网请求，保证测试确定性（SW 只处理同源；跨域请求不在本测试范围）
  await ctx.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.hostname === 'localhost' || u.hostname === '127.0.0.1') return route.continue();
    return route.abort();
  });
  return ctx;
}

async function waitController(page) {
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 20000 });
}

async function swState(page, scope = '/space/') {
  return page.evaluate(async (scope) => {
    const reg = await navigator.serviceWorker.getRegistration(scope);
    const keys = await caches.keys();
    return {
      controller: navigator.serviceWorker.controller ? navigator.serviceWorker.controller.scriptURL : null,
      reg: reg ? {
        scope: reg.scope,
        installing: reg.installing ? reg.installing.state : null,
        waiting: reg.waiting ? reg.waiting.state : null,
        active: reg.active ? reg.active.state : null,
        activeUrl: reg.active ? reg.active.scriptURL : null
      } : null,
      keys
    };
  }, scope);
}

async function cacheList(page, cacheName) {
  return page.evaluate(async (name) => {
    if (!(await caches.has(name))) return null;
    const c = await caches.open(name);
    return (await c.keys()).map(r => new URL(r.url).pathname);
  }, cacheName);
}

async function seedCaches(page, extra) {
  await page.evaluate(async (extra) => {
    for (const [name, entries] of Object.entries(extra)) {
      const c = await caches.open(name);
      for (const [k, v] of Object.entries(entries)) await c.put(k, new Response(v, { status: 200, headers: { 'Content-Type': 'text/plain' } }));
    }
  }, extra);
}

// ---------- 1. 首次访问 ----------
async function scenario1(browser, base) {
  console.log('\n=== 1) 首次访问 /space/ ===');
  const ctx = await newCtx(browser, base);
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(e.message));
  await page.goto(base + '/space/', { waitUntil: 'load', timeout: 30000 });
  await waitController(page);
  const st = await swState(page);
  check('1.1 SW 已注册且 scope=/space/', st.reg && new URL(st.reg.scope).pathname === '/space/', JSON.stringify(st.reg));
  check('1.2 active=activated 且无 waiting', st.reg && st.reg.active === 'activated' && !st.reg.waiting, st.reg && ('active=' + st.reg.active + ', waiting=' + st.reg.waiting));
  check('1.3 controller 接管 /space/sw.js', !!st.controller && st.controller.endsWith('/space/sw.js'), st.controller);
  const shell = await cacheList(page, 'space-shell-v1-20261217b');
  const assets = await cacheList(page, 'space-assets');
  check('1.4 预缓存 shell 含 /space/ 与 offline.html', shell && shell.includes('/space/') && shell.includes('/space/offline.html'), JSON.stringify(shell));
  check('1.5 预缓存 hashed 资源 3 个（新 MD5 文件名）', assets && assets.length === 3 && ['/space/assets/app.9a44e048.js', '/space/assets/app.86f4923e.css', '/space/assets/shim.7d38af06.js'].every(p => assets.includes(p)), JSON.stringify(assets));
  const bodyText = await page.evaluate(() => document.body.innerText.trim().length);
  const promptHidden = await page.evaluate(() => document.getElementById('swUpdate').hidden);
  check('1.6 首页渲染正常（非白屏、无 pageerror）且首次安装不误弹更新提示', bodyText > 100 && pageErrors.length === 0 && promptHidden, 'textLen=' + bodyText + ', pageErrors=' + pageErrors.length + ', promptHidden=' + promptHidden);
  // 刷新一次，验证页面缓存
  await page.reload({ waitUntil: 'load', timeout: 30000 });
  await waitController(page);
  const pages = await cacheList(page, 'space-pages');
  check('1.7 受控刷新后 space-pages 缓存 /space/', pages && pages.includes('/space/'), JSON.stringify(pages));
  // R4.1：带 ?r= 的重试请求不走 SW（T206 L289）——不命中、也不写入 space-assets。
  const rBefore = (await cacheList(page, 'space-assets')) || [];
  const rResp = await page.evaluate(async () => {
    const res = await fetch('/space/assets/app.9a44e048.js?r=' + Date.now(), { cache: 'reload' });
    return { status: res.status };
  });
  const rAfter = (await cacheList(page, 'space-assets')) || [];
  check('1.8 ?r= 请求走网络且未写入 space-assets', rResp.status === 200 && rAfter.length === rBefore.length && !rAfter.some(p => p.includes('?')), JSON.stringify({ rResp, before: rBefore.length, after: rAfter.length }));
  await ctx.close();
}

// ---------- 2. 离线 ----------
async function scenario2(browser, base) {
  console.log('\n=== 2) 离线行为 ===');
  const ctx = await newCtx(browser, base);
  const page = await ctx.newPage();
  await page.goto(base + '/space/', { waitUntil: 'load', timeout: 30000 });
  await waitController(page);
  await ctx.setOffline(true);

  // 2a 离线刷新 /space/（首次访问尚未写入 pages 缓存，应回退 shell 缓存）
  let reloadErr = null;
  try { await page.reload({ waitUntil: 'load', timeout: 15000 }); } catch (e) { reloadErr = e.message; }
  const home = await page.evaluate(() => ({
    title: document.title,
    h1: document.querySelector('h1') ? document.querySelector('h1').textContent.trim() : '',
    textLen: document.body.innerText.trim().length,
    hasMain: !!document.getElementById('main-content'),
    offlinePage: document.title.includes('离线 · XS 空间站')
  }));
  check('2.1 离线刷新 /space/ 不白屏', !reloadErr && home.textLen > 100 && home.hasMain, JSON.stringify(home) + ' err=' + reloadErr);
  check('2.2 离线 /space/ 由 shell 缓存提供（非 offline.html）', !home.offlinePage && home.h1 !== '暂时连不上网络', 'title=' + home.title);

  // 2b 离线访问未预缓存且在范围内的 /space/notes.html -> offline.html
  let notesResp = null, notesErr = null;
  try { notesResp = await page.goto(base + '/space/notes.html', { waitUntil: 'load', timeout: 15000 }); } catch (e) { notesErr = e.message; }
  const off = await page.evaluate(() => ({
    title: document.title,
    h1: document.querySelector('h1') ? document.querySelector('h1').textContent.trim() : '',
    textLen: document.body.innerText.trim().length,
    btns: [...document.querySelectorAll('.actions .btn')].map(b => b.textContent.trim()),
    bg: getComputedStyle(document.body).backgroundColor
  }));
  check('2.3 离线访问未缓存 /space/notes.html 命中 offline.html', !notesErr && off.title === '离线 · XS 空间站' && off.h1 === '暂时连不上网络', JSON.stringify(off) + ' status=' + (notesResp && notesResp.status()) + ' err=' + notesErr);
  check('2.4 offline.html 不白屏（有内容/按钮/背景）', off.textLen > 60 && off.btns.includes('重试') && off.btns.includes('回首页') && off.bg !== 'rgba(0, 0, 0, 0)', 'textLen=' + off.textLen + ' btns=' + JSON.stringify(off.btns) + ' bg=' + off.bg);

  // 2c 离线访问 /space/law/：space SW 不接管（isLawPath 排除），无 law SW 时应为浏览器网络错误而非 offline.html
  let lawErr = null, lawResp = null;
  try { lawResp = await page.goto(base + '/space/law/', { waitUntil: 'load', timeout: 10000 }); } catch (e) { lawErr = e.message; }
  const lawTitle = await page.title().catch(() => '');
  check('2.5 离线 /space/law/ 未被 space SW 劫持为 offline.html', lawErr && /ERR_INTERNET_DISCONNECTED|ERR_FAILED/.test(lawErr) && lawTitle !== '离线 · XS 空间站', 'err=' + (lawErr || '').split('\n')[0] + ', title=' + lawTitle);
  await ctx.close();

  // 2d 访问过 /space/notes.html 后再离线刷新 -> 应命中 pages 缓存原页面
  const ctx2 = await newCtx(browser, base);
  const p2 = await ctx2.newPage();
  await p2.goto(base + '/space/', { waitUntil: 'load', timeout: 30000 });
  await waitController(p2);
  await p2.goto(base + '/space/notes.html', { waitUntil: 'load', timeout: 30000 });
  const notesTitleOnline = await p2.title();
  await ctx2.setOffline(true);
  let rErr = null;
  try { await p2.reload({ waitUntil: 'load', timeout: 15000 }); } catch (e) { rErr = e.message; }
  const after = await p2.evaluate(() => ({ title: document.title, textLen: document.body.innerText.trim().length }));
  check('2.6 访问过的 /space/notes.html 离线可读（pages 缓存）', !rErr && after.title === notesTitleOnline && after.textLen > 100, JSON.stringify(after) + ' err=' + rErr);
  await ctx2.close();
}

// ---------- 3. 更新提示 ----------
async function scenario3(browser, base) {
  console.log('\n=== 3) 更新提示（updatefound -> waiting -> 提示条 -> 刷新/稍后） ===');
  const ctx = await newCtx(browser, base);
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(e.message));
  await page.goto(base + '/space/', { waitUntil: 'load', timeout: 30000 });
  await waitController(page);
  // 预置 law/park 缓存，顺带验证 space 更新 activate 不会误删
  await seedCaches(page, {
    'law-agent-v10': { '/space/law/index.html': 'law' },
    'park-core-v19-20261216': { '/games/3d-park/index.html': 'park' },
    'park-vendor-v19-20261216': { '/games/3d-park/vendor/three/three.module.js': 'three' }
  });
  const orig = fs.readFileSync(path.join(SRC, 'space/sw.js'), 'utf8');
  if (!orig.includes("const VERSION = 'v1-20261217b';")) throw new Error('VERSION 行未匹配，无法构造更新覆盖');
  swOverride = orig.replace("const VERSION = 'v1-20261217b';", "const VERSION = 'v2-20261215-test';");
  await page.evaluate(() => { window.__marker = 'alive'; });
  await page.evaluate(() => navigator.serviceWorker.getRegistration('/space/').then(r => r.update()));
  await poll(async () => {
    const r = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration('/space/');
      return !!(reg && reg.waiting);
    });
    return r;
  }, 20000);
  // 等待提示条实际渲染（updatefound/statechange 在页面侧异步触发）
  await poll(async () => page.evaluate(() => !document.getElementById('swUpdate').hidden), 10000);
  const waitState = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration('/space/');
    return { waiting: !!reg.waiting, active: reg.active && reg.active.state, marker: window.__marker || null, promptHidden: document.getElementById('swUpdate').hidden, promptText: document.getElementById('swUpdate').innerText };
  });
  check('3.1 updatefound -> 新 SW 进入 waiting，未自动接管', waitState.waiting && waitState.active === 'activated' && waitState.marker === 'alive', JSON.stringify(waitState));
  check('3.2 页面更新提示条出现且文案/按钮齐全', !waitState.promptHidden && /XS 空间站有新版本/.test(waitState.promptText) && /刷新页面/.test(waitState.promptText) && /稍后/.test(waitState.promptText), JSON.stringify(waitState.promptText));
  const keysBeforeLater = await page.evaluate(() => caches.keys());
  check('3.3 新版本安装生成 v2 shell 缓存且 v1 仍在', keysBeforeLater.includes('space-shell-v1-20261217b') && keysBeforeLater.includes('space-shell-v2-20261215-test'), JSON.stringify(keysBeforeLater));

  // 点「稍后」：保持旧版本
  await page.click('#swUpdate button:has-text("稍后")');
  await sleep(800);
  const later = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration('/space/');
    return { hidden: document.getElementById('swUpdate').hidden, waiting: !!reg.waiting, marker: window.__marker || null, controller: !!navigator.serviceWorker.controller, keys: await caches.keys() };
  });
  check('3.4 点「稍后」提示隐藏、不 reload、新 SW 保持 waiting', later.hidden && later.waiting && later.marker === 'alive' && later.controller && later.keys.includes('space-shell-v1-20261217b'), JSON.stringify(later));

  // 手动刷新后旧 SW 仍控制；提示应再次出现
  await page.reload({ waitUntil: 'load', timeout: 30000 });
  await poll(async () => page.evaluate(() => !document.getElementById('swUpdate').hidden), 10000);
  const reloaded = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration('/space/');
    return { waiting: !!reg.waiting, active: reg.active && reg.active.state, promptHidden: document.getElementById('swUpdate').hidden, keys: await caches.keys() };
  });
  check('3.5 点「稍后」后手动刷新仍由旧版本控制（v1 缓存仍在、v2 waiting）', reloaded.waiting && !reloaded.promptHidden && reloaded.keys.includes('space-shell-v1-20261217b'), JSON.stringify(reloaded));

  // 点「刷新页面」：skipWaiting -> controllerchange -> reload
  const navPromise = page.waitForNavigation({ waitUntil: 'load', timeout: 20000 }).catch(() => null);
  await page.click('#swUpdate button:has-text("刷新页面")');
  await navPromise;
  await waitController(page);
  await poll(async () => page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration('/space/');
    return !!(reg && reg.active && reg.active.state === 'activated' && !reg.waiting);
  }), 15000);
  await sleep(500);
  const done = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration('/space/');
    return { waiting: !!reg.waiting, active: reg.active && reg.active.state, keys: await caches.keys(), marker: window.__marker || null, promptHidden: document.getElementById('swUpdate').hidden, controller: navigator.serviceWorker.controller && navigator.serviceWorker.controller.scriptURL };
  });
  check('3.6 点「刷新页面」后 skipWaiting 生效并 reload，新版本接管', !done.waiting && done.active === 'activated' && done.marker === null && !!done.controller && done.controller.endsWith('/space/sw.js'), JSON.stringify(done));
  check('3.7 新版本 activate 清理旧 space-shell-v1，仅保留 v2', done.keys.includes('space-shell-v2-20261215-test') && !done.keys.includes('space-shell-v1-20261217b'), JSON.stringify(done.keys));
  check('3.8 space 更新未误删 law/park 缓存', done.keys.includes('law-agent-v10') && done.keys.includes('park-core-v19-20261216') && done.keys.includes('park-vendor-v19-20261216'), JSON.stringify(done.keys));
  check('3.9 更新流程无 pageerror', pageErrors.length === 0, JSON.stringify(pageErrors));
  swOverride = null;
  await ctx.close();
}

// ---------- 4. kill-switch ----------
async function scenario4(browser, base) {
  console.log('\n=== 4) kill-switch ===');
  const ctx = await newCtx(browser, base);
  const page = await ctx.newPage();
  const navs = [];
  const consoleMsgs = [];
  page.on('framenavigated', f => { if (f === page.mainFrame()) navs.push(f.url()); });
  page.on('console', m => { if (/Service Worker|service worker|sw\.js/i.test(m.text())) consoleMsgs.push(m.type() + ':' + m.text().slice(0, 140)); });
  await page.goto(base + '/space/', { waitUntil: 'load', timeout: 30000 });
  await waitController(page);
  await page.reload({ waitUntil: 'load', timeout: 30000 });
  await waitController(page);
  await sleep(1000); // 等 reload 触发的 register 更新检查结束，避免与手动 update() 竞争
  await seedCaches(page, {
    'law-agent-v10': { '/space/law/index.html': 'law' },
    'park-core-v19-20261216': { '/games/3d-park/index.html': 'park' },
    'park-vendor-v19-20261216': { '/games/3d-park/vendor/three/three.module.js': 'three' },
    'other-app': { '/x': 'x' }
  });
  const orig = fs.readFileSync(path.join(SRC, 'space/sw.js'), 'utf8');
  if (!orig.includes('const KILL_SWITCH = false;')) throw new Error('KILL_SWITCH 行未匹配');
  swOverride = orig.replace('const KILL_SWITCH = false;', 'const KILL_SWITCH = true;');
  const navCountBefore = navs.length;
  const swReqBefore = serverLog.filter(p => p === '/space/sw.js').length;
  await page.evaluate(() => navigator.serviceWorker.getRegistration('/space/').then(r => r.update()));
  // 等 kill-switch 完成（缓存清空 + 注销 + 客户端导航），最多 15s
  for (let i = 0; i < 30; i++) {
    await sleep(500);
    try {
      const ok = await page.evaluate(async () => {
        const reg = await navigator.serviceWorker.getRegistration('/space/');
        const keys = await caches.keys();
        return !navigator.serviceWorker.controller && !reg && !keys.some(k => k.startsWith('space-'));
      });
      if (ok) break;
    } catch (e) { /* 页面可能在导航中 */ }
  }
  // 尝试读取状态（若页面正在循环导航，尽量容错）
  let state = null;
  try {
    state = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration('/space/');
      return {
        hasReg: !!reg,
        active: reg && reg.active ? reg.active.state : null,
        waiting: reg && reg.waiting ? reg.waiting.state : null,
        controller: navigator.serviceWorker.controller ? navigator.serviceWorker.controller.scriptURL : null,
        keys: await caches.keys(),
        title: document.title
      };
    });
  } catch (e) { state = { evalError: e.message.split('\n')[0] }; }
  const navCount = navs.length - navCountBefore;
  check('4.1 kill-switch 清理全部 space- 缓存', state && state.keys && !state.keys.some(k => k.startsWith('space-')), JSON.stringify(state));
  check('4.2 kill-switch 保留 law/park/其他应用缓存', state && state.keys && ['law-agent-v10', 'park-core-v19-20261216', 'park-vendor-v19-20261216', 'other-app'].every(k => state.keys.includes(k)), state && JSON.stringify(state.keys));
  check('4.3 SW 已注销（无 controller 且无 active registration）', state && !state.controller && (!state.hasReg || (!state.active && !state.waiting)), JSON.stringify({ controller: state && state.controller, hasReg: state && state.hasReg, active: state && state.active }));
  console.log('INFO kill-switch 期间主框架导航次数=' + navCount + '  ' + JSON.stringify(navs.slice(navCountBefore, navCountBefore + 6)));
  console.log('INFO kill-switch 期间 /space/sw.js 请求次数=' + (serverLog.filter(p => p === '/space/sw.js').length - swReqBefore) + '  console=' + JSON.stringify(consoleMsgs.slice(0, 5)));
  await ctx.close();

  // 4b 全新访客在 KILL_SWITCH 仍部署时打开 /space/：不应出现反复刷新循环
  const ctx2 = await newCtx(browser, base);
  const p2 = await ctx2.newPage();
  const navs2 = [];
  p2.on('framenavigated', f => { if (f === p2.mainFrame()) navs2.push(f.url()); });
  await p2.goto(base + '/space/', { waitUntil: 'load', timeout: 30000 });
  await sleep(6000);
  let st2 = null;
  try {
    st2 = await p2.evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration('/space/');
      return { hasReg: !!reg, controller: !!navigator.serviceWorker.controller, keys: await caches.keys() };
    });
  } catch (e) { st2 = { evalError: e.message.split('\n')[0] }; }
  check('4.4 全新访客在 kill-switch 部署期间不陷入刷新循环', navs2.length <= 2, 'navigations=' + navs2.length + ' ' + JSON.stringify(navs2.slice(0, 5)) + ' state=' + JSON.stringify(st2));
  console.log('INFO 4b 全新访客导航次数=' + navs2.length + ' state=' + JSON.stringify(st2));
  await ctx2.close();
  swOverride = null;
}

// ---------- 5. 跨应用隔离 ----------
async function scenario5(browser, base) {
  console.log('\n=== 5) 跨应用缓存隔离 ===');
  const ctx = await newCtx(browser, base);
  const page = await ctx.newPage();
  await page.goto(base + '/space/', { waitUntil: 'load', timeout: 30000 });
  await waitController(page);
  await seedCaches(page, {
    'law-agent-v9': { '/space/law/index.html': 'law' },
    'park-core-v17-20261210': { '/games/3d-park/index.html': 'park' },
    'park-vendor-v17-20261210': { '/games/3d-park/vendor/three/three.module.js': 'three' }
  });
  const before = await page.evaluate(() => caches.keys());
  check('5.0 准备：space + 旧版 law/park 缓存共存', before.includes('space-shell-v1-20261217b') && before.includes('law-agent-v9') && before.includes('park-core-v17-20261210'), JSON.stringify(before));

  // 注册 law SW（scope /space/law/），观察 activate 清理行为
  await page.evaluate(async () => {
    await navigator.serviceWorker.register('/space/law/sw.js', { scope: '/space/law/' });
    await navigator.serviceWorker.ready;
  });
  // 等待 law SW 激活（通过 caches 变化/registration active）
  await poll(async () => page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration('/space/law/');
    return !!(reg && reg.active && reg.active.state === 'activated');
  }), 20000);
  await sleep(1200);
  const afterLaw = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration('/space/law/');
    return { keys: await caches.keys(), lawActive: !!(reg && reg.active) };
  });
  const lawKeptSpace = afterLaw.keys.some(k => k.startsWith('space-'));
  const lawKeptPark = afterLaw.keys.includes('park-core-v17-20261210') && afterLaw.keys.includes('park-vendor-v17-20261210');
  const lawOwnOk = afterLaw.keys.includes(LAW_CACHE) && !afterLaw.keys.some(k => k.startsWith('law-agent-') && k !== LAW_CACHE);
  check('5.1 law SW activate 只清理旧 law-agent-*，保留 space-* 与 park-*', lawKeptSpace && lawKeptPark && lawOwnOk && afterLaw.keys.includes('space-shell-v1-20261217b') && afterLaw.keys.includes('space-assets'), JSON.stringify(afterLaw.keys));
  console.log('INFO law SW 激活后缓存：' + JSON.stringify(afterLaw.keys));

  // Direct resource navigations must not fall back to the law HTML shell.
  const probe = await ctx.newPage();
  try {
    const data = await probe.goto(base + '/space/law/data/laws.json');
    check('5.1a 法条快照直达返回 JSON', data.status() === 200 && data.fromServiceWorker()
      && (data.headers()['content-type'] || '').includes('application/json'), data.status());
    const missing = await probe.goto(base + '/space/law/missing-probe.json');
    check('5.1b 未知资源保留 404', missing.status() === 404, missing.status());
    await ctx.setOffline(true);
    const offline = await probe.goto(base + '/space/law/?source=offline');
    await probe.locator('#live-region').filter({ hasText: '法条库已加载' }).waitFor({ state: 'attached' });
    await probe.locator('#q').fill('第五百七十七条');
    await probe.locator('#search-btn').click();
    check('5.1c 法律入口离线加载', offline.fromServiceWorker()
      && (await probe.locator('#search-results > li').count()) === 1, offline.status());
  } finally {
    await ctx.setOffline(false);
    await probe.close();
  }

  // 注销 law SW，恢复 space 缓存后测试 park SW
  await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration('/space/law/'); if (r) await r.unregister(); });
  await sleep(500);
  // 重新触发 space SW 缓存（如果被删）：重新打开页面让 pages 缓存重建；shell 缓存由安装产生，已删则需重装
  // 直接重装 space SW：先注销再注册，确保 shell 重新预缓存
  await page.evaluate(async () => {
    const r = await navigator.serviceWorker.getRegistration('/space/');
    if (r) await r.unregister();
  });
  await sleep(500);
  await page.reload({ waitUntil: 'load', timeout: 30000 });
  await waitController(page);
  await seedCaches(page, {
    'law-agent-v10': { '/space/law/index.html': 'law' },
    'park-core-v17-20261210': { '/games/3d-park/index.html': 'park' },
    'park-vendor-v17-20261210': { '/games/3d-park/vendor/three/three.module.js': 'three' }
  });
  const beforePark = await page.evaluate(() => caches.keys());
  check('5.2 准备：重建 space 缓存并与 law/park 共存', beforePark.some(k => k.startsWith('space-shell-')) && beforePark.includes('law-agent-v10') && beforePark.includes('park-core-v17-20261210'), JSON.stringify(beforePark));

  await page.evaluate(async () => {
    await navigator.serviceWorker.register('/games/3d-park/sw.js', { scope: '/games/3d-park/' });
  });
  await poll(async () => page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration('/games/3d-park/');
    return !!(reg && reg.active && reg.active.state === 'activated');
  }), 25000);
  await sleep(1200);
  const afterPark = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration('/games/3d-park/');
    return { keys: await caches.keys(), parkActive: !!(reg && reg.active) };
  });
  const parkKeptSpace = afterPark.keys.some(k => k.startsWith('space-'));
  const parkKeptLaw = afterPark.keys.includes('law-agent-v10');
  const parkOwnOk = afterPark.keys.includes('park-core-v19-20261216') && afterPark.keys.includes('park-vendor-v19-20261216') && !afterPark.keys.includes('park-core-v17-20261210') && !afterPark.keys.includes('park-vendor-v17-20261210');
  check('5.3 park SW activate 只清理旧 park-*，保留 space-* 与 law-*', parkKeptSpace && parkKeptLaw && parkOwnOk && afterPark.keys.includes('space-shell-v1-20261217b') && afterPark.keys.includes('space-assets'), JSON.stringify(afterPark.keys));
  console.log('INFO park SW 激活后缓存：' + JSON.stringify(afterPark.keys));
  await ctx.close();
}

(async () => {
  const server = await startServer();
  const base = 'http://localhost:' + server.address().port;
  const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}) });
  const args = process.argv.slice(2);
  const want = (n) => !args.length || args.includes(String(n));
  try {
    if (want(1)) await scenario1(browser, base);
    if (want(2)) await scenario2(browser, base);
    if (want(3)) await scenario3(browser, base);
    if (want(4)) await scenario4(browser, base);
    if (want(5)) await scenario5(browser, base);
  } finally {
    swOverride = null;
    await browser.close();
    server.close();
  }
  const fails = results.filter(r => !r.ok);
  console.log(`\n汇总: PASS ${results.length - fails.length} / FAIL ${fails.length}`);
  if (fails.length) { console.log('失败项：'); fails.forEach(f => console.log('  - ' + f.name + ' | ' + f.detail)); process.exitCode = 1; }
})().catch(e => { console.error(e); process.exit(1); });
