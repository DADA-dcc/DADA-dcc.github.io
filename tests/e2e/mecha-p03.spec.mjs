import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';

// T206 P0-3 e2e：进度分母（data-glb-bytes → 无 Content-Encoding 的 Content-Length → 不定）
// P3-01～P3-12（§6.2）
const VIEWER = '/space/mecha/viewer.html';
const RE_GLB = /\.glb(\?|$)/;
const diagnostics = new WeakMap();

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../..');
const SITE_ROOT = path.resolve(process.env.E2E_REPO_ROOT || path.join(REPO_ROOT, '_site'));

test.use({ serviceWorkers: 'block' });

test.beforeEach(async ({ page }) => {
  const data = { requests: [], pageErrors: [], consoleErrors: [] };
  diagnostics.set(page, data);
  page.on('request', request => data.requests.push(request.url()));
  page.on('pageerror', error => data.pageErrors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') data.consoleErrors.push(message.text());
  });
});

function diag(page) {
  return diagnostics.get(page);
}

function glbRequests(page) {
  return diag(page).requests.filter(url => RE_GLB.test(url));
}

async function openViewer(page, { hook = {}, waitForLoad = true } = {}) {
  await page.addInitScript(options => {
    window.__XS_MECHA_TEST__ = { states: [], ...options };
  }, hook);
  const response = await page.goto(VIEWER, { waitUntil: 'load' });
  expect(response && response.status()).toBe(200);
  if (waitForLoad) await expect(page.locator('[data-role=load]')).toBeVisible();
}

async function startViewer(page) {
  await page.locator('[data-role=load]').click();
}

async function waitState(page, state, timeout = 30_000) {
  await expect(page.locator('#mecha')).toHaveAttribute('data-state', state, { timeout });
}

async function states(page) {
  return page.evaluate(() => window.__XS_MECHA_TEST__.states);
}

async function marks(page, name) {
  return page.evaluate(markName => performance.getEntriesByType('mark')
    .filter(entry => entry.name === markName)
    .map(entry => ({ detail: entry.detail ?? null })), name);
}

async function requireWebGL(page) {
  const supported = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    let gl = null;
    try {
      gl = canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    } catch {}
    if (!gl) return false;
    try { gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch {}
    return true;
  });
  test.skip(!supported, '当前环境没有可用 WebGL，跳过需要真实渲染的用例');
}

// ---- §6.1 公共 helper ----

async function recordAria(page) {            // 同 P2-17 的 setAttribute spy（另记下写入时的 data-state）
  await page.addInitScript(() => {
    window.__ariaNow = [];
    window.__ariaLog = [];
    window.__ariaTextLog = [];
    const stateOf = () => { const root = document.querySelector('#mecha'); return root ? root.dataset.state : ''; };
    const orig = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name, value) {
      if (name === 'aria-valuenow') {
        window.__ariaNow.push(Number(value));
        window.__ariaLog.push([stateOf(), Number(value)]);
      }
      if (name === 'aria-valuetext') window.__ariaTextLog.push([stateOf(), value]);
      return orig.call(this, name, value);
    };
    const origRemove = Element.prototype.removeAttribute;
    Element.prototype.removeAttribute = function (name) {
      if (name === 'aria-valuetext') window.__ariaTextLog.push([stateOf(), null]);
      return origRemove.call(this, name);
    };
  });
}

// 「不带 Content-Length」：照 P2-17b 的 window.fetch 包装，重新造一个 Response 且只给 content-type。
// chunkSize>0 时把 buffer 切成多块、每块间隔 delayMs 慢慢放——给「downloading 状态里读属性」留时间窗，
// 也模拟真实流式下载的多 chunk（一块一个 progressBytes）。
async function stripLength(page, { delayMs = 0, chunkSize = 0 } = {}) {
  await page.addInitScript(({ delay, chunk }) => {
    const origFetch = window.fetch.bind(window);
    window.fetch = async function (input, init) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      if (!/\.glb(\?|$)/.test(url)) return origFetch(input, init);
      const res = await origFetch(input, init);
      const buf = await res.arrayBuffer();
      if (chunk > 0) {
        const bytes = new Uint8Array(buf);
        const stream = new ReadableStream({
          start(controller) {
            let at = 0;
            const pump = () => {
              if (at >= bytes.length) { controller.close(); return; }
              const end = Math.min(at + chunk, bytes.length);
              controller.enqueue(bytes.slice(at, end));
              at = end;
              setTimeout(pump, delay);
            };
            pump();
          },
        });
        return new Response(stream, { status: 200, headers: { 'content-type': 'application/octet-stream' } });
      }
      if (delay) await new Promise(r => setTimeout(r, delay));
      return new Response(buf, { status: 200, headers: { 'content-type': 'application/octet-stream' } });
    };
  }, { delay: delayMs, chunk: chunkSize });
}

// 「改 data-glb-bytes」：glbBytes 是 createBoot 时的闭包常量，必须在页面加载前改 HTML 才生效。
async function setGlbBytesInHtml(page, value) {
  await page.route(`**${VIEWER}`, async route => {
    const res = await route.fetch();
    const body = (await res.text()).replace(/data-glb-bytes="\d+"/, `data-glb-bytes="${value}"`);
    await route.fulfill({ response: res, body });
  });
}

test.describe('T206 P0-3 mecha 进度分母', () => {
  test('P3-01 无 Content-Length → data-glb-bytes 算进度', { tag: '@critical' }, async ({ page }) => {
    await recordAria(page);
    await stripLength(page, { chunkSize: 65536, delayMs: 20 });
    await openViewer(page); await requireWebGL(page); await startViewer(page);
    await waitState(page, 'ready', 15_000);
    await expect(page.locator('[data-role=progress]')).toHaveAttribute('aria-valuenow', '100');
    const vals = await page.evaluate(() => window.__ariaNow);
    const log = await page.evaluate(() => window.__ariaLog);
    expect(vals.length).toBeGreaterThan(0);
    expect(vals.every((v, i) => i === 0 || v >= vals[i - 1])).toBe(true);   // 只增不减
    // 权重表：downloading ≤ 90，parsing 92，rendering 98，ready 100。
    const downloading = log.filter(([s]) => s === 'downloading').map(([, v]) => v);
    expect(downloading.length).toBeGreaterThan(0);
    expect(Math.max(...downloading)).toBeLessThanOrEqual(90);
    // rAF 节流会合并阶段点（WebKit 常见）→ 不强制 92/98 都出现，只要求 >90 的值都属于 {92,98,100}
    expect(vals.some(v => v > 90)).toBe(true);
    expect(vals.filter(v => v > 90).every(v => v === 92 || v === 98 || v === 100)).toBe(true);
    expect(log.some(([s, v]) => s === 'ready' && v === 100)).toBe(true);
    expect(vals[vals.length - 1]).toBe(100);                               // ready=100
    expect(await page.locator('[data-role=progress]').getAttribute('aria-valuetext')).toBeNull();
    expect(await states(page)).toEqual(['probing', 'engine', 'downloading', 'parsing', 'rendering', 'ready']);
    expect(diag(page).pageErrors).toEqual([]);
  });

  test('P3-02 data-glb-bytes 改 0 → 不定进度', async ({ page }) => {
    await recordAria(page);
    await stripLength(page, { chunkSize: 65536, delayMs: 40 });
    await setGlbBytesInHtml(page, '0');
    await openViewer(page, { hook: { parseDelayMs: 500 } });
    await requireWebGL(page); await startViewer(page);
    const progress = page.locator('[data-role=progress]');
    await waitState(page, 'downloading', 15_000);
    await expect(progress).toHaveAttribute('aria-valuetext', /^已加载 \d+ KB$/);
    expect(await progress.getAttribute('aria-valuenow')).toBeNull();
    const both = await page.evaluate(() => [
      document.querySelector('[data-role=progress]').getAttribute('aria-valuetext'),
      document.querySelector('[data-role=pct]').textContent,
    ]);
    expect(both[0]).toMatch(/^已加载 \d+ KB$/);
    expect(both[1]).toBe(both[0]);
    // parsing/rendering 在 WebKit 下可能一闪而过：用 recordAria 的 state 日志断，不去轮询瞬时状态。
    await waitState(page, 'ready', 15_000);
    const log = await page.evaluate(() => window.__ariaLog);
    expect(log.some(([s, v]) => s === 'parsing' && v === 92)).toBe(true);     // parsing 后回到 92
    const textLog = await page.evaluate(() => window.__ariaTextLog);
    expect(textLog.some(([s, v]) => s === 'parsing' && v === null)).toBe(true); // aria-valuetext 被清
    await expect(progress).toHaveAttribute('aria-valuenow', '100');
  });

  test('P3-03 有 Content-Encoding 的 Content-Length 不可用 → 仍是不定', async ({ page }) => {
    await recordAria(page);
    await page.addInitScript(() => {
      const origFetch = window.fetch.bind(window);
      window.fetch = async function (input, init) {
        const url = typeof input === 'string' ? input : (input && input.url) || '';
        if (!/\.glb(\?|$)/.test(url)) return origFetch(input, init);
        const res = await origFetch(input, init);
        const bytes = new Uint8Array(await res.arrayBuffer());
        const stream = new ReadableStream({
          start(controller) {
            let at = 0;
            const pump = () => {
              if (at >= bytes.length) { controller.close(); return; }
              const end = Math.min(at + 65536, bytes.length);
              controller.enqueue(bytes.slice(at, end));
              at = end;
              setTimeout(pump, 40);
            };
            pump();
          },
        });
        return new Response(stream, {
          status: 200,
          headers: { 'content-type': 'application/octet-stream', 'content-length': '10', 'content-encoding': 'gzip' },
        });
      };
    });
    await setGlbBytesInHtml(page, '0');
    await openViewer(page, { hook: { parseDelayMs: 300 } });
    await requireWebGL(page); await startViewer(page);
    const progress = page.locator('[data-role=progress]');
    await waitState(page, 'downloading', 15_000);
    await expect(progress).toHaveAttribute('aria-valuetext', /^已加载 \d+ KB$/);
    expect(await progress.getAttribute('aria-valuenow')).toBeNull();
    const log = await page.evaluate(() => window.__ariaLog);
    expect(log.filter(([s, v]) => s === 'downloading' && v > 5)).toEqual([]);   // 没被 CL=10 骗到 90
    await waitState(page, 'ready', 15_000);
  });

  test('P3-04 loaded > D → 钳 90 + console.warn xs:mecha:denominator-mismatch', async ({ page }) => {
    const warnings = [];
    page.on('console', message => { if (message.type() === 'warning') warnings.push(message.text()); });
    await recordAria(page);
    await stripLength(page, { chunkSize: 65536, delayMs: 20 });
    const curBytes = Number((((await (await page.request.get(VIEWER)).text()).match(/data-glb-bytes="(\d+)"/) || [])[1]));
    await setGlbBytesInHtml(page, String(curBytes - 1));
    await openViewer(page); await requireWebGL(page); await startViewer(page);
    await waitState(page, 'ready', 15_000);
    await expect(page.locator('[data-role=progress]')).toHaveAttribute('aria-valuenow', '100');   // R3 后 WebKit 偶发：ready 先 set，100 要等下一帧 rAF 才写
    const vals = await page.evaluate(() => window.__ariaNow);
    const capped = vals.filter(v => v < 100 && v !== 92 && v !== 98);       // 排除阶段点 92/98
    expect(capped.length).toBeGreaterThan(0);
    expect(Math.max(...capped)).toBeLessThanOrEqual(90);                    // 钳 90（不出现 91+）
    expect(vals.filter(v => v > 90 && v < 100).every(v => v === 92 || v === 98)).toBe(true);
    expect(vals[vals.length - 1]).toBe(100);
    const hits = warnings.filter(text => text.includes('xs:mecha:denominator-mismatch'));
    expect(hits).toHaveLength(1);                                           // 只 warn 一次
    expect(diag(page).pageErrors).toEqual([]);
  });

  test('P3-05 check_mecha 负例：data-glb-bytes 少 1 → exit 1（含删文件/坏 magic/Draco/seen=0）', async () => {
    test.skip(!fs.existsSync(SITE_ROOT), 'E2E_REPO_ROOT 下没有 _site，跳过 check_mecha 负例');
    const py = findPython();
    expect(py, '需要可用的 python3 解释器').not.toBeNull();
    const CHECK = path.join(REPO_ROOT, 'scripts', 'deploy', 'check_mecha.py');
    const siteHtml = fs.readFileSync(path.join(SITE_ROOT, 'space', 'mecha', 'viewer.html'), 'utf8');
    const siteBytes = Number((siteHtml.match(/data-glb-bytes="(\d+)"/) || [])[1]);
    const siteGlb = (siteHtml.match(/data-glb-src="\.\/([^"]+)"/) || [])[1];   // mecha_hero_opt.7ab8cf24.glb

    const ok = runCheckMecha(py, CHECK, SITE_ROOT);
    expect(ok.status).toBe(0);
    expect(ok.out).toContain('check_mecha: OK (1 data-glb-src)');

    // 负例 1：data-glb-bytes 现值 → 现值 - 1
    const d1 = makeTempSite('_site_bad');
    rewriteFile(path.join(d1, 'space', 'mecha', 'viewer.html'),
      text => text.replace(/data-glb-bytes="\d+"/, `data-glb-bytes="${siteBytes - 1}"`));
    const r1 = runCheckMecha(py, CHECK, d1);
    expect(r1.status).toBe(1);
    expect(r1.out).toContain('size mismatch');
    expect(r1.out).toContain(String(siteBytes - 1));

    // 负例 2：删 GLB
    const d2 = makeTempSite('_site_bad_nofile');
    fs.rmSync(path.join(d2, 'space', 'mecha', siteGlb));
    const r2 = runCheckMecha(py, CHECK, d2);
    expect(r2.status).toBe(1);
    expect(r2.out).toContain('数据目录下无此文件');

    // 负例 3：坏 magic
    const d3 = makeTempSite('_site_bad_magic');
    rewriteFile(path.join(d3, 'space', 'mecha', siteGlb),
      buf => { buf[0] = 0x58; buf[1] = 0x58; buf[2] = 0x58; buf[3] = 0x58; return buf; });
    const r3 = runCheckMecha(py, CHECK, d3);
    expect(r3.status).toBe(1);
    expect(r3.out).toContain('magic != glTF');

    // 负例 4：extensionsRequired 加 KHR_draco_mesh_compression（GLB 变长，data-glb-bytes 同步改）
    const d4 = makeTempSite('_site_bad_draco');
    const glb4 = path.join(d4, 'space', 'mecha', siteGlb);
    const newSize = addRequiredExtension(glb4, 'KHR_draco_mesh_compression');
    rewriteFile(path.join(d4, 'space', 'mecha', 'viewer.html'),
      text => text.replace(/data-glb-bytes="\d+"/, `data-glb-bytes="${newSize}"`));
    const r4 = runCheckMecha(py, CHECK, d4);
    expect(r4.status).toBe(1);
    expect(r4.out).toContain('banned extension: KHR_draco_mesh_compression');

    // 负例 5：seen == 0（删掉 data-glb-src 属性，门禁不能假绿）
    const d5 = makeTempSite('_site_bad_seen0');
    rewriteFile(path.join(d5, 'space', 'mecha', 'viewer.html'),
      text => text.replace(/ data-glb-src="[^"]*" data-glb-bytes="\d+"/, ''));
    const r5 = runCheckMecha(py, CHECK, d5);
    expect(r5.status).toBe(1);
    expect(r5.out).toContain('no data-glb-src');

    // 负例 6（R4.1）：文件名 hash8 与文件 sha256 前 8 位不匹配 → exit 1
    const d6 = makeTempSite('_site_bad_hash8');
    fs.renameSync(path.join(d6, 'space', 'mecha', siteGlb), path.join(d6, 'space', 'mecha', 'mecha_hero_opt.deadbeef.glb'));
    rewriteFile(path.join(d6, 'space', 'mecha', 'viewer.html'),
      text => text.replace(/data-glb-src="\.\/[^"]+"/, 'data-glb-src="./mecha_hero_opt.deadbeef.glb"'));
    const r6 = runCheckMecha(py, CHECK, d6);
    expect(r6.status).toBe(1);
    expect(r6.out).toContain('hash8 mismatch');

    // 负例 7（R4.1）：GLB 超过字节预算 737,594 B → exit 1
    const d7 = makeTempSite('_site_bad_budget');
    const glb7 = path.join(d7, 'space', 'mecha', siteGlb);
    const pad7 = Buffer.alloc(200000, 0x00);
    fs.appendFileSync(glb7, pad7);
    const newBytes7 = Number((fs.readFileSync(path.join(d7, 'space', 'mecha', 'viewer.html'), 'utf8').match(/data-glb-bytes="(\d+)"/) || [])[1]) + pad7.length;
    rewriteFile(path.join(d7, 'space', 'mecha', 'viewer.html'),
      text => text.replace(/data-glb-bytes="\d+"/, `data-glb-bytes="${newBytes7}"`));
    const r7 = runCheckMecha(py, CHECK, d7);
    expect(r7.status).toBe(1);
    expect(r7.out).toContain('size over budget');

    // 负例 8（R4.2）：旧 GLB 被删 → 回滚/无 WASM 回退资产丢失 → exit 1
    const d8 = makeTempSite('_site_bad_nooldglb');
    fs.rmSync(path.join(d8, 'space', 'mecha', 'mecha_hero_opt.glb'));
    const r8 = runCheckMecha(py, CHECK, d8);
    expect(r8.status).toBe(1);
    expect(r8.out).toContain('old GLB missing');

    // 负例 9（R4.2d）：旧 GLB 字节被改（追加 1 字节）→ size mismatch → exit 1
    const d9 = makeTempSite('_site_bad_oldglbsize');
    const oldGlb9 = path.join(d9, 'space', 'mecha', 'mecha_hero_opt.glb');
    fs.appendFileSync(oldGlb9, Buffer.from([0]));
    const r9 = runCheckMecha(py, CHECK, d9);
    expect(r9.status).toBe(1);
    expect(r9.out).toContain('old GLB size mismatch');

    for (const d of [d1, d2, d3, d4, d5, d6, d7, d8, d9]) fs.rmSync(d, { recursive: true, force: true });
  });

  test('P3-06 无 data-glb-bytes、无 Content-Encoding 的 Content-Length 可用 → 数字进度', async ({ page }) => {
    await recordAria(page);
    await page.addInitScript(() => {
      const origFetch = window.fetch.bind(window);
      window.fetch = async function (input, init) {
        const url = typeof input === 'string' ? input : (input && input.url) || '';
        if (!/\.glb(\?|$)/.test(url)) return origFetch(input, init);
        const res = await origFetch(input, init);
        const bytes = new Uint8Array(await res.arrayBuffer());
        const stream = new ReadableStream({
          start(controller) {
            let at = 0;
            const pump = () => {
              if (at >= bytes.length) { controller.close(); return; }
              const end = Math.min(at + 65536, bytes.length);
              controller.enqueue(bytes.slice(at, end));
              at = end;
              setTimeout(pump, 20);
            };
            pump();
          },
        });
        return new Response(stream, {
          status: 200,
          headers: { 'content-type': 'application/octet-stream', 'content-length': String(bytes.byteLength) },
        });
      };
    });
    await setGlbBytesInHtml(page, '0');
    await openViewer(page); await requireWebGL(page); await startViewer(page);
    await waitState(page, 'ready', 15_000);
    await expect(page.locator('[data-role=progress]')).toHaveAttribute('aria-valuenow', '100');   // R3 后 WebKit 偶发：ready 先 set，100 要等下一帧 rAF 才写
    const vals = await page.evaluate(() => window.__ariaNow);
    expect(vals.length).toBeGreaterThan(0);
    expect(vals.every((v, i) => i === 0 || v >= vals[i - 1])).toBe(true);
    expect(vals.some(v => v > 5 && v <= 90)).toBe(true);                   // ② 有数字进度
    expect(vals.filter(v => v < 100).every(v => v <= 90 || v === 92 || v === 98)).toBe(true);
    expect(vals[vals.length - 1]).toBe(100);
  });

  test('P3-07 ①② 都没有 → 不定', async ({ page }) => {
    await recordAria(page);
    await stripLength(page, { chunkSize: 65536, delayMs: 40 });
    await setGlbBytesInHtml(page, '0');
    await openViewer(page); await requireWebGL(page); await startViewer(page);
    const progress = page.locator('[data-role=progress]');
    await waitState(page, 'downloading', 15_000);
    await expect(progress).toHaveAttribute('aria-valuetext', /^已加载 \d+ KB$/);
    expect(await progress.getAttribute('aria-valuenow')).toBeNull();
    await waitState(page, 'ready', 15_000);
  });

  test('P3-08 只增不减（parse 失败重试后不回到 5）', async ({ page }) => {
    let n = 0;
    await page.route(RE_GLB, route => (n++ === 0
      ? route.fulfill({ status: 200, contentType: 'application/octet-stream',
          body: Buffer.concat([Buffer.from('glTF'), Buffer.from('{"asset":')]) })
      : route.continue()));
    await recordAria(page);
    await openViewer(page); await requireWebGL(page); await startViewer(page);
    await waitState(page, 'ready', 15_000);
    await expect(page.locator('[data-role=progress]')).toHaveAttribute('aria-valuenow', '100');   // R3 后 WebKit 偶发：ready 先 set，100 要等下一帧 rAF 才写
    const vals = await page.evaluate(() => window.__ariaNow);
    expect(vals.length).toBeGreaterThan(0);
    expect(vals.every((v, i) => i === 0 || v >= vals[i - 1])).toBe(true);   // 只增不减：重试不回到 5
    expect(vals[vals.length - 1]).toBe(100);                               // 终点必须是 100
    // 注：rAF 节流会合并 92/98（WebKit 常见）→ 不强制要求 92 出现（原断言 WebKit 偶发失败）
  });

  test('P3-09 100 只在 ready 才出现', async ({ page }) => {
    await recordAria(page);
    await page.addInitScript(() => {
      window.__stateSamples = [];
      new MutationObserver(muts => {
        for (const m of muts) {
          if (m.attributeName === 'data-state') {
            const root = document.querySelector('#mecha');
            if (root) window.__stateSamples.push({ state: root.dataset.state, now: root.getAttribute('aria-valuenow') });
          }
        }
      }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-state'] });
    });
    await openViewer(page); await requireWebGL(page); await startViewer(page);
    await waitState(page, 'ready', 15_000);
    await expect(page.locator('[data-role=progress]')).toHaveAttribute('aria-valuenow', '100');
    const log = await page.evaluate(() => window.__ariaLog);
    expect(log.filter(([, v]) => v === 100).every(([s]) => s === 'ready')).toBe(true);
    expect(log.filter(([s]) => s === 'rendering').every(([, v]) => v <= 98)).toBe(true);
    const samples = await page.evaluate(() => window.__stateSamples);
    expect(samples.filter(s => s.state !== 'ready').every(s => Number(s.now) !== 100)).toBe(true);
  });

  test('P3-10 error → 重试进度归零（resetProgress）', async ({ page }) => {
    let allow = false;
    await page.route(RE_GLB, route => (allow ? route.continue() : route.abort('failed')));
    await recordAria(page);
    await openViewer(page, { hook: { backoffMs: [10, 10], jitterMs: 0 } });
    await requireWebGL(page); await startViewer(page);
    await waitState(page, 'error', 15_000);
    const before = await page.evaluate(() => window.__ariaNow.length);
    allow = true;
    await page.locator('[data-role=load]').click();
    await waitState(page, 'ready', 15_000);
    await expect(page.locator('[data-role=progress]')).toHaveAttribute('aria-valuenow', '100');   // R3 后 WebKit 偶发：ready 先 set，100 要等下一帧 rAF 才写
    const after = await page.evaluate(n => window.__ariaNow.slice(n), before);
    expect(after[0]).toBe(0);                                            // resetProgress → 0
    expect(after.every((v, i) => i === 0 || v >= after[i - 1])).toBe(true);
    expect(after[after.length - 1]).toBe(100);
    expect((await states(page)).slice(-6))
      .toEqual(['probing', 'engine', 'downloading', 'parsing', 'rendering', 'ready']);
  });

  test('P3-11 data-glb-src 是请求 URL 的来源；viewer.html 无 glbUrl', async ({ page }) => {
    await openViewer(page); await requireWebGL(page); await startViewer(page);
    await waitState(page, 'ready', 15_000);
    const want = await page.evaluate(() => new URL(document.querySelector('#mecha').dataset.glbSrc, location.href).href);
    const reqs = glbRequests(page);
    expect(reqs.length).toBeGreaterThan(0);
    expect(reqs[0]).toBe(want);
    expect(reqs.every(url => url.startsWith(want))).toBe(true);
    const response = await page.request.get(VIEWER);
    expect(response.ok()).toBe(true);
    const html = await response.text();
    expect(html).not.toContain('glbUrl:');
    expect((html.match(/mecha_hero_opt\.[0-9a-f]{8}\.glb/g) || []).length).toBe(1);   // 只剩 data-glb-src 一处
  });

  test('P3-12 rAF 节流：setProgress 不直接写 DOM，写入次数 ≤ 帧数', async ({ page }) => {
    const response = await page.request.get('/space/shared/viewer-boot.js');
    expect(response.ok()).toBe(true);
    const text = await response.text();
    expect(text).toContain('requestAnimationFrame(flushProgress)');
    const block = text.match(/function setProgress\(n\) \{[\s\S]*?\n  \}/);
    expect(block).not.toBeNull();
    expect(block[0]).not.toContain('setAttribute');                       // 不在 setProgress 里直接写 DOM

    await recordAria(page);
    await page.addInitScript(() => {
      window.__rafCalls = 0;
      const orig = window.requestAnimationFrame;
      window.requestAnimationFrame = function (cb) { window.__rafCalls++; return orig.call(window, cb); };
    });
    await openViewer(page); await requireWebGL(page); await startViewer(page);
    await waitState(page, 'ready', 15_000);
    const writes = await page.evaluate(() => window.__ariaNow.length);
    const frames = await page.evaluate(() => window.__rafCalls);
    expect(writes).toBeLessThanOrEqual(frames);
  });
});

// ---- P3-05 的 node/python subprocess helpers ----

function findPython() {
  const candidates = [process.env.PYTHON, 'python3', 'python'].filter(Boolean);
  for (const exe of candidates) {
    try {
      const out = execFileSync(exe, ['-c', 'import sys; print(sys.version_info[0])'], { encoding: 'utf8' });
      if (out.trim() === '3') return exe;
    } catch {}
  }
  return null;
}

function runCheckMecha(python, checkScript, site) {
  try {
    const stdout = execFileSync(python, [checkScript, site], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return { status: 0, out: String(stdout) };
  } catch (error) {
    return { status: error.status ?? 1, out: `${error.stdout || ''}${error.stderr || ''}` };
  }
}

function makeTempSite(name) {
  const dir = path.join(HERE, 'test-results', name);
  fs.rmSync(dir, { recursive: true, force: true });
  for (const rel of ['space/mecha/viewer.html', 'space/mecha/mecha_hero_opt.7ab8cf24.glb',
    'space/mecha/mecha_hero_opt.glb',
    'space/vendor/three/r187/addons/libs/meshopt_decoder.module.js']) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.copyFileSync(path.join(SITE_ROOT, rel), path.join(dir, rel));
  }
  return dir;
}

function rewriteFile(file, transform) {
  const buf = fs.readFileSync(file);
  if (file.endsWith('.glb')) {
    const out = transform(Buffer.from(buf));
    fs.writeFileSync(file, out);
  } else {
    fs.writeFileSync(file, transform(buf.toString('utf8')));
  }
}

// 改 GLB 的 JSON chunk：往 extensionsRequired 里加一项，返回新的 GLB 总字节数。
function addRequiredExtension(glbPath, ext) {
  const buf = fs.readFileSync(glbPath);
  const jsonLen = buf.readUInt32LE(12);
  const doc = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  doc.extensionsRequired = [ext, ...(doc.extensionsRequired || [])];
  let jsonBuf = Buffer.from(JSON.stringify(doc), 'utf8');
  const pad = (4 - (jsonBuf.length % 4)) % 4;
  if (pad) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(pad, 0x20)]);
  const rest = buf.subarray(20 + jsonLen);
  const total = 12 + 8 + jsonBuf.length + rest.length;
  const out = Buffer.concat([buf.subarray(0, 12), Buffer.alloc(8), jsonBuf, rest]);
  out.writeUInt32LE(total, 8);
  out.writeUInt32LE(jsonBuf.length, 12);
  out.write('JSON', 16, 'ascii');
  fs.writeFileSync(glbPath, out);
  return total;
}
