import { test, expect } from '@playwright/test';

// 主集（快、确定、走本地服务器）：PR 与夜间全量都会跑，不带 @full/@sw/@quarantine
test.describe('smoke', { tag: '@smoke' }, () => {
  // 外部 AI 网关只放行线上 origin（https://xs06.is-a.dev），本地 http://127.0.0.1:4173 的跨域请求会被
  // 网关 403 拒绝；Chromium 仅记为请求失败，WebKit 会把 CORS 拒绝当作 pageerror 抛出，导致 CI 假失败。
  // 这里把网关 mock 掉，保证主集自包含、不依赖外网与网关白名单；其它运行时错误仍会被 pageerror 捕获。
  test.beforeEach(async ({ page }) => {
    await page.route('https://ai.xs06.de5.net/**', (route) => {
      const req = route.request();
      const url = req.url();
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
      // CORS 预检直接放行
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      if (url.endsWith('/v1/token')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: cors,
          body: JSON.stringify({ token: 'test-token', expires_in: 300 }),
        });
      }
      // 主集不触达 AI 对话接口；若页面误发请求，返回 503 让问题显式暴露，而不是放行
      return route.fulfill({ status: 503, contentType: 'application/json', headers: cors, body: JSON.stringify({ error: 'e2e: AI endpoint not mocked' }) });
    });

    // 云同步网关 sync.xs06.de5.net 同理：只放行线上 origin，本地 4173 的跨域请求在 WebKit 会被当 pageerror。
    // 主集不依赖云端数据，这里统一返回空数组。
    await page.route('https://sync.xs06.de5.net/**', (route) => {
      const req = route.request();
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS' };
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: '[]' });
    });
  });

  test('首页加载正常且无运行时错误', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    const resp = await page.goto('/space/', { waitUntil: 'load' });
    expect(resp && resp.status()).toBe(200);
    await expect(page).toHaveTitle(/XS 空间站/);
    await expect(page.locator('h1')).toContainText('XS 空间站');
    const textLen = await page.evaluate(() => document.body.innerText.trim().length);
    expect(textLen).toBeGreaterThan(100);
    expect(pageErrors).toEqual([]);
  });

  test('离线页可直接访问且按钮齐全', async ({ page }) => {
    const resp = await page.goto('/space/offline.html', { waitUntil: 'load' });
    expect(resp && resp.status()).toBe(200);
    await expect(page).toHaveTitle(/离线/);
    await expect(page.locator('h1')).toContainText('暂时连不上网络');
    await expect(page.locator('.actions .btn')).toHaveCount(2);
  });
});
