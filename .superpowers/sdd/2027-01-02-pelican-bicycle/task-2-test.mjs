import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
await page.goto('file:///C:/Users/Krilenxs/AppData/Local/DSH-workspaces/dada-pages-wt-xs06-writable/pelican-bicycle.html');

const toggle = page.locator('#toggleMotion');
const replay = page.locator('#replayMotion');
const status = page.locator('#motionStatus');
if (await toggle.count() !== 1) throw new Error('toggleMotion button missing');
if (await replay.count() !== 1) throw new Error('replayMotion button missing');
if (await status.count() !== 1) throw new Error('motionStatus missing');

const initial = await toggle.getAttribute('aria-pressed');
if (initial !== 'false') throw new Error(`expected initial aria-pressed=false, got ${initial}`);
await toggle.click();
const paused = await toggle.getAttribute('aria-pressed');
if (paused !== 'true') throw new Error(`expected paused aria-pressed=true, got ${paused}`);
if (!((await status.textContent()) ?? '').includes('暂停')) throw new Error('paused status missing');
await page.keyboard.press('Space');
if (await toggle.getAttribute('aria-pressed') !== 'false') throw new Error('Space did not resume');
await page.keyboard.press('r');
if (await toggle.getAttribute('aria-pressed') !== 'false') throw new Error('R changed paused state');
console.log('task 2 interaction checks passed');
await browser.close();
