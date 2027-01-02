import { test, expect } from '@playwright/test';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../..');
const ARTIFACT_ROOT = path.resolve(process.env.E2E_REPO_ROOT || REPO_ROOT);
const MODE = process.env.CSP_MODE || 'live-inject';
const MODES = new Set(['local', 'live-inject', 'live-header']);
if (!MODES.has(MODE)) throw new Error(`CSP_MODE 必须是 local、live-inject 或 live-header，收到：${MODE}`);
const BASE = process.env.CSP_BASE || (MODE === 'local' ? 'http://127.0.0.1:4173' : 'https://xs06.is-a.dev');
const POLICY_DIR = path.join(REPO_ROOT, 'ops/csp');
const POLICIES = Object.fromEntries(
  ['base', 'notes', 'webgl'].map((name) => [
    name,
    fs.readFileSync(path.join(POLICY_DIR, `policy-${name}.txt`), 'utf8').trim(),
  ])
);

function loadPages() {
  let paths = [];
  try {
    const sitemap = fs.readFileSync(path.join(ARTIFACT_ROOT, 'sitemap.xml'), 'utf8');
    paths = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)]
      .map((m) => {
        try {
          const u = new URL(m[1]);
          return u.pathname + u.search;
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  } catch {
    paths = ['/space/', '/space/notes.html', '/space/law/', '/space/mecha/', '/games/3d-park/'];
  }
  const list = [...new Set([...paths, '/space/mecha/viewer.html', '/space/__csp_404__'])];
  const only = process.env.CSP_PAGES;
  if (only) {
    const patterns = only.split(',').map((s) => s.trim()).filter(Boolean);
    return list.filter((p) => patterns.some((pat) => p === pat || p.startsWith(pat)));
  }
  const max = Number(process.env.CSP_MAX_PAGES || 0);
  return max > 0 ? list.slice(0, max) : list;
}

function policyGroupFor(p) {
  const pathname = new URL(p, 'http://csp.invalid').pathname;
  if (pathname === '/space/notes.html' || pathname.startsWith('/space/notes/')) return 'notes';
  if (pathname.startsWith('/space/mecha/') || pathname.startsWith('/games/3d-park/')) return 'webgl';
  return 'base';
}

function typeOf(p) {
  const pathname = new URL(p, 'http://csp.invalid').pathname;
  if (pathname === '/space/notes.html' || pathname.startsWith('/space/notes/')) return 'notes';
  if (pathname.startsWith('/space/mecha/')) return 'mecha';
  if (pathname.startsWith('/games/3d-park/')) return '3d-park';
  return 'default';
}

const policyFor = (p) => POLICIES[policyGroupFor(p)];
// 注入时不上报，避免 CI 浏览器向真实收集端发报告；live-header 漂移检查仍使用完整原文。
const stripReporting = (s) => s
  .split(';')
  .filter((part) => !/^\s*report-(uri|to)\s/.test(part))
  .join(';')
  .trim();
const CHALLENGE_TITLE = /just a moment|attention required|checking your browser|请稍候|cloudflare/i;

const INTERACT = {
  mecha: async (p) => {
    await p.mouse.move(200, 300);
    await p.mouse.down();
    await p.mouse.move(260, 320);
    await p.mouse.up();
    await clickFirst(p, '#btnHead');
    await clickFirst(p, '#btnReset');
  },
  '3d-park': async (p) => {
    await p.mouse.click(200, 300).catch(() => {});
    await p.keyboard.press('Space').catch(() => {});
    await p.keyboard.press('ArrowRight').catch(() => {});
    await p.waitForTimeout(3000);
  },
};

async function clickFirst(page, selector) {
  const target = page.locator(selector).first();
  if (!await target.count()) return;
  await target.click({ timeout: 1500 }).catch(() => {});
}

// 页面被重渲染卡住时 page.title() 没有默认超时；给元数据读取封顶，避免拖到整条测试超时。
async function readPageTitle(page, timeout = 10_000) {
  let timer;
  try {
    return await Promise.race([
      page.title().catch(() => ''),
      new Promise((resolve) => { timer = setTimeout(() => resolve(''), timeout); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function commonInteractions(page) {
  // theme-init 尚未上线时不新增主题行为；只操作页面已有的控件。
  await clickFirst(page, '[data-theme-toggle], #theme-toggle, #themeToggle, .theme-chip:not(.hidden)');
  await clickFirst(page, '#menuBtn, #menuToggle, [aria-controls][aria-expanded=false]');
  await clickFirst(page, '[data-dialog-open], [data-modal-open]');
  await page.keyboard.press('Escape').catch(() => {});
}

async function waitForPageReady(page, type) {
  if (type !== 'mecha' && type !== '3d-park') return true;
  const prefix = type === 'mecha' ? 'xs:mecha:' : 'xs:park:';
  return page.waitForFunction(
    (markPrefix) => performance.getEntriesByType('mark').some((m) => (
      m.name === `${markPrefix}first-frame` || m.name === `${markPrefix}error`
    )),
    prefix,
    { timeout: 20_000 }
  ).then(() => true).catch(() => false);
}

async function sweepPage(page, testInfo, p, { allowSw = false } = {}) {
  const type = typeOf(p);
  const policyGroup = policyGroupFor(p);
  const base = {
    path: p,
    t: type,
    policyGroup,
    mode: MODE,
    browser: testInfo.project.name,
    repeat: testInfo.repeatEachIndex,
    sw: allowSw,
  };
  const metaWarnings = [];
  let violations = [];
  let drift = null;

  page.on('console', (msg) => {
    const text = msg.text();
    if (/ignored when delivered via a <meta> element|Content-Security-Policy/i.test(text)) {
      if (metaWarnings.length < 50) metaWarnings.push({ type: msg.type(), text: text.slice(0, 300) });
    }
  });

  try {
    if (MODE !== 'live-header') {
      await page.route('**/*', async (route) => {
        if (route.request().resourceType() !== 'document') return route.continue();
        const resp = await route.fetch({ timeout: 30_000 });
        await route.fulfill({
          response: resp,
          headers: {
            ...resp.headers(),
            'content-security-policy-report-only': stripReporting(policyFor(p)),
          },
        });
      });
    }
    await page.addInitScript(() => {
      try {
        if (location.pathname.endsWith('/resources/ashline/ASHLINE.html')) {
          // 该页默认 2560×1440“极致电影级”在无 GPU 的 CI 上会拖到整页无响应；
          // CSP 扫描只验证加载与运行，用最低画质并关掉实时监控，避免把性能问题误判成测试超时。
          localStorage.setItem('ashline.quality', '0.72');
          localStorage.setItem('ashline.monitor', 'off');
        }
      } catch {}
      window.__csp = [];
      document.addEventListener('securitypolicyviolation', (e) => {
        window.__csp.push({
          disposition: e.disposition,
          dir: e.effectiveDirective,
          blocked: e.blockedURI,
          src: e.sourceFile,
          line: e.lineNumber,
          sample: e.sample,
        });
      }, true);
    });

    const resp = await page.goto(BASE + p, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    const networkIdle = await page.waitForLoadState('networkidle', { timeout: 15_000 })
      .then(() => true)
      .catch(() => false);
    const expected404 = p === '/space/__csp_404__';
    let status = 'ok';
    if (!resp || (resp.status() >= 400 && !(expected404 && resp.status() === 404))) {
      status = `http-${resp ? resp.status() : 'none'}`;
    }
    if (type === 'mecha') await clickFirst(page, '#startView');   // mecha 要手点「点击查看 3D 机甲」才开始 loadModel
    const ready = await waitForPageReady(page, type);
    if (!ready && status === 'ok') status = 'not-ready';
    await INTERACT[type]?.(page).catch(() => {});
    await commonInteractions(page);
    await page.mouse.wheel(0, 5000).catch(() => {});
    await page.waitForTimeout(1500);

    violations = await page.evaluate(() => window.__csp || []);
    const title = await readPageTitle(page);
    const finalUrl = page.url();
    const challenge = CHALLENGE_TITLE.test(title) || /\/cdn-cgi\/challenge-platform/.test(finalUrl);
    if (MODE === 'live-header' && !challenge) {
      const actual = resp?.headers()['content-security-policy-report-only'] || '';
      const expected = policyFor(p);
      if (actual.trim() !== expected) drift = { actual, expected };
    }
    testInfo.annotations.push({
      type: 'csp',
      description: JSON.stringify({
        ...base,
        status,
        networkIdle,
        challenge,
        finalUrl,
        title,
        metaWarnings,
        drift,
        v: violations,
      }),
    });
  } catch (e) {
    const title = await readPageTitle(page);
    const finalUrl = page.url();
    const challenge = CHALLENGE_TITLE.test(title) || /\/cdn-cgi\/challenge-platform/.test(finalUrl);
    testInfo.annotations.push({
      type: 'csp',
      description: JSON.stringify({
        ...base,
        status: 'error',
        challenge,
        finalUrl,
        title,
        error: String((e && e.message) || e).split('\n')[0].slice(0, 240),
        metaWarnings,
        drift,
        v: violations,
      }),
    });
  }

  const enforced = violations.filter((v) => v.disposition === 'enforce');
  expect(enforced, `${p} 出现强制生效 CSP 违规`).toEqual([]);
  expect(drift, `${p} 的线上 Report-Only 响应头与 ops/csp 策略文件不一致`).toBeNull();
}

function listHtmlFiles(root) {
  const out = [];
  const skip = new Set(['.git', '.opencode', '_artifact', '_site', 'node_modules', 'perf-data', 'results']);
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory() && skip.has(entry.name)) continue;
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (entry.isFile() && entry.name.endsWith('.html')) out.push(file);
    }
  };
  walk(root);
  return out.sort();
}

function decodeMeta(value) {
  return value
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');
}

function scriptDirective(policy) {
  return policy.split(';').find((part) => /^\s*script-src\s/.test(part)) || '';
}

// csp-sweep：默认维持原夜间线上注入行为；CSP_MODE=local 时改扫本地 _site。
test.describe('csp-sweep', { tag: ['@full', '@csp'] }, () => {
  test.use({ serviceWorkers: 'block', bypassCSP: false });
  test.setTimeout(300_000);

  for (const p of loadPages()) {
    test(p, async ({ page }, testInfo) => {
      await sweepPage(page, testInfo, p);
    });
  }

  test('theme-init 哈希一致性', async ({}, testInfo) => {
    test.skip(MODE !== 'local' || testInfo.project.name !== 'chromium', '仅在本地 Chromium 检查构建产物');
    const hashFile = path.join(POLICY_DIR, 'theme-init.sha256');
    const pages = listHtmlFiles(ARTIFACT_ROOT).map((file) => ({
      file,
      html: fs.readFileSync(file, 'utf8'),
    }));
    const themed = pages.map((page) => ({
      ...page,
      scripts: [...page.html.matchAll(/<script\b[^>]*\bid=["']theme-init["'][^>]*>([\s\S]*?)<\/script>/gi)],
    })).filter((page) => page.scripts.length);
    if (!themed.length && !fs.existsSync(hashFile)) {
      test.skip(true, 'theme-init 尚未上线，按 T203 约定跳过哈希检查');
      return;
    }

    const errors = [];
    if (!fs.existsSync(hashFile)) errors.push('缺少 ops/csp/theme-init.sha256');
    const allowed = fs.existsSync(hashFile)
      ? fs.readFileSync(hashFile, 'utf8').split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
      : [];
    if (!allowed.length) errors.push('theme-init.sha256 没有可用哈希');
    for (const hash of allowed) {
      for (const [name, policy] of Object.entries(POLICIES)) {
        if (!scriptDirective(policy).includes(hash)) errors.push(`policy-${name}.txt 缺少 ${hash}`);
      }
    }

    for (const page of themed) {
      const rel = path.relative(ARTIFACT_ROOT, page.file).replaceAll('\\', '/');
      for (const script of page.scripts) {
        const digest = crypto.createHash('sha256').update(script[1], 'utf8').digest('base64');
        const hash = `'sha256-${digest}'`;
        if (!allowed.includes(hash)) errors.push(`${rel} 的 theme-init 哈希未登记：${hash}`);
      }
      const metas = page.html.match(/<meta\b[^>]*http-equiv=["']?Content-Security-Policy["']?[^>]*>/gi) || [];
      for (const meta of metas) {
        const match = meta.match(/\bcontent=(["'])([\s\S]*?)\1/i);
        if (!match) continue;
        const content = decodeMeta(match[2]);
        const scriptSrc = scriptDirective(content);
        if (scriptSrc.includes("'unsafe-inline'")) {
          if (content.includes("'sha256-")) errors.push(`${rel} 的 unsafe-inline meta 不应加入哈希`);
        } else if (!allowed.some((hash) => scriptSrc.includes(hash))) {
          errors.push(`${rel} 的严格 meta 缺少 theme-init 哈希`);
        }
      }
    }
    expect(errors).toEqual([]);
  });
});

// Service Worker 盲区补充：允许 SW 时只测首页，单独检查 worker-src 等违规。
test.describe('csp-sweep-sw', { tag: ['@full', '@csp'] }, () => {
  test.use({ serviceWorkers: 'allow', bypassCSP: false });
  test.setTimeout(300_000);

  test('sw-home /space/', async ({ page }, testInfo) => {
    await sweepPage(page, testInfo, '/space/', { allowSw: true });
  });
});
