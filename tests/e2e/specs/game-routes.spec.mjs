import { test, expect } from '@playwright/test';

const games = ['2048','arena-zero','breakout','fruit','gomoku','match3','memory','puzzle',
  'shooter','snake','starfighter','tetris','whack','xiangqi'];
test.use({ serviceWorkers: 'block' });

for (const game of games) {
  test('game URL and history: ' + game, async ({ page, baseURL }) => {
    const path = '/games/' + game + '/';
    const sentinel = new URL('/?route-test=before', baseURL).href;
    const entry = new URL(path, baseURL).href;
    const tagged = entry + '?level=6&source=share#round';
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    async function checkPage(url) {
      await expect(page.locator('main,[role=main]').first()).toBeAttached();
      await expect(page.locator('h1').first()).toBeAttached();
      await expect(page.locator('#root > *,#app > *').first()).toBeAttached();
      await page.evaluate(() => document.fonts.ready.then(() => true));
      await expect(page).toHaveURL(url);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://xs06.is-a.dev' + path);
    }
    await page.goto(sentinel);
    const before = await page.evaluate(() => history.length);
    await page.goto(entry);
    await checkPage(entry);
    const title = await page.title();
    expect(await page.evaluate(() => history.length)).toBe(before + 1);
    const response = await page.reload();
    expect(response.status()).toBe(200);
    expect(new URL(response.url()).pathname).toBe(path);
    await checkPage(entry);
    await expect(page).toHaveTitle(title);
    await page.goBack();
    await expect(page).toHaveURL(sentinel);
    await page.goForward();
    await checkPage(entry);
    expect(await page.evaluate(() => history.length)).toBe(before + 1);
    await page.goto(tagged);
    await checkPage(tagged);
    await page.reload();
    await checkPage(tagged);
    await page.goBack();
    await expect(page).toHaveURL(entry);
    await page.goForward();
    await checkPage(tagged);
    if (game !== 'arena-zero') {
      await page.goto(entry + 'index.html?level=6&source=share#round');
      await checkPage(tagged);
    }
    expect(errors).toEqual([]);
  });
}
