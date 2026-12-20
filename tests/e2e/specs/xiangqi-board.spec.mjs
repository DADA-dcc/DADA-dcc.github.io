import {test,expect} from '@playwright/test';

test('xiangqi pieces start on the same intersections as the hit targets', async ({browser, baseURL}) => {
  const page = await browser.newPage({baseURL,hasTouch:true,isMobile:true,viewport:{width:375,height:812}});
  try {
    await page.addInitScript(() => {
      window.boardFrames = [];
      const readFrame = () => {
        const pieces = document.querySelectorAll('.piece');
        if (pieces.length && window.boardFrames.length < 15) {
          window.boardFrames.push({
            width: document.documentElement.scrollWidth,
            extent: Math.max(...[...pieces].map(el => el.getBoundingClientRect().right)),
          });
        }
        if (window.boardFrames.length < 15) requestAnimationFrame(readFrame);
      };
      requestAnimationFrame(readFrame);
    });
    await page.goto('/games/xiangqi/');
    const pieces = page.locator('.piece');
    await expect(pieces).toHaveCount(32);
    await expect.poll(() => page.evaluate(() => window.boardFrames.length)).toBe(15);
    expect(await page.evaluate(() => window.boardFrames.every(x => x.width <= 375 && x.extent <= 375))).toBe(true);
    for (const width of [375,320,390,768]) {
      await page.setViewportSize({width,height:812});
      await expect.poll(() => page.evaluate(() => {
        const targets = [...document.querySelectorAll('button[aria-label^="第"]')].map(b => b.getBoundingClientRect());
        if(targets.length !== 90) return Infinity;
        const used = new Set();
        let worst = 0;
        for (const p of document.querySelectorAll('.piece')) {
          const r = p.getBoundingClientRect();
          const offsets = targets.map(t => Math.hypot(t.x+t.width/2-r.x-r.width/2,t.y+t.height/2-r.y-r.height/2));
          const best = Math.min(...offsets);
          used.add(offsets.indexOf(best));
          worst = Math.max(worst,best);
        }
        return used.size === 32 ? worst : Infinity;
      })).toBeLessThan(1);
    }
    await page.setViewportSize({width:375,height:812});
    await page.getByRole('button',{name:'第7行第1列',exact:true}).tap();
    await expect(page.locator('.piece[data-selected=true]')).toHaveCount(1);
    await page.getByRole('button',{name:'第6行第1列',exact:true}).tap();
    await expect(page.locator('body')).toContainText(/共\s*2\s*手/);
    await page.getByRole('button',{name:/悔\s*棋/}).tap();
    await expect(page.locator('body')).toContainText(/共\s*0\s*手/);
    await expect(pieces).toHaveCount(32);
    await expect(page).toHaveURL(/\/games\/xiangqi\/$/);
  } finally {
    await page.close();
  }
});
