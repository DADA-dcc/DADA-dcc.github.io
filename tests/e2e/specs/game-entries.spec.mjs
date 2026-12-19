import { expect, test } from '@playwright/test';

test('project links have distinct names and the POST endpoint is not a GET link', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#repo-space')).toHaveAccessibleName(/源码.*XS 空间站/);
  await expect(page.locator('#repo-fakao')).toHaveAccessibleName(/源码.*法考刷题助手/);
  await expect(page.locator('a[href="https://ai.xs06.de5.net/"]')).toHaveCount(0);
  await expect(page.locator('.endpoint')).toHaveText('POST https://ai.xs06.de5.net/v1/chat/completions');
});

test('game entry points mount with local resources and consistent sharing metadata', async ({ browserName, page, request, baseURL }) => {
  test.skip(browserName !== 'chromium', 'Run the complete game inventory once.');
  const sitemap = await (await request.get('/sitemap.xml')).text();
  const paths = [...sitemap.matchAll(/<loc>https:\/\/xs06\.is-a\.dev(\/games\/[^/]+\/)<\/loc>/g)]
    .map(m => m[1]).filter(p => p !== '/games/3d-park/');
  expect(paths.length).toBeGreaterThanOrEqual(14);
  const errors = new Set();
  page.on('pageerror', error => errors.add(error.message));
  page.on('response', response => {
    if (response.status() >= 400) errors.add(response.url());
  });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.protocol.startsWith('http') && url.origin !== new URL(baseURL).origin) {
      errors.add(url.hostname);
      return route.abort();
    }
    return route.continue();
  });
  for (const path of paths) {
    const response = await page.goto(path);
    expect(response.status(), path).toBe(200);
    await expect(page.locator('main,[role=main]').first()).toBeAttached();
    await expect(page.locator('h1').first()).toBeAttached();
    await page.evaluate(() => document.fonts.ready.then(() => true));
    await expect(page.locator('link[rel=icon]')).toHaveAttribute('href', '/favicon.svg');
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', 'https://xs06.is-a.dev' + path);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', await page.title());
    const description = await page.locator('meta[name=description]').getAttribute('content');
    await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', description);
    expect([...errors], path).toEqual([]);
  }
});

test('arena menu Tab order, map selection and match scoreboard', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Desktop keyboard test');
  await page.goto('/games/arena-zero/?autotest');
  const buttons = page.locator('#map-pick button');
  await buttons.last().click();
  await expect(buttons.last()).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#map-pick [aria-pressed=true]')).toHaveCount(1);
  await buttons.last().focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('#btn-start')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#start')).toBeHidden();
  await page.keyboard.down('Tab');
  await expect(page.locator('#board')).toBeVisible();
  await page.keyboard.up('Tab');
  await expect(page.locator('#board')).toBeHidden();
});

test('touch controls stay out of menus and release on focus loss', async ({ browser, baseURL }) => {
  const mobile = await browser.newPage({ baseURL, isMobile: true, hasTouch: true, viewport: { width: 320, height: 568 } });
  try {
    await mobile.goto('/games/arena-zero/?autotest');
    const fire = mobile.locator('#az-shoot');
    const joy = mobile.locator('#az-joy');
    await expect(fire).toBeHidden();
    await expect(joy).toBeHidden();
    await expect(mobile.locator('#btn-start')).toBeInViewport();
    await mobile.setViewportSize({ width: 568, height: 320 });
    await mobile.locator('#btn-start').tap();
    await expect(fire).toBeVisible();
    await expect(joy).toBeVisible();
    await fire.focus();
    await mobile.keyboard.down('Space');
    await expect.poll(() => mobile.evaluate(() => window.__xs06.input.mouseDown)).toBe(true);
    await mobile.evaluate(() => window.dispatchEvent(new Event('blur')));
    await expect.poll(() => mobile.evaluate(() => window.__xs06.input.mouseDown)).toBe(false);
    await mobile.keyboard.up('Space');
  } finally {
    await mobile.close();
  }
});
