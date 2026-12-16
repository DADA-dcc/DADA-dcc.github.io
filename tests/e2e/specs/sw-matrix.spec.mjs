import { test, expect } from '@playwright/test';
import { resolveMatrix, readSwInfo, REPO_ROOT } from '../sw-matrix.mjs';

// SW 生命周期用例关闭 trace：Playwright tracing 会挂接 Service Worker target，
// 在 headless Chromium 下会与 skipWaiting/activate 产生时序竞争（实测约 50% 假失败）
test.use({ trace: 'off' });

const BASE = process.env.E2E_BASE_URL || 'http://127.0.0.1:4173';

// 已知的页面更新提示条选择器（页面端按 T191 方案实现 prompt 提示）
const PROMPT_UI = {
  '/space/': { container: '#swUpdate', refresh: '#swUpdate button:has-text("刷新页面")' },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function poll(fn, timeout = 10_000, interval = 200) {
  const start = Date.now();
  let last;
  while (Date.now() - start < timeout) {
    try {
      last = await fn();
      if (last) return last;
    } catch (e) {
      last = e.message;
    }
    await sleep(interval);
  }
  throw new Error(`poll timeout: ${JSON.stringify(last)}`);
}

async function resetServer(request) {
  const r = await request.post(`${BASE}/__e2e/reset`);
  expect(r.ok(), await r.text()).toBeTruthy();
}

async function setSw(request, swPath, version, mode) {
  const r = await request.post(`${BASE}/__e2e/sw`, { data: { path: swPath, version, mode } });
  expect(r.ok(), await r.text()).toBeTruthy();
}

async function getSwVersion(page, which, scope) {
  return page.evaluate(
    async ({ which, scope }) => {
      let worker = null;
      if (which === 'controller') worker = navigator.serviceWorker.controller;
      else {
        const reg = await navigator.serviceWorker.getRegistration(scope);
        worker = reg ? reg[which] : null;
      }
      if (!worker) return null;
      return new Promise((resolve) => {
        const ch = new MessageChannel();
        const timer = setTimeout(() => resolve(null), 3000);
        ch.port1.onmessage = (e) => {
          clearTimeout(timer);
          resolve(e.data);
        };
        worker.postMessage({ type: 'GET_VERSION' }, [ch.port2]);
      });
    },
    { which, scope }
  );
}

async function promptInfo(page, row) {
  const ui = PROMPT_UI[row.page];
  if (ui) {
    return page.evaluate((sel) => {
      const el = document.querySelector(sel);
      const visible = !!el && !el.hidden && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
      return { exists: !!el, visible, count: visible ? 1 : 0, text: el ? el.innerText : '' };
    }, ui.container);
  }
  return page.evaluate(() => {
    const cands = [
      ...document.querySelectorAll('[data-sw-update], .sw-update, #swUpdate, [role="status"], [role="alert"]'),
    ];
    const visible = cands.filter(
      (el) => el.getClientRects().length > 0 && !el.hidden && /新版本|更新|刷新/.test(el.innerText || '')
    );
    return {
      exists: cands.length > 0,
      visible: visible.length > 0,
      count: visible.length,
      text: visible.map((e) => e.innerText).join('\n'),
    };
  });
}

async function clickPromptRefresh(page, row) {
  const ui = PROMPT_UI[row.page];
  if (ui) {
    await page.click(ui.refresh);
    return;
  }
  const clicked = await page.evaluate(() => {
    const cands = [
      ...document.querySelectorAll('[data-sw-update], .sw-update, #swUpdate, [role="status"], [role="alert"]'),
    ].filter((el) => el.getClientRects().length > 0 && !el.hidden && /新版本|更新|刷新/.test(el.innerText || ''));
    const el = cands[0];
    if (!el) return false;
    const btn = [...el.querySelectorAll('button')].find((b) => /刷新|更新/.test(b.textContent || ''));
    if (!btn) return false;
    btn.click();
    return true;
  });
  expect(clicked, '未找到提示条上的刷新按钮').toBeTruthy();
}

test.describe('sw-matrix', { tag: '@sw' }, () => {
  test.describe.configure({ mode: 'default' });
  test.setTimeout(90_000);

  for (const row of resolveMatrix(REPO_ROOT)) {
    const info = readSwInfo(REPO_ROOT, row.sw);
    const legacy = !info.mode || !info.hasGetVersion;

    test(`${row.id}: ${row.from}(${row.fromMode}) -> ${row.to}(${row.toMode})`, async ({ browser, request }, testInfo) => {
      test.skip(
        legacy,
        `${row.sw} 尚未暴露 UPDATE_MODE / GET_VERSION（业务侧 sw.js 落地后自动启用；当前仍为旧版：${info.version}）`
      );
      testInfo.annotations.push({ type: 'sw-row', description: `${row.id} from=${row.from} to=${row.to}` });

      // 用独立 context：避免测试运行器默认 page fixture 对 Service Worker 生命周期的时序干扰
      const context = await browser.newContext();
      const page = await context.newPage();
      try {
        // 1. 重置全局服务器状态，设为 from 版本 + fromMode
        await resetServer(request);
        await setSw(request, row.sw, row.from, row.fromMode);

        // 2. 首次访问 → ready → reload 确保受控
        await page.goto(row.page, { waitUntil: 'load' });
        await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
        await page.reload({ waitUntil: 'load' });
        await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 20_000 });

        const ctrlPath = await page.evaluate(() => new URL(navigator.serviceWorker.controller.scriptURL).pathname);
        expect(ctrlPath).toBe(row.sw);
        const regScope = await page.evaluate(
          async (scope) => (await navigator.serviceWorker.getRegistration(scope))?.scope || null,
          row.scope
        );
        expect(new URL(regScope).pathname).toBe(row.scope);
        expect(await getSwVersion(page, 'controller', row.scope)).toEqual({ version: row.from, mode: row.fromMode });
        expect((await promptInfo(page, row)).visible, '首次安装不应出现更新提示条').toBeFalsy();

        // 3. 打标记，用于判断页面有没有被自动刷新
        await page.evaluate(() => {
          window.__e2e = Date.now();
        });

        // 4. 服务器设为 to 版本 + toMode → 页面触发 update()
        await setSw(request, row.sw, row.to, row.toMode);
        await page.evaluate(async (scope) => {
          const reg = await navigator.serviceWorker.getRegistration(scope);
          await reg.update();
        }, row.scope);

        // 5. 按 toMode 断言
        if (row.toMode === 'immediate') {
          const toState = await poll(async () => {
            const s = await getSwVersion(page, 'controller', row.scope);
            return s && s.version === row.to ? s : null;
          }, 10_000);
          expect(toState).toEqual({ version: row.to, mode: 'immediate' });

          await poll(
            () =>
              page.evaluate(async (scope) => {
                const reg = await navigator.serviceWorker.getRegistration(scope);
                return !!(reg && !reg.waiting);
              }, row.scope),
            10_000
          );

          // 提示条一直不出现，包括 1 秒过渡窗口
          await sleep(1200);
          expect((await promptInfo(page, row)).visible, 'immediate 模式不应出现提示条').toBeFalsy();

          // 没有自动刷新
          expect(await page.evaluate(() => window.__e2e || null)).not.toBeNull();

          // Cache Storage 只剩 to 对应的缓存
          const keys = await page.evaluate(() => caches.keys());
          expect(keys.some((k) => k.includes(row.to)), JSON.stringify(keys)).toBeTruthy();
          expect(keys.some((k) => k.includes(row.from)), JSON.stringify(keys)).toBeFalsy();

          // 再导航一次正常
          const resp = await page.goto(row.page, { waitUntil: 'load' });
          expect(resp && resp.status()).toBe(200);
          expect((await getSwVersion(page, 'controller', row.scope))?.version).toBe(row.to);
        } else {
          // prompt：新 SW 停在 waiting，controller 仍是 from
          await poll(
            () =>
              page.evaluate(async (scope) => {
                const reg = await navigator.serviceWorker.getRegistration(scope);
                return !!(reg && reg.waiting);
              }, row.scope),
            10_000
          );
          expect(await getSwVersion(page, 'waiting', row.scope)).toEqual({ version: row.to, mode: 'prompt' });
          expect(await getSwVersion(page, 'controller', row.scope)).toEqual({ version: row.from, mode: row.fromMode });
          expect(await page.evaluate(() => window.__e2e || null), '点击前不应自动刷新').not.toBeNull();

          const navs = [];
          page.on('framenavigated', (f) => {
            if (f === page.mainFrame()) navs.push(f.url());
          });

          const ui = PROMPT_UI[row.page];
          const detected = await promptInfo(page, row);
          if (ui || detected.exists) {
            await poll(async () => (await promptInfo(page, row)).visible, 5000);
            const prompt = await promptInfo(page, row);
            expect(prompt.count).toBe(1);
            expect(prompt.text).toMatch(/新版本|更新/);
            const navPromise = page.waitForNavigation({ waitUntil: 'load', timeout: 20_000 }).catch(() => null);
            await clickPromptRefresh(page, row);
            await navPromise;
          } else {
            // 过渡态：页面端尚未接入提示条时，直接向 waiting worker 发送 SKIP_WAITING 验证 SW 机制
            testInfo.annotations.push({ type: 'sw-note', description: 'page prompt UI not implemented; sent SKIP_WAITING directly' });
            const navPromise = page.waitForNavigation({ waitUntil: 'load', timeout: 20_000 }).catch(() => null);
            await page.evaluate(async (scope) => {
              const reg = await navigator.serviceWorker.getRegistration(scope);
              reg.waiting?.postMessage({ type: 'SKIP_WAITING' });
              reg.waiting?.postMessage('SKIP_WAITING');
            }, row.scope);
            await navPromise;
          }

          await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 20_000 });
          const toState = await poll(async () => {
            const s = await getSwVersion(page, 'controller', row.scope);
            return s && s.version === row.to ? s : null;
          }, 10_000);
          expect(toState).toEqual({ version: row.to, mode: 'prompt' });
          await poll(
            () =>
              page.evaluate(async (scope) => {
                const reg = await navigator.serviceWorker.getRegistration(scope);
                return !!(reg && !reg.waiting);
              }, row.scope),
            10_000
          );
          // 页面刷新恰好一次
          expect(navs.length, JSON.stringify(navs)).toBe(1);

          const keys = await page.evaluate(() => caches.keys());
          expect(keys.some((k) => k.includes(row.to)), JSON.stringify(keys)).toBeTruthy();
          expect(keys.some((k) => k.includes(row.from)), JSON.stringify(keys)).toBeFalsy();
          expect((await promptInfo(page, row)).visible, '点击刷新后提示条应消失').toBeFalsy();

          const resp = await page.goto(row.page, { waitUntil: 'load' });
          expect(resp && resp.status()).toBe(200);
          expect((await getSwVersion(page, 'controller', row.scope))?.version).toBe(row.to);
        }
      } finally {
        await context.close();
      }
    });
  }
});
