import { test, expect } from '@playwright/test';

test('catalog search, accessible links and keyboard reset', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto('/space/gh/');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://xs06.is-a.dev/space/gh/');
  const input = page.getByRole('searchbox');
  await expect(input).toBeVisible();
  const visible = page.locator('.card:visible');
  const total = await visible.count();
  expect(total).toBeGreaterThan(0);
  await expect(page.locator('.card a.go').first()).toHaveAccessibleName(/打开精讲.*\S{4,}/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await input.fill('  ２０２６-12-18   WRANGLER ');
  await expect(visible).toHaveCount(1);
  await expect(visible.locator('h3')).toContainText(/wrangler/i);
  await input.fill('xs-unmatched-987654321');
  await expect(visible).toHaveCount(0);
  await expect(page.locator('.sec:visible')).toHaveCount(0);
  await input.press('Escape');
  await expect(visible).toHaveCount(total);
  await input.fill('2026-W48');
  await page.locator('#xs-clear').click();
  await expect(input).toBeFocused();
  await expect(visible).toHaveCount(total);
});

test('narrow article pages keep overflow inside table and code containers', async ({ page, request, browserName }) => {
  const sitemap = await (await request.get('/sitemap.xml')).text();
  const paths = [...sitemap.matchAll(/<loc>https:\/\/xs06\.is-a\.dev(\/space\/gh\/[^<]+\.html)<\/loc>/g)].map(m => m[1]);
  expect(paths.length).toBeGreaterThan(0);
  await page.setViewportSize({ width: 320, height: 680 });
  // Sweep the whole catalog once. WebKit also exercises a wide table on mobile.
  const targets = browserName === 'chromium' ? paths : ['/space/gh/2026-12-10_gstack.html'];
  for (const path of targets) {
    const response = await page.goto(path);
    expect(response.status(), path).toBe(200);
    const layout = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - innerWidth,
      link: document.querySelector('.xs-nav a[href="./"]')?.pathname,
      unwrapped: document.querySelectorAll('table:not(.xs-table > table)').length,
    }));
    expect(layout, path).toEqual({ overflow: 0, link: '/space/gh/', unwrapped: 0 });
  }
});

test('static catalog remains usable without scripts', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ javaScriptEnabled: false, baseURL });
  try {
    await page.goto('/space/gh/');
    await expect(page.locator('.xs-search')).toBeHidden();
    await expect(page.locator('a.go').first()).toBeVisible();
    await expect(page.locator('a.pdfbtn')).toBeVisible();
  } finally {
    await page.close();
  }
});
