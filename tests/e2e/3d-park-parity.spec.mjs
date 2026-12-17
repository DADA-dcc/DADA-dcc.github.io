// T207 A7 · 3d-park 行为一致性：同一份 spec 分别对基线 8f19c8f 与分支跑。
//
// 基线跑法（v2 §5 A7 ⑤）：
//   git worktree add ../park-base 8f19c8f
//   E2E_PORT=4174 E2E_REPO_ROOT=../park-base node server.mjs
//   BASE_URL=http://127.0.0.1:4174 npx playwright test 3d-park-parity.spec.mjs --project=chromium
// 分支跑法：
//   BASE_URL=http://127.0.0.1:4173 npx playwright test 3d-park-parity.spec.mjs --project=chromium
// 通过条件：两边都全绿。parity-<side>.json 的归一化差量只供人工比较，不卡发布。

import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const BASE = (process.env.BASE_URL || process.env.E2E_BASE_URL || 'http://127.0.0.1:4173').replace(/\/$/, '');
const PARK = `${BASE}/games/3d-park/`;
const SIDE = process.env.PARITY_SIDE || (BASE.includes(':4174') ? 'base' : 'head');

// INTERACTIONS（v3 A7）：从 S1 的 addEventListener 目标整理；selector 在基线与分支上都存在。
//  1 开始游戏    #start click（isTouch 分支）→ window.__state().locked === true
//  2 键盘操作    KeyP → body.classList 含 photo
//  3 印章槽渲染  #stampSlots .slot = 12，stampCount = 0/12
//  4 提示更新    __lock() + __tp(ride.pos) → #prompt display:block 且含「走近了」
const INTERACTIONS = ['start', 'keyboard-photo', 'stamp-slots', 'prompt'];

test.use({ serviceWorkers: 'block', hasTouch: true });
// hasTouch: CI headless 下 requestPointerLock 被拒 → 走 #start click listener 的 isTouch 分支（locked=true）

async function requireWebGL(page) {
  const supported = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    let gl = null;
    try { gl = canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl'); } catch {}
    if (!gl) return false;
    try { gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch {}
    return true;
  });
  test.skip(!supported, '当前环境没有可用 WebGL，跳过需要真实渲染的用例');
}

test('A7 3d-park parity — INTERACTIONS', async ({ page, browserName }, testInfo) => {
  test.skip(browserName !== 'chromium', 'webkit 软件 WebGL 过慢/不稳定，A7 parity 只在 chromium 跑');
  test.setTimeout(300_000);
  await requireWebGL(page);

  const diag = { requests: [], thirdParty: [], responses: [], consoleErrors: [], pageErrors: [], threeWarn: [] };
  const host = new URL(BASE).hostname;
  page.on('request', r => {
    diag.requests.push(r.url());
    try { const u = new URL(r.url()); if (/^https?:$/.test(u.protocol) && u.hostname !== host) diag.thirdParty.push(r.url()); } catch {}
  });
  page.on('response', r => {
    try { const u = new URL(r.url()); if (/^https?:$/.test(u.protocol) && u.hostname === host) diag.responses.push([r.status(), u.pathname]); } catch {}
  });
  page.on('pageerror', e => diag.pageErrors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error') diag.consoleErrors.push(m.text());
    if (/Multiple instances of Three/i.test(m.text())) diag.threeWarn.push(m.text());
  });

  const resp = await page.goto(PARK, { waitUntil: 'load' });
  expect(resp && resp.status()).toBe(200);
  await page.waitForFunction(() => performance.getEntriesByType('mark').some(e => e.name === 'xs:park:first-frame'), null, { timeout: 90_000 });

  expect(await page.evaluate(() => window.__THREE__)).toBe('161');

  const obs = {};

  await test.step('1 开始游戏', async () => {
    const before = await page.evaluate(() => getComputedStyle(document.getElementById('start')).display);
    expect(before).not.toBe('none');
    await page.evaluate(() => document.getElementById('start').click());
    await expect.poll(() => page.evaluate(() => JSON.parse(window.__state()).locked), { timeout: 30000 }).toBe(true);
    obs.startLocked = true;
  });

  await test.step('2 键盘操作 KeyP', async () => {
    await page.keyboard.press('KeyP');
    // R4.2c：CI 软件 WebGL 下 KeyP 处理偶发 >10s（默认 poll 超时），与同测试其他 poll 一致给 30s。
    await expect.poll(() => page.evaluate(() => document.body.classList.contains('photo')), { timeout: 30_000 }).toBe(true);
    obs.keyboardPhoto = true;
  });

  await test.step('3 印章槽渲染', async () => {
    obs.slots = await page.locator('#stampSlots .slot').count();
    obs.stampCount = (await page.locator('#stampCount').textContent() || '').trim();
    expect(obs.slots).toBe(12);
    expect(obs.stampCount).toBe('0/12');
  });

  await test.step('4 提示更新 setPrompt', async () => {
    const ride = await page.evaluate(() => {
      const d = window.__rideDefs.find(x => x.key === 'carousel') || window.__rideDefs[0];
      return { x: d.pos.x, z: d.pos.z, name: d.name };
    });
    await page.evaluate(r => { window.__lock(); window.__tp(r.x, r.z); }, ride);
    await expect.poll(() => page.evaluate(() => document.getElementById('prompt').style.display), { timeout: 30000 }).toBe('block');
    obs.prompt = (await page.locator('#prompt').innerHTML()).replace(/\s+/g, ' ').slice(0, 120);
    expect(obs.prompt).toContain('走近了');
  });

  // 画面不能是单一颜色：canvas 元素截图 → 在 about:blank 里算方差（不受 3d-park CSP 约束）
  const png = await page.locator('canvas').first().screenshot();
  const blank = await page.context().newPage();
  const variance = await blank.evaluate(async b64 => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = new OffscreenCanvas(img.width, img.height); const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, img.width, img.height).data; let s = 0, s2 = 0, n = 0;
    for (let i = 0; i < d.length; i += 4 * 97) { const y = d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114; s += y; s2 += y * y; n++; }
    return s2 / n - (s / n) ** 2;
  }, png.toString('base64'));
  await blank.close();
  expect(variance).toBeGreaterThan(1);
  obs.canvasVariance = Math.round(variance * 100) / 100;

  // 辅判据（不卡发布）：归一化 body 快照 hash —— 去掉 script/canvas/on*/data-park-h 后比较。
  const domText = await page.evaluate(() => {
    const c = document.body.cloneNode(true);
    c.querySelectorAll('script,style,canvas,[data-park-h]').forEach(el => el.remove());
    for (const el of c.querySelectorAll('*')) for (const a of [...el.attributes]) if (/^on/i.test(a.name)) el.removeAttribute(a.name);
    return c.innerHTML.replace(/\s+/g, ' ').trim();
  });
  obs.domHash = crypto.createHash('sha256').update(domText).digest('hex').slice(0, 16);

  expect(diag.thirdParty, '第三方请求必须为 0').toEqual([]);
  const badResponses = diag.responses.filter(([s]) => s < 200 || s > 399);
  expect(badResponses, '同源响应必须 200–399').toEqual([]);
  expect(diag.pageErrors, 'pageerror 必须为 0').toEqual([]);
  expect(diag.consoleErrors, 'console.error 必须为 0').toEqual([]);
  expect(diag.threeWarn, '不得出现 Multiple instances of Three.js').toEqual([]);

  const snap = { side: SIDE, base: BASE, browser: browserName, interactions: INTERACTIONS, obs, statuses: diag.responses.length };
  try {
    fs.mkdirSync(path.join(process.cwd(), 'results'), { recursive: true });
    fs.writeFileSync(path.join(process.cwd(), 'results', `parity-${SIDE}.json`), JSON.stringify(snap, null, 2));
  } catch {}
  await testInfo.attach(`parity-${SIDE}`, { body: JSON.stringify(snap, null, 2), contentType: 'application/json' });
});
