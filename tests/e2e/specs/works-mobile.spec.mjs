import { test, expect } from '@playwright/test';

test.use({ viewport: { width: 320, height: 680 }, hasTouch: true });

test('level previews defer full art until a puzzle starts', async ({ page }) => {
  const originals = new Set();
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/games/_shared/sprites/')) originals.add(path);
  });
  await page.goto('/games/puzzle/');
  const cards = page.locator('button:has(img[src*="/puzzle/previews/"])');
  await expect(cards).toHaveCount(13);
  expect(originals.size).toBe(0);
  const chosen = cards.nth(5);
  const src = await chosen.locator('img').getAttribute('src');
  await chosen.tap();
  const start = page.getByRole('button', { name: /从第\s*6\s*关继续/ });
  await expect(start).toBeVisible();
  expect(originals.size).toBe(0);
  await start.tap();
  const reference = page.getByRole('button', { name: '按住查看原图' }).locator('img');
  const full = src.replace('/puzzle/previews/', '/_shared/sprites/');
  await expect(reference).toHaveAttribute('src', full);
  await expect.poll(() => reference.evaluate(img => img.naturalWidth)).toBeGreaterThan(384);
  expect([...originals]).toEqual([full]);
});

test('both in-game header controls fit and work on narrow screens', async ({ page }) => {
  await page.goto('/games/tetris/');
  await page.getByRole('button', { name: /开\s*始\s*游\s*戏/ }).tap();
  const header = page.locator('header');
  const sound = header.getByRole('button', { name: /静音/ });
  const pause = header.getByRole('button', { name: '暂停' });
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 680 });
    await expect(sound).toBeInViewport({ ratio: 1 });
    await expect(pause).toBeInViewport({ ratio: 1 });
  }
  await page.setViewportSize({ width: 320, height: 680 });
  const previous = await sound.getAttribute('aria-label');
  await sound.tap();
  await expect(sound).not.toHaveAttribute('aria-label', previous);
  await pause.tap();
  await expect(header.getByRole('button', { name: '继续' })).toBeAttached();
});

test('scrollable code has keyboard access and note navigation has large targets', async ({ page }) => {
  await page.goto('/space/gh/2026-11-15_craft-anything.html');
  const blocks = page.locator('article pre');
  expect(await blocks.count()).toBeGreaterThan(0);
  expect(await blocks.evaluateAll(nodes => nodes.every(e => e.scrollWidth <= e.clientWidth || e.tabIndex === 0))).toBe(true);
  await page.goto('/space/notes.html');
  const first = await page.locator('a[href^="notes/"]').first().getAttribute('href');
  await page.goto(new URL(first, page.url()).href);
  const pager = page.locator('.pager a');
  expect(await pager.count()).toBeGreaterThan(0);
  expect(await pager.evaluateAll(nodes => nodes.every(e => e.getBoundingClientRect().height >= 44))).toBe(true);
  await pager.filter({ hasText: '返回目录' }).tap();
  await expect(page).toHaveURL(/\/space\/notes\.html$/);
  await expect(page.locator('main .toc').first()).toBeVisible();
});
