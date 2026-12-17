import { test, expect } from '@playwright/test';

const VIEWER = '/space/mecha/viewer.html';
const RE_GLB = /\.glb(\?|$)/;
const RE_VENDOR = /\/space\/vendor\/three\/r187\//;

// 8 个根文件 = viewer.html 的 modulepreload 清单；其余 6 个 addon 是模块图里的依赖，不列在这里。
const ROOT_VENDOR_FILES = [
  '/space/vendor/three/r187/build/three.module.js',
  '/space/vendor/three/r187/build/three.core.js',
  '/space/vendor/three/r187/addons/controls/OrbitControls.js',
  '/space/vendor/three/r187/addons/loaders/GLTFLoader.js',
  '/space/vendor/three/r187/addons/postprocessing/EffectComposer.js',
  '/space/vendor/three/r187/addons/postprocessing/RenderPass.js',
  '/space/vendor/three/r187/addons/postprocessing/UnrealBloomPass.js',
  '/space/vendor/three/r187/addons/postprocessing/OutputPass.js',
];

const diagnostics = new WeakMap();

test.use({ serviceWorkers: 'block' });
test.setTimeout(180_000);

test.beforeEach(async ({ page }) => {
  const data = { requests: [], pageErrors: [], consoleText: [], consoleErrors: [] };
  diagnostics.set(page, data);
  page.on('request', request => data.requests.push({
    url: request.url(), method: request.method(), resourceType: request.resourceType(),
  }));
  page.on('pageerror', error => data.pageErrors.push(error.message));
  page.on('console', message => {
    data.consoleText.push(message.text());
    if (message.type() === 'error') data.consoleErrors.push(message.text());
  });
});

function diag(page) {
  return diagnostics.get(page);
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
  await page.locator('[data-role=load]').evaluate(button => button.click());
}

async function waitState(page, state, timeout = 60_000) {
  await expect(page.locator('#mecha')).toHaveAttribute('data-state', state, { timeout });
}

async function states(page) {
  return page.evaluate(() => window.__XS_MECHA_TEST__.states);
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

function vendorRequests(page) {
  return diag(page).requests.filter(request => RE_VENDOR.test(request.url));
}

function glbRequests(page) {
  return diag(page).requests.filter(request => RE_GLB.test(request.url));
}

async function assertEngineLoadError(page) {
  await waitState(page, 'error');
  await expect(page.locator('#mecha')).toHaveAttribute('data-reason', 'engine-load');
  await expect(page.locator('[data-role=load-label]')).toHaveText('重试');
}

test.describe('T206 R3 three r187 ESM 切换', () => {
  test('R3-01 首帧截图基线', async ({ page }) => {
    // 固定 Math.random 让雨点初始分布可复现；停 rAF 后截图（配合固定机位）。
    await page.addInitScript(() => {
      let seed = 20261217;
      Math.random = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
    });
    await openViewer(page);
    await requireWebGL(page);
    await startViewer(page);
    await waitState(page, 'ready');

    expect(await states(page)).toEqual(['probing', 'engine', 'downloading', 'parsing', 'rendering', 'ready']);
    expect(diag(page).pageErrors).toEqual([]);
    expect(diag(page).consoleErrors).toEqual([]);

    await page.evaluate(() => { document.getElementById('btnFront').click(); });  // 固定正面机位（autoRotate=false）
    await page.waitForTimeout(1000);
    await page.evaluate(() => { window.requestAnimationFrame = () => 0; });      // 停渲染循环，去掉时序抖动
    await page.waitForTimeout(200);
    await expect(page).toHaveScreenshot('r187-first-frame.png', { maxDiffPixelRatio: 0.05 });
  });

  test('R3-02 module 404 兜底', async ({ page }) => {
    const handler = route => route.fulfill({ status: 404, contentType: 'text/html', body: '<h1>404</h1>' });
    await page.route(/\/space\/vendor\/three\/r187\/build\/three\.module\.js(\?|$)/, handler);
    await openViewer(page);
    await requireWebGL(page);
    await startViewer(page);

    await assertEngineLoadError(page);
    await page.unroute(/\/space\/vendor\/three\/r187\/build\/three\.module\.js(\?|$)/, handler);
    await startViewer(page);
    await waitState(page, 'ready');
    expect(await states(page)).toContain('ready');
  });

  test('R3-03 MIME 错兜底', async ({ page }) => {
    const handler = route => route.fulfill({
      status: 200, contentType: 'text/plain', body: 'this is not javascript',
    });
    await page.route(/\/space\/vendor\/three\/r187\/build\/three\.module\.js(\?|$)/, handler);
    await openViewer(page);
    await requireWebGL(page);
    await startViewer(page);

    await assertEngineLoadError(page);
    await page.unroute(/\/space\/vendor\/three\/r187\/build\/three\.module\.js(\?|$)/, handler);
    await startViewer(page);
    await waitState(page, 'ready');
    expect(await states(page)).toContain('ready');
  });

  test('R3-04 语法错兜底（首个 addon 文件）', async ({ page }) => {
    // 说明：three.module.js 的语法错会让该 URL 在浏览器 module map 里留下失败记录，
    // 依赖它的 addon 之后永远无法重新 import；主模块 404/MIME 已由 HEAD 预检拦住（R3-02/03）。
    // 语法错用首个 addon（OrbitControls.js）验证：?r=<attempt> 可重试成功。
    let hits = 0;
    const handler = route => {
      hits += 1;
      if (hits === 1) return route.fulfill({ status: 200, contentType: 'application/javascript', body: 'const = ;' });
      return route.continue();
    };
    await page.route(/\/space\/vendor\/three\/r187\/addons\/controls\/OrbitControls\.js(\?|$)/, handler);
    await openViewer(page);
    await requireWebGL(page);
    await startViewer(page);

    await assertEngineLoadError(page);
    await startViewer(page);
    await waitState(page, 'ready');
    expect(await states(page)).toContain('ready');
  });

  test('R3-05 prefetch 时序', async ({ page }) => {
    await openViewer(page);
    await requireWebGL(page);

    expect(vendorRequests(page)).toEqual([]);           // hover 前 0 个 vendor 请求
    expect(await states(page)).toEqual([]);
    await expect(page.locator('#mecha')).toHaveAttribute('data-state', 'idle');

    await page.locator('[data-role=load]').hover();

    // modulepreload 的 8 个根文件请求都应出现（link rel=modulepreload 走 fetch，不执行）
    await expect.poll(() => {
      const paths = new Set(vendorRequests(page).filter(r => r.method === 'GET').map(r => new URL(r.url).pathname));
      return ROOT_VENDOR_FILES.filter(file => paths.has(file)).length;
    }, { timeout: 20_000 }).toBe(ROOT_VENDOR_FILES.length);

    const links = await page.evaluate(() => [...document.querySelectorAll('link[rel=modulepreload]')]
      .map(link => new URL(link.href).pathname));
    expect(links.sort()).toEqual([...ROOT_VENDOR_FILES].sort());

    // 仍不执行脚本：状态未动、没有 GLB 请求、__viewer 未创建
    expect(await states(page)).toEqual([]);
    await expect(page.locator('#mecha')).toHaveAttribute('data-state', 'idle');
    expect(glbRequests(page)).toEqual([]);
    expect(await page.evaluate(() => typeof window.__viewer)).toBe('undefined');
  });

  test('R3-06 单实例', async ({ page }) => {
    await openViewer(page);
    await requireWebGL(page);
    await startViewer(page);
    await waitState(page, 'ready');
    await page.waitForTimeout(500);

    const text = diag(page).consoleText.join('\n');
    expect(text).not.toContain('Multiple instances of Three.js');
    expect(await page.evaluate(() => window.__THREE__)).toBe('187');
    expect(diag(page).pageErrors).toEqual([]);
    expect(diag(page).consoleErrors).toEqual([]);
  });

  test('R3-07 未点击零请求', async ({ page }) => {
    await openViewer(page);
    await page.waitForTimeout(500);

    expect(vendorRequests(page)).toEqual([]);
    expect(glbRequests(page)).toEqual([]);
    expect(await states(page)).toEqual([]);
    await expect(page.locator('#mecha')).toHaveAttribute('data-state', 'idle');
  });
});
