import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const VIEWER = '/space/mecha/viewer.html';
const RE_GLB = /\.glb(\?|$)/;
const RE_ENGINE = /three\.(?:module|core)\.js|GLTFLoader|OrbitControls/;
const RE_ENGINE_FILE = /\/space\/vendor\/three\/r187\/.+\.js(?:\?|$)/;
const diagnostics = new WeakMap();

test.use({ serviceWorkers: 'block' });
test.setTimeout(180_000);

test.beforeEach(async ({ page }) => {
  const data = { requests: [], pageErrors: [], consoleErrors: [] };
  diagnostics.set(page, data);
  // HEAD 是 R3 主模块预检（只取状态/Content-Type，不下载正文），不计入「引擎下载次数」断言。
  page.on('request', request => { if (request.method() !== 'HEAD') data.requests.push(request.url()); });
  page.on('pageerror', error => data.pageErrors.push(error.message));
  page.on('console', message => {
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
  // evaluate click：不经过 pointer hover，避免 prefetch（modulepreload）干扰「未加载引擎」类断言；
  // 真实 pointer 的 prefetch 路径由 mecha-r3.spec.mjs 的 R3-05 单独覆盖。
  await page.locator('[data-role=load]').evaluate(button => button.click());
}

async function waitState(page, state, timeout = 60_000) {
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

async function blockAllWebGL(page) {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (/^(webgl2?|experimental-webgl)$/.test(type)) return null;
      return original.call(this, type, ...args);
    };
  });
}

async function expectUnsupportedUI(page, reason) {
  const root = page.locator('#mecha');
  await expect(root).toHaveAttribute('data-state', 'unsupported', { timeout: 2_000 });
  await expect(root).toHaveAttribute('data-reason', reason);
  await expect(page.locator('.mecha-poster')).toBeVisible();
  await expect(page.locator('[data-role=load]')).toBeHidden();
  await expect(page.locator('[data-role=canvas]')).toBeHidden();
  const fallback = page.locator('[data-role=fallback]');
  await expect(fallback).toBeVisible();
  await expect(fallback.locator('a')).toHaveAttribute('href', /gz01-poster-1920\.webp$/);
  await expect(page.locator('[data-role=status]')).toContainText('无法运行 3D 预览');
  expect(await page.evaluate(() => document.activeElement === document.querySelector('[data-role=fallback]'))).toBe(true);
}

function expectNoEngineOrGLB(page) {
  const { requests } = diag(page);
  expect(requests.filter(url => RE_GLB.test(url))).toEqual([]);
  expect(requests.filter(url => RE_ENGINE.test(url))).toEqual([]);
}

function expectNoRepeatedEngineRequests(page) {
  const counts = new Map();
  for (const url of diag(page).requests.filter(url => RE_ENGINE_FILE.test(url))) {
    const path = new URL(url).pathname;
    counts.set(path, (counts.get(path) || 0) + 1);
  }
  expect([...counts.values()].every(count => count === 1)).toBe(true);
}

function engineRequestCount(page, filename) {
  return diag(page).requests.filter(url => new URL(url).pathname.endsWith(`/${filename}`)).length;
}

test.describe('T206 P0-1 mecha viewer', () => {
  test('A1 完全没有 WebGL', { tag: '@critical' }, async ({ page }) => {
    await blockAllWebGL(page);
    await openViewer(page);
    await startViewer(page);

    await expectUnsupportedUI(page, 'no-context');
    await expect(page.locator('#mecha')).toHaveAttribute('data-webgl', '0');
    expectNoEngineOrGLB(page);
    const unsupported = await marks(page, 'xs:mecha:unsupported');
    expect(unsupported).toHaveLength(1);
    expect(unsupported[0].detail).toEqual({ reason: 'no-context' });
    expect(await marks(page, 'xs:mecha:glb-start')).toEqual([]);
    expect(diag(page).pageErrors).toEqual([]);
    expect(diag(page).consoleErrors).toEqual([]);
  });

  test('A2 贴图尺寸太小', async ({ page }) => {
    await page.addInitScript(() => {
      for (const name of ['WebGLRenderingContext', 'WebGL2RenderingContext']) {
        const Context = window[name];
        if (!Context) continue;
        const original = Context.prototype.getParameter;
        Context.prototype.getParameter = function (parameter) {
          if (parameter === this.MAX_TEXTURE_SIZE || parameter === 0x0D33) return 1024;
          return original.call(this, parameter);
        };
      }
    });
    await openViewer(page);
    await requireWebGL(page);
    await startViewer(page);

    await expectUnsupportedUI(page, 'small-texture');
    await expect(page.locator('#mecha')).toHaveAttribute('data-webgl', '0');
    expectNoEngineOrGLB(page);
    const unsupported = await marks(page, 'xs:mecha:unsupported');
    expect(unsupported).toHaveLength(1);
    expect(unsupported[0].detail).toEqual({ reason: 'small-texture' });
    expect(await marks(page, 'xs:mecha:glb-start')).toEqual([]);
    expect(diag(page).pageErrors).toEqual([]);
    expect(diag(page).consoleErrors).toEqual([]);
  });

  test('A3 探测通过但 renderer 创建失败', async ({ page }) => {
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        if (this.isConnected && /^(webgl2?|experimental-webgl)$/.test(type)) return null;
        return original.call(this, type, ...args);
      };
    });
    await openViewer(page);
    await requireWebGL(page);
    await startViewer(page);

    await waitState(page, 'unsupported');
    await expect(page.locator('#mecha')).toHaveAttribute('data-reason', 'webgl-init');
    expect(diag(page).requests.filter(url => RE_GLB.test(url))).toEqual([]);
    expectNoRepeatedEngineRequests(page);
    expect(diag(page).pageErrors).toEqual([]);
    expect(diag(page).consoleErrors).toEqual(['THREE.WebGLRenderer: THREE.WebGLRenderer: Error creating WebGL context.']);
  });

  test('A4 探测时直接抛错', async ({ page }) => {
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        if (/^(webgl2?|experimental-webgl)$/.test(type)) throw new Error('test-probe-error');
        return original.call(this, type, ...args);
      };
    });
    await openViewer(page);
    await startViewer(page);

    await expectUnsupportedUI(page, 'probe-error');
    expectNoEngineOrGLB(page);
    expect(diag(page).pageErrors).toEqual([]);
    expect(diag(page).consoleErrors).toEqual([]);
  });

  test('A5 只支持 WebGL 1', async ({ page }) => {
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        if (type === 'webgl2') return null;
        return original.call(this, type, ...args);
      };
    });
    await openViewer(page);
    await requireWebGL(page);
    await startViewer(page);

    await expectUnsupportedUI(page, 'no-context');
    await expect(page.locator('#mecha')).toHaveAttribute('data-webgl', '0');
    expect(await states(page)).toEqual(['probing', 'unsupported']);
    expectNoEngineOrGLB(page);
    expect(diag(page).pageErrors).toEqual([]);
  });

  test('A6 probeWebGL 的 requireV2 行为', async ({ page }) => {
    await openViewer(page);
    const result = await page.evaluate(async () => {
      const { probeWebGL } = await import('/space/shared/viewer-boot.js');
      const baseline = document.createElement('canvas');
      let gl = null;
      try { gl = baseline.getContext('webgl') || baseline.getContext('experimental-webgl'); } catch {}
      let usableWebGL1 = false;
      if (gl) {
        try { usableWebGL1 = (gl.getParameter(gl.MAX_TEXTURE_SIZE) | 0) >= 2048; } catch {}
        try { gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch {}
      }
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        if (type === 'webgl2') return null;
        return original.call(this, type, ...args);
      };
      try {
        return {
          usableWebGL1,
          required: probeWebGL({ requireV2: true }),
          optional: probeWebGL({ requireV2: false }),
        };
      } finally {
        HTMLCanvasElement.prototype.getContext = original;
      }
    });

    expect(result.required).toEqual({ ok: false, reason: 'no-context' });
    if (result.usableWebGL1) {
      expect(result.optional.ok).toBe(true);
      expect(result.optional.v).toBe(1);
    } else {
      expect(result.optional.ok).toBe(false);
    }
  });

  test.describe('禁用 JavaScript', () => {
    test.use({ javaScriptEnabled: false });

    test('A7 禁用 JS 时保留 poster 和介绍', async ({ page }) => {
      await openViewer(page, { waitForLoad: false });
      await expect(page.locator('.mecha-poster')).toBeVisible();
      await expect(page.locator('.cover-title')).toHaveText('天枢守门人 GZ-01');
      await expect(page.locator('#hud .sub')).toBeVisible();
      await expect(page.locator('[data-role=load]')).toBeHidden();
      await expect(page.locator('[data-role=canvas]')).toBeHidden();
      expectNoEngineOrGLB(page);
    });
  });

  test('A8 正常路径', { tag: '@critical' }, async ({ page }) => {
    await openViewer(page);
    await requireWebGL(page);
    await startViewer(page);

    await waitState(page, 'ready');
    expect(await states(page)).toEqual(['probing', 'engine', 'downloading', 'parsing', 'rendering', 'ready']);
    expect(await marks(page, 'xs:mecha:unsupported')).toEqual([]);
    await expect(page.locator('#mecha')).toHaveAttribute('data-loop', 'running');
    expect(diag(page).pageErrors).toEqual([]);
    expect(await marks(page, 'xs:mecha:first-frame')).toHaveLength(1);
  });

  test('A9 快速双击只启动一次', async ({ page }) => {
    await openViewer(page);
    await requireWebGL(page);
    await page.locator('[data-role=load]').evaluate(button => {
      button.click();
      button.click();
    });

    await waitState(page, 'ready');
    expect((await states(page)).filter(state => state === 'probing')).toHaveLength(1);
    expectNoRepeatedEngineRequests(page);
    expect(engineRequestCount(page, 'three.module.js')).toBe(1);
    expect(engineRequestCount(page, 'GLTFLoader.js')).toBe(1);
    expect(engineRequestCount(page, 'OrbitControls.js')).toBe(1);
    expect(diag(page).requests.filter(url => RE_GLB.test(url))).toHaveLength(1);
  });

  test('A10 context 丢失后自动恢复', async ({ page }) => {
    // restoreTimeoutMs 调大：r187 软件 WebGL 下整页并发跑时，5s 默认值可能在断言前就启用「恢复」按钮。
    await openViewer(page, { hook: { restoreTimeoutMs: 30_000 } });
    await requireWebGL(page);
    await startViewer(page);
    await waitState(page, 'ready');

    await page.evaluate(() => window.__XS_MECHA_TEST__.lose());
    await waitState(page, 'lost');
    await expect(page.locator('#mecha')).toHaveAttribute('data-loop', 'stopped');
    await expect(page.locator('[data-role=restore]')).toBeVisible();
    await expect(page.locator('[data-role=restore]')).toBeDisabled();
    const framesBeforeRestore = await frames(page);

    await page.evaluate(() => window.__XS_MECHA_TEST__.restore());
    await waitState(page, 'ready', 30_000);
    await expect(page.locator('#mecha')).toHaveAttribute('data-loop', 'running');
    // 规范写「1 秒内」，但 CI 的 chromium 用软件 WebGL 渲染时首帧可能 >1s（本机 chromium/webkit 均 <1s）。
    await expect.poll(() => frames(page), { timeout: 20_000 }).toBeGreaterThan(framesBeforeRestore);
    expect(diag(page).pageErrors).toEqual([]);
  });

  test('A11 context 不恢复时可手动重建', async ({ page }) => {
    await openViewer(page, { hook: { restoreTimeoutMs: 500 } });
    await requireWebGL(page);
    await startViewer(page);
    await waitState(page, 'ready');
    await page.evaluate(() => {
      window.__p01OriginalCanvas = document.querySelector('[data-role=canvas]');
      window.__XS_MECHA_TEST__.lose();
    });
    await waitState(page, 'lost');

    const restore = page.locator('[data-role=restore]');
    await expect(restore).toBeVisible();
    await expect(restore).toBeEnabled({ timeout: 2_000 });
    await expect(page.locator('[data-role=status]')).toContainText('点击');
    const beforeRetry = await states(page);
    await restore.click();
    await waitState(page, 'ready');

    expect((await states(page)).slice(beforeRetry.length)).toEqual(['engine', 'downloading', 'parsing', 'rendering', 'ready']);
    expect(await page.evaluate(() => window.__p01OriginalCanvas !== document.querySelector('[data-role=canvas]'))).toBe(true);
    await expect(page.locator('[data-role=canvas]')).toHaveCount(1);
    expect(diag(page).pageErrors).toEqual([]);
  });

  test('A12 页面隐藏时暂停渲染', async ({ page }) => {
    await openViewer(page);
    await requireWebGL(page);
    await startViewer(page);
    await waitState(page, 'ready');

    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(page.locator('#mecha')).toHaveAttribute('data-loop', 'paused');

    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(page.locator('#mecha')).toHaveAttribute('data-loop', 'running');
  });

  test('A13 unsupported 状态无严重 a11y 问题', async ({ page }) => {
    await blockAllWebGL(page);
    await openViewer(page);
    await startViewer(page);
    await expectUnsupportedUI(page, 'no-context');

    const result = await new AxeBuilder({ page }).analyze();
    expect(result.violations.filter(violation => ['critical', 'serious'].includes(violation.impact))).toEqual([]);
  });

  test('A14 引擎加载失败后重试', async ({ page }) => {
    let loaderRequests = 0;
    await page.route('**/space/vendor/three/r187/addons/loaders/GLTFLoader.js', route => {
      loaderRequests += 1;
      return loaderRequests === 1 ? route.abort() : route.continue();
    });
    await openViewer(page);
    await requireWebGL(page);
    await startViewer(page);

    await waitState(page, 'error');
    await expect(page.locator('#mecha')).toHaveAttribute('data-reason', 'engine-load');
    await expect(page.locator('[data-role=load-label]')).toHaveText('重试');
    await page.locator('[data-role=load]').evaluate(button => button.click());
    await waitState(page, 'ready');

    expect(engineRequestCount(page, 'three.module.js')).toBe(1);
    expect(engineRequestCount(page, 'GLTFLoader.js')).toBe(2);
  });

  test('A15 downloading 阶段丢失 context 后恢复原阶段', async ({ page }) => {
    let releaseGLB = () => {};
    const gate = new Promise(resolve => { releaseGLB = resolve; });
    await page.route(RE_GLB, async route => {
      await gate;
      await route.continue();
    });
    await openViewer(page);
    await requireWebGL(page);

    try {
      await startViewer(page);
      await waitState(page, 'downloading');
      await page.evaluate(() => window.__XS_MECHA_TEST__.lose());
      await waitState(page, 'lost');
      await expect(page.locator('#cover')).toHaveCSS('opacity', '1');
      await expect(page.locator('.mecha-poster')).toHaveCSS('opacity', '1');

      await page.evaluate(() => window.__XS_MECHA_TEST__.restore());
      await waitState(page, 'downloading');
      releaseGLB();
      await waitState(page, 'ready');
      expect((await states(page)).filter(state => state === 'ready')).toHaveLength(1);
      expect(diag(page).pageErrors).toEqual([]);
    } finally {
      releaseGLB();
    }
  });

  test('A16 从 run 错误重试且不重复挂监听', async ({ page }) => {
    await openViewer(page);
    await requireWebGL(page);
    await page.evaluate(() => {
      let armed = true;
      window.__p01OriginalCanvas = document.querySelector('[data-role=canvas]');
      window.__XS_MECHA_TEST__.engineHook = (THREE, mods) => {
        if (!armed) return;
        armed = false;
        const Original = mods[0].OrbitControls;
        THREE.OrbitControls = new Proxy(Original, {
          construct(target, args, newTarget) {
            throw new Error('test-run');
          }
        });
      };
    });
    await startViewer(page);

    await waitState(page, 'error');
    await expect(page.locator('#mecha')).toHaveAttribute('data-reason', 'run');
    await expect.poll(() => diag(page).pageErrors.length).toBe(1);
    expect(diag(page).pageErrors[0]).toContain('test-run');
    await page.locator('[data-role=load]').click();
    await waitState(page, 'ready');

    await expect(page.locator('[data-role=canvas]')).toHaveCount(1);
    expect(await page.evaluate(() => window.__p01OriginalCanvas !== document.querySelector('[data-role=canvas]'))).toBe(true);
    const beforeLost = await states(page);
    await page.evaluate(() => window.__XS_MECHA_TEST__.lose());
    await waitState(page, 'lost');
    expect(await states(page)).toEqual([...beforeLost, 'lost']);
    expect(diag(page).pageErrors).toHaveLength(1);
  });
});
