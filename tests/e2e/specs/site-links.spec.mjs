import { test, expect } from '@playwright/test';

const verificationURL = 'https://www.court.gov.cn/zixun/xiangqing/233181.html';

test('根页区分项目源码及应用专用的 POST 接口', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.endpoint')).toHaveText('POST https://ai.xs06.de5.net/v1/chat/completions');
  await expect(page.locator('a[href="https://ai.xs06.de5.net/"]')).toHaveCount(0);
  await expect(page.getByRole('link', { name: /源码：XS 空间站/ })).toHaveCount(1);
  await expect(page.getByRole('link', { name: /源码：法考应用/ })).toHaveCount(1);
});

test('法律页静态预填、动态数据和检索结果都保留出处并提供有效核对入口', async ({ page }) => {
  const response = await page.request.get('/space/law/');
  expect((await response.text()).split(verificationURL)).toHaveLength(3);
  const library = page.waitForResponse(r => r.url().endsWith('/space/law/data/laws.json'));
  await page.goto('/space/law/');
  await (await library).finished();
  await page.locator('#q').fill('第一条');
  await page.locator('#search-btn').click();
  await expect(page.locator('#search-results .meta-source a').first()).toHaveAttribute('href', verificationURL);
  for (const id of ['about-sources', 'meta-sources']) {
    const list = page.locator('#' + id);
    await expect(list.locator('li')).toHaveCount(2);
    await expect(list.locator('li').first()).toContainText('原链接已失效');
    await expect(list.locator('a').first()).toHaveAttribute('href', verificationURL);
  }
  await expect(page.locator('a[href*="tljzhengzhou"]')).toHaveCount(0);
});
