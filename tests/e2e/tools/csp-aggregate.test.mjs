import test from 'node:test';
import assert from 'node:assert/strict';
import { aggregateCspReport, renderCspMarkdown } from './csp-aggregate.mjs';

function cspReport(annotations) {
  return {
    suites: [
      {
        title: 'specs/csp-sweep.spec.mjs',
        file: 'specs/csp-sweep.spec.mjs',
        specs: [],
        suites: [
          {
            title: 'csp-sweep',
            file: 'specs/csp-sweep.spec.mjs',
            specs: [
              {
                title: 'csp-sweep',
                file: 'specs/csp-sweep.spec.mjs',
                tests: [
                  {
                    projectName: 'chromium',
                    results: annotations.map((a) => ({
                      status: 'passed',
                      duration: 10,
                      errors: [],
                      annotations: [{ type: 'csp', description: JSON.stringify(a) }],
                    })),
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
}

test('csp-sweep 聚合：按签名去重、统计重复命中、单独列出部分重复签名、区分 WAF 质询', () => {
  const sigA = { dir: 'script-src-elem', blocked: 'inline', src: 'https://xs06.is-a.dev/space/', line: 36, sample: 'x' };
  const sigB = { dir: 'img-src', blocked: 'https://evil.test/a.png', src: 'https://xs06.is-a.dev/space/', line: 88, sample: 'img' };
  const anns = [
    // /space/ chromium 3 次重复：sigA 3/3，sigB 仅第 2 次出现
    { path: '/space/', t: 'default', browser: 'chromium', repeat: 0, status: 'ok', challenge: false, finalUrl: 'https://xs06.is-a.dev/space/', title: 'XS', v: [sigA] },
    { path: '/space/', t: 'default', browser: 'chromium', repeat: 1, status: 'ok', challenge: false, finalUrl: 'https://xs06.is-a.dev/space/', title: 'XS', v: [sigA, sigB] },
    { path: '/space/', t: 'default', browser: 'chromium', repeat: 2, status: 'ok', challenge: false, finalUrl: 'https://xs06.is-a.dev/space/', title: 'XS', v: [sigA] },
    // /space/ webkit 3 次：sigA 3/3
    { path: '/space/', t: 'default', browser: 'webkit', repeat: 0, status: 'ok', challenge: false, finalUrl: 'https://xs06.is-a.dev/space/', title: 'XS', v: [sigA] },
    { path: '/space/', t: 'default', browser: 'webkit', repeat: 1, status: 'ok', challenge: false, finalUrl: 'https://xs06.is-a.dev/space/', title: 'XS', v: [sigA] },
    { path: '/space/', t: 'default', browser: 'webkit', repeat: 2, status: 'ok', challenge: false, finalUrl: 'https://xs06.is-a.dev/space/', title: 'XS', v: [sigA] },
    // 被 WAF 质询
    { path: '/games/2048/', t: 'games', browser: 'chromium', repeat: 0, status: 'error', challenge: true, finalUrl: 'https://xs06.is-a.dev/cdn-cgi/challenge-platform/x', title: 'Just a moment...', error: 'goto timeout', v: [] },
    // 页面未就绪
    { path: '/space/notes.html', t: 'default', browser: 'chromium', repeat: 0, status: 'not-ready', challenge: false, finalUrl: 'https://xs06.is-a.dev/space/notes.html', title: 'notes', v: [] },
    { path: '/space/notes.html', t: 'default', browser: 'chromium', repeat: 1, status: 'ok', challenge: false, finalUrl: 'https://xs06.is-a.dev/space/notes.html', title: 'notes', v: [] },
    { path: '/space/notes.html', t: 'default', browser: 'chromium', repeat: 2, status: 'ok', challenge: false, finalUrl: 'https://xs06.is-a.dev/space/notes.html', title: 'notes', v: [] },
  ];
  const agg = aggregateCspReport(cspReport(anns));
  assert.equal(agg.records, anns.length);
  assert.equal(agg.signatures.length, 2);
  const a = agg.signatures.find((s) => s.directive === 'script-src-elem');
  assert.equal(a.hits, 6);
  assert.equal(a.partial, false);
  assert.equal(a.runs.length, 2);
  const b = agg.signatures.find((s) => s.directive === 'img-src');
  assert.equal(b.hits, 1);
  assert.equal(b.partial, true);
  assert.deepEqual(b.runs.map((r) => [r.browser, r.hits, r.total]), [['chromium', 1, 3]]);
  assert.equal(agg.partialSignatures.length, 1);
  assert.equal(agg.challenges.length, 1);
  assert.equal(agg.notReady.length, 1);
  const md = renderCspMarkdown(agg);
  assert.match(md, /违规签名 2 个；仅在部分重复中出现 1 个/);
  assert.match(md, /疑似 WAF 质询 1 次；页面未就绪\/错误 1 次/);
  assert.match(md, /部分重复出现（时序\/懒加载相关）/);
  assert.match(md, /疑似 WAF 质询 \| \/games\/2048\//);
});

test('csp-sweep 台账：lineMatch any 容忍 Cloudflare challenge 行号漂移', () => {
  const report = cspReport([
    {
      path: '/space/',
      t: 'default',
      browser: 'chromium',
      repeat: 0,
      status: 'ok',
      challenge: false,
      v: [{
        dir: 'script-src-elem',
        blocked: 'inline',
        src: 'https://xs06.is-a.dev/space/',
        line: 667,
        sample: '(function(){function c(){var b=a.content',
      }],
    },
  ]);
  const entry = {
    pageType: 'default',
    directive: 'script-src-elem',
    blocked: 'inline',
    source: '/space/',
    line: 666,
    sample: '(function(){function c(){var b=a.content',
    path: '/space/',
    browser: 'chromium',
  };

  const strict = aggregateCspReport(report, { ledger: { violations: [entry] } });
  assert.equal(strict.ledger.newViolations.length, 1);

  const tolerant = aggregateCspReport(report, {
    ledger: { violations: [{ ...entry, lineMatch: 'any' }] },
  });
  assert.equal(tolerant.ledger.newViolations.length, 0);
  assert.equal(tolerant.ledger.missingViolations.length, 0);

  const differentSample = aggregateCspReport(report, {
    ledger: { violations: [{ ...entry, lineMatch: 'any', sample: 'const ownInline = true;' }] },
  });
  assert.equal(differentSample.ledger.newViolations.length, 1);
});
