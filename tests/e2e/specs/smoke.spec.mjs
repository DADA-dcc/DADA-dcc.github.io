import { test, expect } from '@playwright/test';

// 主集（快、确定、走本地服务器）：PR 与夜间全量都会跑，不带 @full/@sw/@quarantine
test.describe('smoke', { tag: '@smoke' }, () => {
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
