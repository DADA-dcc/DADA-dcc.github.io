import { test, expect } from '@playwright/test';

// T206 P0-2 e2e：mecha 状态机 + 重试
// v1 实施卡 §5.2 的 P2-01～P2-14 + v2 补丁的 P2-15～P2-17（B1–B6 验收）
const VIEWER = '/space/mecha/viewer.html';
const RE_GLB = /\.glb(\?|$)/;
const diagnostics = new WeakMap();

test.use({ serviceWorkers: 'block' });

test.beforeEach(async ({ page }) => {
  const data = { requests: [], pageErrors: [], consoleErrors: [] };
  diagnostics.set(page, data);
  page.on('request', request => data.requests.push(request.url()));
  page.on('pageerror', error => data.pageErrors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') data.consoleErrors.push(message.text());
  });
});

function diag(page) {
  return diagnostics.get(page);
}

function glbRequests(page) {
  return diag(page).requests.filter(url => RE_GLB.test(url));
}

async function openViewer(page, { hook = {}, waitForLoad = true } = {}) {
  await page.addInitScript(options => {
    window.__XS_MECHA_TEST__ = { states: [], ...options };
  }, hook);
  const response = await page.goto(VIEWER, { waitUntil: 'load' });
  expect(response && response.status()).toBe(200);
  if (waitForLoad) await expect(page.locator('[data-role=load]')).toBeVisible();
}

async function startViewer(page) {
  await page.locator('[data-role=load]').click();
}

async function waitState(page, state, timeout = 30_000) {
  await expect(page.locator('#mecha')).toHaveAttribute('data-state', state, { timeout });
}

async function states(page) {
  return page.evaluate(() => window.__XS_MECHA_TEST__.states);
}

async function frames(page) {
  return page.evaluate(() => window.__XS_MECHA_TEST__.frames || 0);
}

async function marks(page, name) {
  return page.evaluate(markName => performance.getEntriesByType('mark')
    .filter(entry => entry.name === markName)
    .map(entry => ({ detail: entry.detail ?? null })), name);
}

async function requireWebGL(page) {
  const supported = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    let gl = null;
    try {
      gl = canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    } catch {}
    if (!gl) return false;
    try { gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch {}
    return true;
  });
  test.skip(!supported, '当前环境没有可用 WebGL，跳过需要真实渲染的用例');
}

test.describe('T206 P0-2 mecha 状态机 + 重试', () => {
  test('P2-01 正常路径：六态 + 打点顺序', { tag: '@critical' }, async ({ page }) => {
    await openViewer(page);
    await requireWebGL(page);
    await startViewer(page);
    await waitState(page, 'ready');
    expect(await states(page)).toEqual(['probing', 'engine', 'downloading', 'parsing', 'rendering', 'ready']);
    const seq = await page.evaluate(() => performance.getEntriesByType('mark')
      .map(e => e.name)
      .filter(n => /^xs:mecha:(boot|glb-start|glb-done|parse-done|first-frame)$/.test(n)));
    expect(seq).toEqual(['xs:mecha:boot', 'xs:mecha:glb-start', 'xs:mecha:glb-done', 'xs:mecha:parse-done', 'xs:mecha:first-frame']);
    expect(await marks(page, 'xs:mecha:retry')).toHaveLength(0);
    await expect(page.locator('#mecha')).toHaveAttribute('data-loop', 'running');
    await expect(page.locator('[data-role=progress]')).toHaveAttribute('role', 'progressbar');
    expect(Number(await page.locator('[data-role=progress]').getAttribute('aria-valuenow'))).toBeGreaterThanOrEqual(0);
    expect(diag(page).pageErrors).toEqual([]);
  });

  test('P2-02 前两次 abort，第三次放行', async ({ page }) => {
    let n = 0;
    await page.route(RE_GLB, route => (++n <= 2 ? route.abort('failed') : route.continue()));
    await openViewer(page, { hook: { backoffMs: [20, 20], jitterMs: 0 } });
    await requireWebGL(page); await startViewer(page); await waitState(page, 'ready', 15_000);
    const rs = await marks(page, 'xs:mecha:retry');
    expect(rs).toHaveLength(2);
    expect(rs.map(m => m.detail)).toEqual([{ n: 1, reason: 'network' }, { n: 2, reason: 'network' }]);
    expect(glbRequests(page)).toHaveLength(3);
    expect((await states(page))).toEqual(['probing', 'engine', 'downloading', 'parsing', 'rendering', 'ready']);
  });

  test('P2-03 一直 abort → error → 放行后点「重试」', async ({ page }) => {
    let down = true;
    await page.route(RE_GLB, route => (down ? route.abort('failed') : route.continue()));
    await openViewer(page, { hook: { backoffMs: [10, 10], jitterMs: 0 } });
    await requireWebGL(page); await startViewer(page); await waitState(page, 'error');
    await expect(page.locator('#mecha')).toHaveAttribute('data-reason', 'network');
    await expect(page.locator('[data-role=load]')).toBeVisible();
    await expect(page.locator('[data-role=load-label]')).toHaveText('重试');
    expect(await page.evaluate(() => document.activeElement === document.querySelector('[data-role=load]'))).toBe(true);
    expect(await marks(page, 'xs:mecha:retry')).toHaveLength(2);
    down = false;
    await page.locator('[data-role=load]').click();
    await waitState(page, 'ready');
  });

  test('P2-04 404 不自动重试', async ({ page }) => {
    await page.route(RE_GLB, route => route.fulfill({ status: 404, contentType: 'text/html', body: '<h1>404</h1>' }));
    await openViewer(page); await requireWebGL(page); await startViewer(page);
    await waitState(page, 'error');
    await expect(page.locator('#mecha')).toHaveAttribute('data-reason', 'http-404');
    await expect(page.locator('[data-role=status]')).toContainText('请刷新页面');
    expect(await marks(page, 'xs:mecha:retry')).toHaveLength(0);
    expect(glbRequests(page)).toHaveLength(1);
  });

  test('P2-05 blocked（200 但 text/html）', async ({ page }) => {
    await page.route(RE_GLB, route => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8',
      body: '<!doctype html><title>Just a moment...</title>' }));
    await openViewer(page); await requireWebGL(page); await startViewer(page);
    await waitState(page, 'error');
    await expect(page.locator('#mecha')).toHaveAttribute('data-reason', 'blocked');
    expect(await marks(page, 'xs:mecha:retry')).toHaveLength(0);
    expect(glbRequests(page)).toHaveLength(1);
  });

  test('P2-06 bad-payload：1 次重试带 ?r=', async ({ page }) => {
    let n = 0;
    await page.route(RE_GLB, route => (n++ === 0
      ? route.fulfill({ status: 200, contentType: 'application/octet-stream', body: Buffer.from('NOT_GLTF') })
      : route.continue()));
    await openViewer(page); await requireWebGL(page); await startViewer(page);
    await waitState(page, 'ready');
    const urls = glbRequests(page);
    expect(urls).toHaveLength(2);
    expect(new URL(urls[1]).searchParams.has('r')).toBe(true);
    expect((await marks(page, 'xs:mecha:retry'))[0].detail).toEqual({ n: 1, reason: 'bad-payload' });
  });

  test('P2-07 parse 失败 1 次 → 放行', async ({ page }) => {
    let n = 0;
    await page.route(RE_GLB, route => (n++ === 0
      ? route.fulfill({ status: 200, contentType: 'application/octet-stream',
          body: Buffer.concat([Buffer.from('glTF'), Buffer.from('{"asset":')]) })
      : route.continue()));
    await openViewer(page); await requireWebGL(page); await startViewer(page);
    await waitState(page, 'ready', 15_000);
    const urls = glbRequests(page);
    expect(urls).toHaveLength(2);
    expect(new URL(urls[1]).searchParams.has('r')).toBe(true);
    expect((await marks(page, 'xs:mecha:retry'))[0].detail).toEqual({ n: 1, reason: 'parse' });
  });

  test('P2-08 停滞 → timeout', async ({ page }) => {
    await page.route(RE_GLB, () => new Promise(() => {}));
    await openViewer(page, { hook: { stallMs: 1000, backoffMs: [10, 10], jitterMs: 0 } });
    await requireWebGL(page); await startViewer(page);
    await waitState(page, 'error', 15_000);
    await expect(page.locator('#mecha')).toHaveAttribute('data-reason', 'timeout');
    expect((await marks(page, 'xs:mecha:retry')).map(m => m.detail.reason)).toEqual(['timeout', 'timeout']);
  });

  test('P2-09 双击只发 1 个 .glb 请求', async ({ page }) => {
    await openViewer(page);
    await requireWebGL(page);
    await page.locator('[data-role=load]').evaluate(button => { button.click(); button.click(); });
    await waitState(page, 'ready');
    expect((await states(page)).filter(s => s === 'probing')).toHaveLength(1);
    expect(glbRequests(page)).toHaveLength(1);
  });

  test('P2-10 http-5xx 自动重试', async ({ page }) => {
    let n = 0;
    await page.route(RE_GLB, route => (n++ === 0
      ? route.fulfill({ status: 503, contentType: 'text/plain', body: 'oops' })
      : route.continue()));
    await openViewer(page, { hook: { backoffMs: [10, 10], jitterMs: 0 } });
    await requireWebGL(page); await startViewer(page); await waitState(page, 'ready', 15_000);
    expect((await marks(page, 'xs:mecha:retry'))[0].detail).toEqual({ n: 1, reason: 'http-5xx' });
    expect(glbRequests(page)).toHaveLength(2);
  });

  test('P2-11 429 + Retry-After: 1', async ({ page }) => {
    let n = 0;
    await page.route(RE_GLB, route => (n++ === 0
      ? route.fulfill({ status: 429, headers: { 'Retry-After': '1' } })
      : route.continue()));
    await openViewer(page, { hook: { jitterMs: 0 } });
    await requireWebGL(page); await startViewer(page);
    const t0 = Date.now();
    await waitState(page, 'ready', 15_000);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(800);
    expect((await marks(page, 'xs:mecha:retry'))[0].detail).toEqual({ n: 1, reason: 'http-429' });
  });

  test('P2-12 offline → online 后自动重试 1 次', async ({ page }) => {
    await page.addInitScript(() => {
      let online = false;
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => online });
      window.__setOnline = v => { online = v; if (v) window.dispatchEvent(new Event('online')); };
    });
    let allow = false;
    await page.route(RE_GLB, route => (allow ? route.continue() : route.abort('failed')));
    await openViewer(page); await requireWebGL(page); await startViewer(page);
    await waitState(page, 'error');
    await expect(page.locator('#mecha')).toHaveAttribute('data-reason', 'offline');
    await expect(page.locator('[data-role=status]')).toContainText('网络已断开');
    expect(await marks(page, 'xs:mecha:retry')).toHaveLength(0);
    allow = true;
    await page.evaluate(() => window.__setOnline(true));
    await waitState(page, 'ready', 15_000);
    expect(await marks(page, 'xs:mecha:retry')).toHaveLength(0);
  });

  test('P2-13 重试预算用尽：3 个 .glb 请求、2 条 retry', async ({ page }) => {
    await page.route(RE_GLB, route => route.abort('failed'));
    await openViewer(page, { hook: { backoffMs: [10, 10], jitterMs: 0 } });
    await requireWebGL(page); await startViewer(page);
    await waitState(page, 'error', 15_000);
    await expect(page.locator('#mecha')).toHaveAttribute('data-reason', 'network');
    expect(await marks(page, 'xs:mecha:retry')).toHaveLength(2);
    expect(glbRequests(page)).toHaveLength(3);
  });

  test('P2-14 手动重试失败 3 次后出现静态大图', async ({ page }) => {
    await page.route(RE_GLB, route => route.abort('failed'));
    await openViewer(page, { hook: { backoffMs: [10, 10], jitterMs: 0 } });
    await requireWebGL(page); await startViewer(page);
    await waitState(page, 'error', 15_000);
    const fallback = page.locator('[data-role=fallback]');
    await expect(fallback).toBeHidden();
    for (let i = 1; i <= 3; i++) {
      await page.locator('[data-role=load]').click();
      await waitState(page, 'error', 15_000);
      if (i < 3) await expect(fallback).toBeHidden();
    }
    await expect(fallback).toBeVisible();
    await expect(fallback.locator('a')).toHaveAttribute('href', /gz01-poster-1920\.webp$/);
  });

  // ---- v2 补丁 B5：parseDelayMs 时间窗 + attempt 竞态 ----

  test('P2-15 parseDelayMs：解析期间 context 丢失 → 恢复到 ready', async ({ page }) => {
    await openViewer(page, { hook: { parseDelayMs: 800 } });
    await requireWebGL(page); await startViewer(page);
    await waitState(page, 'parsing', 15_000);
    await page.evaluate(() => window.__XS_MECHA_TEST__.lose());
    await waitState(page, 'lost');
    await page.evaluate(() => window.__XS_MECHA_TEST__.restore());
    await waitState(page, 'ready', 15_000);
    expect(await page.evaluate(() => window.__XS_MECHA_TEST__.mounts)).toBe(1);
    expect(diag(page).pageErrors).toEqual([]);
  });

  test('P2-16 attempt 竞态：迟到的旧响应不重复挂载（mounts===1）', async ({ page }) => {
    let n = 0;
    await page.route(RE_GLB, async route => {
      n += 1;
      if (n === 1) {
        await new Promise(resolve => setTimeout(resolve, 5000));
        try { await route.continue(); } catch {}
      } else {
        await route.continue();
      }
    });
    await openViewer(page, { hook: { stallMs: 2000, backoffMs: [10, 10], jitterMs: 0 } });
    await requireWebGL(page); await startViewer(page);
    await waitState(page, 'ready', 15_000);
    expect(await page.evaluate(() => window.__XS_MECHA_TEST__.mounts)).toBe(1);
    expect((await states(page)).filter(s => s === 'ready')).toHaveLength(1);
    expect(diag(page).pageErrors).toEqual([]);
  });

  // ---- v2 补丁 B6：进度钳制 + aria-valuetext ----

  test('P2-17 进度钳制：Content-Length 偏小也不超过 100', async ({ page }) => {
    await page.route(`**${VIEWER}`, async route => {
      const res = await route.fetch();
      await route.fulfill({ response: res, body: (await res.text()).replace(/data-glb-bytes="\d+"/, 'data-glb-bytes="0"') });
    });
    await page.addInitScript(() => {
      window.__ariaNow = [];
      const origSet = Element.prototype.setAttribute;
      Element.prototype.setAttribute = function (name, value) {
        if (name === 'aria-valuenow') window.__ariaNow.push(Number(value));
        return origSet.call(this, name, value);
      };
      const origFetch = window.fetch.bind(window);
      window.fetch = async function (input, init) {
        const url = typeof input === 'string' ? input : (input && input.url) || '';
        if (/\.glb(\?|$)/.test(url)) {
          const res = await origFetch(input, init);
          const buf = await res.arrayBuffer();
          return new Response(buf, { status: 200, headers: { 'content-type': 'application/octet-stream', 'content-length': '10' } });
        }
        return origFetch(input, init);
      };
    });
    await openViewer(page); await requireWebGL(page); await startViewer(page);
    await waitState(page, 'ready', 15_000);
    const vals = await page.evaluate(() => window.__ariaNow);
    expect(vals.length).toBeGreaterThan(0);
    expect(Math.max(...vals)).toBeLessThanOrEqual(100);
    // P0-3：data-glb-bytes 优先 → 先把 HTML 的 data-glb-bytes 改 0 才会走无 Content-Encoding 的 Content-Length 路径；
    // 权重表的 parsing 92 / rendering 98 是阶段点，钳制上界 90 的断言要先把它们排除。
    expect(Math.max(...vals.filter(v => v < 100 && v !== 92 && v !== 98))).toBeLessThanOrEqual(90);
    expect(Math.min(...vals)).toBeGreaterThanOrEqual(0);
  });

  test('P2-17b 无 Content-Length 时 aria-valuetext 写 KB', async ({ page }) => {
    await page.route(`**${VIEWER}`, async route => {
      const res = await route.fetch();
      await route.fulfill({ response: res, body: (await res.text()).replace(/data-glb-bytes="\d+"/, 'data-glb-bytes="0"') });
    });
    await page.route(RE_GLB, async route => { await new Promise(r => setTimeout(r, 400)); await route.continue(); });
    await page.addInitScript(() => {
      const origFetch = window.fetch.bind(window);
      window.fetch = async function (input, init) {
        const url = typeof input === 'string' ? input : (input && input.url) || '';
        if (/\.glb(\?|$)/.test(url)) {
          const res = await origFetch(input, init);
          const bytes = new Uint8Array(await res.arrayBuffer());
          const stream = new ReadableStream({
            start(controller) {
              let at = 0;
              const pump = () => {
                if (at >= bytes.length) { controller.close(); return; }
                const end = Math.min(at + 32768, bytes.length);
                controller.enqueue(bytes.slice(at, end));
                at = end;
                setTimeout(pump, 120);
              };
              pump();
            },
          });
          const headers = { 'content-type': 'application/octet-stream' };
          return new Response(stream, { status: 200, headers });
        }
        return origFetch(input, init);
      };
    });
    await openViewer(page); await requireWebGL(page); await startViewer(page);
    await waitState(page, 'downloading', 15_000);
    const progress = page.locator('[data-role=progress]');
    // R4.1b：流放慢到 ~2.5s（32KB/120ms），保证 downloading 窗口足够宽，避免「valuetext 匹配后已进 parsing(92)」的竞态。
    await expect(progress).toHaveAttribute('aria-valuetext', /^已加载 \d+ KB$/);
    expect(await progress.getAttribute('aria-valuenow')).toBeNull();
    await waitState(page, 'ready', 15_000);
  });

  // ---- R4.2：WASM 不可用 / decoder 加载失败 → 回退旧 GLB（非 meshopt）。R4.2d：走真实检测，不用 hook 绕过 ----

  test('P2-24 WebAssembly 不可用 → 回退旧 GLB 并 ready', async ({ page }) => {
    await page.addInitScript(() => {
      window.__unhandled = 0;
      addEventListener('unhandledrejection', () => { window.__unhandled++; });
      try { Object.defineProperty(window, 'WebAssembly', { value: undefined, configurable: true }); } catch (e) {}
    });
    await openViewer(page); await requireWebGL(page); await startViewer(page);
    await waitState(page, 'ready', 20_000);
    const reqs = glbRequests(page).map(u => u.split('/').pop().split('?')[0]);
    expect(reqs).toContain('mecha_hero_opt.glb');
    expect(reqs.some(u => /7ab8cf24/.test(u))).toBe(false);
    expect(await page.evaluate(() => document.querySelector('#mecha').dataset.glbBytes)).toBe('1475188');
    expect(await marks(page, 'xs:mecha:fallback')).toHaveLength(1);
    expect(await page.evaluate(() => window.__unhandled)).toBe(0);
    expect(diag(page).pageErrors).toEqual([]);
  });

  test('P2-25 meshopt decoder 请求被中断 → 回退旧 GLB 并 ready', async ({ page }) => {
    await page.addInitScript(() => { window.__unhandled = 0; addEventListener('unhandledrejection', () => { window.__unhandled++; }); });
    await page.route('**/meshopt_decoder.module.js*', route => route.abort());
    await openViewer(page); await requireWebGL(page); await startViewer(page);
    await waitState(page, 'ready', 20_000);
    const reqs = glbRequests(page).map(u => u.split('/').pop().split('?')[0]);
    expect(reqs).toContain('mecha_hero_opt.glb');
    expect(reqs.some(u => /7ab8cf24/.test(u))).toBe(false);
    expect(await marks(page, 'xs:mecha:fallback')).toHaveLength(1);
    // R4.2d：onFallback 必须存原值（onNoFallback 恢复用）
    const orig = await page.evaluate(() => { const d = document.querySelector('#mecha').dataset; return { src: d.glbSrcOrig, bytes: d.glbBytesOrig }; });
    expect(orig.src).toBe('./mecha_hero_opt.7ab8cf24.glb');
    expect(orig.bytes).toBe('667960');
    expect(await page.evaluate(() => window.__unhandled)).toBe(0);
    expect(diag(page).pageErrors).toEqual([]);
  });

  test('P2-26 WebAssembly.instantiate 失败 → 回退旧 GLB 并 ready', async ({ page }) => {
    await page.addInitScript(() => {
      window.__unhandled = 0; window.__instCalls = 0;
      addEventListener('unhandledrejection', () => { window.__unhandled++; });
      try {
        Object.defineProperty(window, 'WebAssembly', {
          configurable: true,
          value: { ...WebAssembly, instantiate: () => { window.__instCalls++; return Promise.reject(new Error('wasm blocked')); } },
        });
      } catch (e) {}
    });
    await openViewer(page); await requireWebGL(page); await startViewer(page);
    await waitState(page, 'ready', 20_000);
    const reqs = glbRequests(page).map(u => u.split('/').pop().split('?')[0]);
    expect(reqs).toContain('mecha_hero_opt.glb');
    expect(reqs.some(u => /7ab8cf24/.test(u))).toBe(false);
    expect(await marks(page, 'xs:mecha:fallback')).toHaveLength(1);
    expect(await page.evaluate(() => window.__instCalls)).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.__unhandled)).toBe(0);
    expect(diag(page).pageErrors).toEqual([]);
  });

  test('P2-27 恢复路径：decoder 失败回退 → 放行重试 → onNoFallback 恢复新 GLB', async ({ page }) => {
    let ok = false;
    await page.route('**/meshopt_decoder.module.js*', route => ok ? route.continue() : route.abort());
    await page.route(/\/space\/mecha\/mecha_hero_opt\.glb(\?|$)/, route => ok ? route.continue() : route.abort('failed'));
    await openViewer(page, { hook: { backoffMs: [10, 10], jitterMs: 0 } });
    await requireWebGL(page); await startViewer(page);
    await waitState(page, 'error', 20_000);
    expect(await page.evaluate(() => document.querySelector('#mecha').dataset.glbSrc)).toBe('./mecha_hero_opt.glb');
    expect(await marks(page, 'xs:mecha:fallback')).toHaveLength(1);
    ok = true;
    await page.locator('[data-role=load]').click();
    await waitState(page, 'ready', 20_000);
    const ds = await page.evaluate(() => { const d = document.querySelector('#mecha').dataset; return { src: d.glbSrc, bytes: d.glbBytes, orig: d.glbSrcOrig }; });
    expect(ds.src).toBe('./mecha_hero_opt.7ab8cf24.glb');
    expect(ds.bytes).toBe('667960');
    expect(ds.orig).toBeUndefined();
    expect(diag(page).pageErrors).toEqual([]);
  });

  // ---- R5 #2：preflight 超时 → 回退旧 GLB；超时后迟到的 resolve 不得写 meshoptMod ----

  test('P2-28 preflight 超时 → 回退旧 GLB 并 ready', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'preflight 超时用例走 chromium（时序敏感，webkit 软件 WebGL 不稳）');
    await page.addInitScript(() => {
      window.__unhandled = 0;
      addEventListener('unhandledrejection', () => { window.__unhandled++; });
      window.__XS_PREFLIGHT_TIMEOUT__ = 300;
    });
    await page.route('**/meshopt_decoder.module.js*', async route => {
      await new Promise(r => setTimeout(r, 1500));
      await route.continue();
    });
    await openViewer(page); await requireWebGL(page); await startViewer(page);
    await waitState(page, 'ready', 20_000);
    const reqs = glbRequests(page).map(u => u.split('/').pop().split('?')[0]);
    expect(reqs).toContain('mecha_hero_opt.glb');
    expect(reqs.some(u => /7ab8cf24/.test(u))).toBe(false);
    const ds = await page.evaluate(() => { const d = document.querySelector('#mecha').dataset; return { src: d.glbSrc, bytes: d.glbBytes }; });
    expect(ds.src).toBe('./mecha_hero_opt.glb');
    expect(ds.bytes).toBe('1475188');
    expect(await marks(page, 'xs:mecha:fallback')).toHaveLength(1);
    expect((await states(page)).slice(-1)).toEqual(['ready']);
    expect(await page.evaluate(() => window.__unhandled)).toBe(0);
    expect(diag(page).pageErrors).toEqual([]);
  });

  test('P2-29 超时后迟到的 resolve 不得写 meshoptMod', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'preflight 超时用例走 chromium（时序敏感，webkit 软件 WebGL 不稳）');
    await page.addInitScript(() => {
      window.__unhandled = 0;
      addEventListener('unhandledrejection', () => { window.__unhandled++; });
    });
    let late = false;
    await page.route('**/meshopt_decoder.module.js*', async route => {
      await new Promise(r => setTimeout(r, 1500));
      await route.continue();
      late = true;
    });
    await openViewer(page, { hook: { preflightTimeoutMs: 300, restoreTimeoutMs: 100 } });
    await requireWebGL(page); await startViewer(page);
    await waitState(page, 'ready', 20_000);
    expect(await page.evaluate(() => document.querySelector('#mecha').dataset.glbSrc)).toBe('./mecha_hero_opt.glb');
    await expect.poll(() => late, { timeout: 5000 }).toBe(true);   // 等超时后迟到的 meshopt 模块 resolve 落地
    await page.waitForTimeout(300);
    const after = await page.evaluate(() => { const d = document.querySelector('#mecha').dataset; return { src: d.glbSrc, bytes: d.glbBytes, state: d.state }; });
    expect(after).toEqual({ src: './mecha_hero_opt.glb', bytes: '1475188', state: 'ready' });   // 迟到结果不得改写状态
    expect((await states(page)).filter(s => s === 'ready')).toHaveLength(1);
    expect(await marks(page, 'xs:mecha:fallback')).toHaveLength(1);
    // 再触一次重建（lost → 恢复按钮 → rebuild）：重新走 preflight，不被迟到结果污染
    await page.evaluate(() => window.__XS_MECHA_TEST__.lose());
    await waitState(page, 'lost', 5_000);
    const restore = page.locator('[data-role=restore]');
    await expect(restore).toBeEnabled({ timeout: 5_000 });
    await restore.click();
    await waitState(page, 'ready', 20_000);
    const ds2 = await page.evaluate(() => { const d = document.querySelector('#mecha').dataset; return { src: d.glbSrc, bytes: d.glbBytes, orig: d.glbSrcOrig }; });
    expect(ds2.src).toBe('./mecha_hero_opt.7ab8cf24.glb');
    expect(ds2.bytes).toBe('667960');
    expect(ds2.orig).toBeUndefined();
    expect(await page.evaluate(() => window.__unhandled)).toBe(0);
    expect(diag(page).pageErrors).toEqual([]);
  });

  // ---- R5 #1：解码阶段失败 → 粘性 forceFallback ----

  const STUB_DECODER =
`export const MeshoptDecoder = {
  ready: Promise.resolve(), supported: true,
  decodeVertexBuffer(){}, decodeIndexBuffer(){}, decodeIndexSequence(){},
  decodeGltfBuffer(){ throw new RangeError('meshopt decode OOM (stub)'); },
  decodeGltfBufferAsync(){ return Promise.reject(new RangeError('meshopt decode OOM (stub)')); }
};`;
  function stubDecoderOnce(page, n) {
    let calls = 0;
    return page.route('**/meshopt_decoder.module.js*', async route => {
      if (calls++ < n) await route.fulfill({ contentType: 'text/javascript', body: STUB_DECODER });
      else await route.continue();
    });
  }
  function countRequests(page, re) {
    return diag(page).requests.filter(u => re.test(u)).length;
  }

  test('P2-30 decode 阶段失败 → 粘性回退旧 GLB 并 ready', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', '解码桩用例走 chromium（时序敏感，webkit 软件 WebGL 不稳）');
    await page.addInitScript(() => { window.__unhandled = 0; addEventListener('unhandledrejection', () => { window.__unhandled++; }); });
    await stubDecoderOnce(page, 1);
    await openViewer(page); await requireWebGL(page); await startViewer(page);
    await waitState(page, 'ready', 20_000);
    const ds = await page.evaluate(() => { const d = document.querySelector('#mecha').dataset; return { src: d.glbSrc, bytes: d.glbBytes }; });
    expect(ds.src).toBe('./mecha_hero_opt.glb');
    expect(ds.bytes).toBe('1475188');
    expect(await marks(page, 'xs:mecha:fallback-sticky')).toHaveLength(1);
    const ff = await page.evaluate(() => { const T = window.__XS_MECHA_TEST__; return { v: !!T.forceFallback, reason: T.forceFallbackReason || '' }; });
    expect(ff.v).toBe(true);
    expect(/meshopt/i.test(ff.reason)).toBe(true);
    expect((await states(page)).slice(-1)).toEqual(['ready']);
    expect(await page.evaluate(() => window.__unhandled)).toBe(0);
    expect(diag(page).pageErrors).toEqual([]);
  });

  test('P2-31 粘性生效：同页重建不再请求 meshopt（直接旧 GLB）', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', '解码桩用例走 chromium');
    await page.addInitScript(() => { window.__unhandled = 0; addEventListener('unhandledrejection', () => { window.__unhandled++; }); });
    await stubDecoderOnce(page, 1);
    await openViewer(page, { hook: { restoreTimeoutMs: 100 } }); await requireWebGL(page); await startViewer(page);
    await waitState(page, 'ready', 20_000);
    expect(await page.evaluate(() => document.querySelector('#mecha').dataset.glbSrc)).toBe('./mecha_hero_opt.glb');
    const decoderCallsAfterFirst = countRequests(page, /meshopt_decoder/);
    // 同页重建（lost → restore → rebuild 走新 boot/preflight）：粘性短路，不再拉 meshopt decoder
    await page.evaluate(() => window.__XS_MECHA_TEST__.lose());
    await waitState(page, 'lost', 5_000);
    const restore = page.locator('[data-role=restore]');
    await expect(restore).toBeEnabled({ timeout: 5_000 });
    await restore.click();
    await waitState(page, 'ready', 20_000);
    expect(await page.evaluate(() => document.querySelector('#mecha').dataset.glbSrc)).toBe('./mecha_hero_opt.glb');
    expect(countRequests(page, /meshopt_decoder/)).toBe(decoderCallsAfterFirst);   // 不再请求
    expect((await states(page)).filter(s => s === 'ready')).toHaveLength(2);
    expect(await marks(page, 'xs:mecha:fallback-sticky')).toHaveLength(1);          // 粘性只置一次
    expect(diag(page).pageErrors).toEqual([]);
  });

  test('P2-32 粘性只在内存：整页刷新后恢复 meshopt（新 GLB）', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', '解码桩用例走 chromium');
    await page.addInitScript(() => { window.__unhandled = 0; addEventListener('unhandledrejection', () => { window.__unhandled++; }); });
    await stubDecoderOnce(page, 1);
    await openViewer(page); await requireWebGL(page); await startViewer(page);
    await waitState(page, 'ready', 20_000);
    expect(await page.evaluate(() => window.__XS_MECHA_TEST__.forceFallback)).toBe(true);
    // 整页刷新：粘性是内存变量 → 自动清除；桩只拦第一次，刷新后走真模块
    await page.reload({ waitUntil: 'load' });
    await expect(page.locator('[data-role=load]')).toBeVisible();
    await requireWebGL(page); await startViewer(page);
    await waitState(page, 'ready', 20_000);
    const ds = await page.evaluate(() => { const d = document.querySelector('#mecha').dataset; return { src: d.glbSrc, bytes: d.glbBytes }; });
    expect(ds.src).toBe('./mecha_hero_opt.7ab8cf24.glb');
    expect(ds.bytes).toBe('667960');
    const ff = await page.evaluate(() => { const T = window.__XS_MECHA_TEST__; return { v: !!T.forceFallback, reason: T.forceFallbackReason || '' }; });
    expect(ff.v).toBe(false);
    expect(ff.reason).toBe('');
    expect(await page.evaluate(() => window.__unhandled)).toBe(0);
    expect(diag(page).pageErrors).toEqual([]);
  });

  test('P2-33 Malformed buffer data 不置粘性、不自动重来（进入 error）', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', '解码桩用例走 chromium');
    await page.addInitScript(() => { window.__unhandled = 0; addEventListener('unhandledrejection', () => { window.__unhandled++; }); });
    let calls = 0;
    await page.route('**/meshopt_decoder.module.js*', async route => {
      if (calls++ < 1) await route.fulfill({ contentType: 'text/javascript', body:
`export const MeshoptDecoder = { ready: Promise.resolve(), supported: true,
  decodeVertexBuffer(){}, decodeIndexBuffer(){}, decodeIndexSequence(){},
  decodeGltfBuffer(){ throw new Error('Malformed buffer data'); },
  decodeGltfBufferAsync(){ return Promise.reject(new Error('Malformed buffer data')); } };` });
      else await route.continue();
    });
    await openViewer(page); await requireWebGL(page); await startViewer(page);
    await waitState(page, 'error', 30_000);
    expect(await page.evaluate(() => window.__XS_MECHA_TEST__.forceFallback)).toBeFalsy();
    expect(await marks(page, 'xs:mecha:fallback-sticky')).toHaveLength(0);
    expect((await states(page)).filter(s => s === 'probing')).toHaveLength(1);   // 没自动重来
    expect(diag(page).pageErrors).toEqual([]);
  });

  test('P2-34 真实 WebAssembly.RuntimeError 判为粘性（e.name=RuntimeError）', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', '解码桩用例走 chromium');
    await page.addInitScript(() => { window.__unhandled = 0; addEventListener('unhandledrejection', () => { window.__unhandled++; }); });
    await page.route('**/meshopt_decoder.module.js*', async route => {
      await route.fulfill({ contentType: 'text/javascript', body:
`export const MeshoptDecoder = { ready: Promise.resolve(), supported: true,
  decodeVertexBuffer(){}, decodeIndexBuffer(){}, decodeIndexSequence(){},
  decodeGltfBuffer(){ throw new WebAssembly.RuntimeError('unreachable'); },
  decodeGltfBufferAsync(){ return Promise.reject(new WebAssembly.RuntimeError('unreachable')); } };` });
    });
    await openViewer(page); await requireWebGL(page); await startViewer(page);
    await waitState(page, 'ready', 20_000);
    expect(await page.evaluate(() => document.querySelector('#mecha').dataset.glbSrc)).toBe('./mecha_hero_opt.glb');
    expect(await marks(page, 'xs:mecha:fallback-sticky')).toHaveLength(1);
    expect(await page.evaluate(() => window.__XS_MECHA_TEST__.forceFallback)).toBe(true);
    expect(diag(page).pageErrors).toEqual([]);
  });

  test('P2-35 粘性自动重来只 1 次：fallback 再失败 → 直接 error，不再循环', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', '解码桩用例走 chromium');
    await page.addInitScript(() => { window.__unhandled = 0; addEventListener('unhandledrejection', () => { window.__unhandled++; }); });
    await stubDecoderOnce(page, 1);
    await page.route('**/mecha_hero_opt.glb*', route => route.fulfill({ contentType: 'model/gltf-binary', body: 'not-a-glb' }));
    await openViewer(page); await requireWebGL(page); await startViewer(page);
    await waitState(page, 'error', 30_000);
    expect(await marks(page, 'xs:mecha:fallback-sticky')).toHaveLength(1);
    expect((await states(page)).filter(s => s === 'probing')).toHaveLength(2);   // 初次 + 自动重来 1 次
    expect(await page.evaluate(() => !!window.__XS_MECHA_TEST__.forceFallback)).toBe(true);
    expect(diag(page).pageErrors).toEqual([]);
  });

  // ---- v2 补丁 B1–B4 验收 ----

  test('P2-18 B1 模型级 unmountModel：emissiveMats 清零 / modelAdded=false / reactor 已放行', async ({ page }) => {
    await openViewer(page); await requireWebGL(page); await startViewer(page);
    await waitState(page, 'ready');
    const before = await page.evaluate(() => ({
      mounts: window.__XS_MECHA_TEST__.mounts,
      em: window.__viewer.emissiveMats.length,
      added: window.__viewer.modelAdded,
      mounted: !!window.__viewer.mounted,
      glow: !!window.__viewer.reactorGlow,
      disc: !!window.__viewer.reactorDisc,
    }));
    expect(before.mounts).toBe(1);
    expect(before.em).toBeGreaterThan(0);
    expect(before.added).toBe(true);
    expect(before.mounted).toBe(true);
    expect(before.glow).toBe(true);
    expect(before.disc).toBe(true);
    await page.evaluate(() => window.__viewer.unmountModel());
    const after = await page.evaluate(() => ({
      em: window.__viewer.emissiveMats.length,
      added: window.__viewer.modelAdded,
      mounted: window.__viewer.mounted,
      glow: window.__viewer.reactorGlow,
      disc: window.__viewer.reactorDisc,
      model: window.__viewer.model,
      unmounts: window.__XS_MECHA_TEST__.unmounts,
    }));
    expect(after.em).toBe(0);
    expect(after.added).toBe(false);
    expect(after.mounted).toBeNull();
    expect(after.glow).toBeNull();
    expect(after.disc).toBeNull();
    expect(after.model).toBeNull();
    expect(after.unmounts).toBeGreaterThanOrEqual(1);
  });

  test('P2-19 B2 fetchOnce 使用 cache: reload', async ({ page }) => {
    const res = await page.request.get('/space/shared/viewer-boot.js');
    expect(res.ok()).toBe(true);
    const text = await res.text();
    expect(text).toMatch(/fetch\(url,\s*\{\s*cache:\s*'reload'/);
    expect(text).toContain("cache: 'reload'");
  });

  test('P2-20 B3 Retry-After HTTP-date 按差值等待', async ({ page }) => {
    let n = 0;
    await page.route(RE_GLB, route => {
      if (n++ === 0) {
        const at = new Date(Date.now() + 2000).toUTCString();
        return route.fulfill({ status: 429, headers: { 'Retry-After': at } });
      }
      return route.continue();
    });
    await openViewer(page, { hook: { jitterMs: 0 } });
    await requireWebGL(page);
    const t0 = Date.now();
    await startViewer(page); await waitState(page, 'ready', 15_000);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(1000);
    expect((await marks(page, 'xs:mecha:retry'))[0].detail).toEqual({ n: 1, reason: 'http-429' });
  });

  test('P2-21 B3 Retry-After 上限 retryAfterCapMs', async ({ page }) => {
    let n = 0;
    await page.route(RE_GLB, route => (n++ === 0
      ? route.fulfill({ status: 429, headers: { 'Retry-After': '999' } })
      : route.continue()));
    await openViewer(page, { hook: { jitterMs: 0, retryAfterCapMs: 50 } });
    await requireWebGL(page);
    const times = [];
    page.on('request', request => { if (RE_GLB.test(request.url())) times.push(Date.now()); });
    await startViewer(page); await waitState(page, 'ready', 15_000);
    expect(times).toHaveLength(2);
    expect(times[1] - times[0]).toBeLessThan(5000);
  });

  test('P2-22 B4 三阶段 context 丢失：downloading → 恢复 ready', async ({ page }) => {
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await page.route(RE_GLB, async route => { await gate; await route.continue(); });
    await openViewer(page); await requireWebGL(page); await startViewer(page);
    await waitState(page, 'downloading');
    await page.evaluate(() => window.__XS_MECHA_TEST__.lose());
    await waitState(page, 'lost');
    await page.evaluate(() => window.__XS_MECHA_TEST__.restore());
    await waitState(page, 'downloading', 5_000);
    release();
    await waitState(page, 'ready', 15_000);
    expect(await page.evaluate(() => window.__XS_MECHA_TEST__.mounts)).toBe(1);
    expect(diag(page).pageErrors).toEqual([]);
  });

  test('P2-23 B4 三阶段 context 丢失：rendering → 恢复 ready', async ({ page }) => {
    await openViewer(page);
    await requireWebGL(page);
    await page.evaluate(() => {
      window.__renderLost = false;
      window.__hideVis = () => { Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); };
      window.__showVis = () => { Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' }); document.dispatchEvent(new Event('visibilitychange')); };
      const root = document.querySelector('#mecha');
      new MutationObserver(() => {
        if (window.__renderLost) return;
        if (root.dataset.state === 'rendering') {
          window.__renderLost = true;
          window.__hideVis();          // 先让 loop.sync() 停下 rAF，避免 context 已丢失还在渲染
          window.__XS_MECHA_TEST__.lose();
        }
      }).observe(root, { attributes: true, attributeFilter: ['data-state'] });
    });
    await startViewer(page);
    await waitState(page, 'lost', 15_000);
    expect(await page.evaluate(() => window.__renderLost)).toBe(true);
    await page.evaluate(() => window.__XS_MECHA_TEST__.restore());
    await page.evaluate(() => window.__showVis());
    await waitState(page, 'ready', 15_000);
    expect(await page.evaluate(() => window.__XS_MECHA_TEST__.mounts)).toBe(1);
    expect(diag(page).pageErrors).toEqual([]);
  });
});
