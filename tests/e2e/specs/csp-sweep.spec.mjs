import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../..');
const BASE = process.env.CSP_BASE || 'https://xs06.is-a.dev';
const POLICIES = JSON.parse(fs.readFileSync(path.join(HERE, '../csp-policies.json'), 'utf8'));

function loadPages() {
  let paths = [];
  try {
    const sitemap = fs.readFileSync(path.join(REPO_ROOT, 'sitemap.xml'), 'utf8');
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

// 仓库实际路径：游戏在 /games/，viewer 在 /space/mecha/
const typeOf = (p) => (p.startsWith('/games/') ? 'games' : p.startsWith('/space/mecha/') ? 'viewer' : 'default');
// sweep 里去掉上报指令，避免污染真实用户上报数据
const strip = (s) => s.replace(/;\s*report-(uri|to)[^;]*/g, '');
const CHALLENGE_TITLE = /just a moment|attention required|checking your browser|请稍候|cloudflare/i;

const INTERACT = {
  viewer: async (p) => {
    await p.mouse.move(200, 300);
    await p.mouse.down();
    await p.mouse.move(260, 320);
    await p.mouse.up();
    await p.click('#btnHead').catch(() => {});
    await p.click('#btnReset').catch(() => {});
  },
  games: async (p) => {
    await p.mouse.click(200, 300).catch(() => {});
    await p.keyboard.press('Space').catch(() => {});
    await p.keyboard.press('ArrowRight').catch(() => {});
    await p.waitForTimeout(3000);
  },
};

async function sweepPage(page, testInfo, p, { allowSw = false } = {}) {
  const t = typeOf(p);
  const base = { path: p, t, browser: testInfo.project.name, repeat: testInfo.repeatEachIndex, sw: allowSw };
  try {
    await page.route('**/*', async (route) => {
      if (route.request().resourceType() !== 'document') return route.continue();
      const resp = await route.fetch({ timeout: 30_000 });
      await route.fulfill({
        response: resp,
        headers: {
          ...resp.headers(),
          'content-security-policy-report-only': strip(POLICIES[t] || POLICIES.default),
        },
      });
    });
    await page.addInitScript(() => {
      window.__csp = [];
      document.addEventListener(
        'securitypolicyviolation',
        (e) => {
          window.__csp.push({
            dir: e.effectiveDirective,
            blocked: e.blockedURI,
            src: e.sourceFile,
            line: e.lineNumber,
            sample: e.sample,
          });
        },
        true
      );
    });

    const resp = await page.goto(BASE + p, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    let status = 'ok';
    if (!resp || resp.status() >= 400) status = `http-${resp ? resp.status() : 'none'}`;
    const ready = await page
      .waitForFunction(() => performance.getEntriesByType('mark').some((m) => /:(ready|error)$/.test(m.name)), null, { timeout: 15_000 })
      .then(() => true)
      .catch(() => false);
    if (!ready && status === 'ok') status = 'not-ready';
    await INTERACT[t]?.(page).catch(() => {});
    await page.mouse.wheel(0, 5000).catch(() => {});
    await page.waitForTimeout(1500);

    const v = await page.evaluate(() => window.__csp || []);
    const title = await page.title().catch(() => '');
    const finalUrl = page.url();
    const challenge = CHALLENGE_TITLE.test(title) || /\/cdn-cgi\/challenge-platform/.test(finalUrl);
    testInfo.annotations.push({
      type: 'csp',
      description: JSON.stringify({ ...base, status, challenge, finalUrl, title, v }),
    });
  } catch (e) {
    const title = await page.title().catch(() => '');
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
        v: [],
      }),
    });
  }
}

// csp-sweep：访问线上，页面多、速度慢，先标 @full（PR 不跑，只在夜间全量跑）；@csp 便于单独调整
test.describe('csp-sweep', { tag: ['@full', '@csp'] }, () => {
  test.use({ serviceWorkers: 'block' });
  test.setTimeout(120_000);

  for (const p of loadPages()) {
    test(p, async ({ page }, testInfo) => {
      await sweepPage(page, testInfo, p);
    });
  }
});

// Service Worker 盲区补充：允许 SW 时只测首页，单独检查 worker-src 等违规
test.describe('csp-sweep-sw', { tag: ['@full', '@csp'] }, () => {
  test.use({ serviceWorkers: 'allow' });
  test.setTimeout(120_000);

  test('sw-home /space/', async ({ page }, testInfo) => {
    await sweepPage(page, testInfo, '/space/', { allowSw: true });
  });
});
