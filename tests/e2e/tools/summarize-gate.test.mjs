import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildNightlySummary, buildPrSummary, sanitizeError } from './summarize.mjs';
import { evaluateGate } from './gate.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const E2E_DIR = path.resolve(HERE, '..');

// 构造 Playwright JSON reporter 结构：每次 repeat 是 spec.tests 里的独立条目
function makeReport(specs) {
  // specs: [{ file, path: ['describe'], title, tags, tests: [{ project, results:[{status,duration,error}], annotations }] }]
  const byFile = new Map();
  for (const s of specs) {
    if (!byFile.has(s.file)) byFile.set(s.file, new Map());
    const describes = byFile.get(s.file);
    const dkey = (s.path || []).join(' › ');
    if (!describes.has(dkey)) describes.set(dkey, []);
    describes.get(dkey).push(s);
  }
  const suites = [];
  for (const [file, describes] of byFile) {
    const fileSuite = { title: file, file, specs: [], suites: [] };
    for (const [dkey, list] of describes) {
      const dSuite = { title: dkey || 'root', file, specs: [], suites: [] };
      for (const s of list) {
        const spec = {
          title: s.title,
          file,
          tags: s.tags || [],
          tests: (s.tests || []).map((t) => ({
            projectName: t.project || 'chromium',
            status: t.status || 'expected',
            annotations: t.annotations || [],
            results: (t.results || []).map((r) => ({
              status: r.status,
              duration: r.duration ?? 100,
              retry: r.retry ?? 0,
              errors: r.error ? [{ message: r.error }] : [],
              annotations: r.annotations || [],
            })),
          })),
        };
        if (!dkey) fileSuite.specs.push(spec);
        else dSuite.specs.push(spec);
      }
      if (dkey) fileSuite.suites.push(dSuite);
    }
    suites.push(fileSuite);
  }
  return { suites };
}

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-summarize-'));
}

function writeReport(dir, name, report) {
  fs.writeFileSync(path.join(dir, name), JSON.stringify(report), 'utf8');
}

const pass3 = () => [0, 1, 2].map(() => ({ status: 'passed' }));

test('summarize: 分类 stable/flaky/failed/skipped + 隔离区 + 历史 NDJSON', () => {
  const dir = tmpDir();
  const history = path.join(dir, 'nightly.ndjson');
  const prevLines = [];
  for (let i = 0; i < 7; i++) {
    prevLines.push(
      JSON.stringify({
        at: `2026-12-0${i + 1}T19:30:00Z`,
        repeat: 3,
        main: { total: 4, stable: 3, flaky: 1, failed: 0, skipped: 0, ms: 1000 },
        flaky: [{ id: 'specs/demo.spec.mjs::demo › flaky case', project: 'webkit', pass: 2 }],
        failed: [],
        q: [{ id: 'specs/demo.spec.mjs::demo › quarantined case', project: 'chromium', pass: 3 }],
        ok: true,
        err: null,
      })
    );
  }
  fs.writeFileSync(history, prevLines.join('\n') + '\n', 'utf8');

  const main = makeReport([
    {
      file: 'specs/demo.spec.mjs',
      path: ['demo'],
      title: 'stable case',
      tests: [{ project: 'chromium', results: pass3() }],
    },
    {
      file: 'specs/demo.spec.mjs',
      path: ['demo'],
      title: 'flaky case',
      tests: [{ project: 'webkit', results: [{ status: 'passed' }, { status: 'failed', error: 'Timeout 5000ms waiting for https://x.test/a?token=secret123456' }, { status: 'passed' }] }],
    },
    {
      file: 'specs/demo.spec.mjs',
      path: ['demo'],
      title: 'failed case',
      tests: [{ project: 'chromium', results: [{ status: 'failed', error: 'Error: expect(received).toBeTruthy()' }, { status: 'failed', error: 'Error: expect(received).toBeTruthy()' }, { status: 'failed', error: 'Error: expect(received).toBeTruthy()' }] }],
    },
    {
      file: 'specs/demo.spec.mjs',
      path: ['demo'],
      title: 'skipped case',
      tests: [{ project: 'chromium', status: 'skipped', results: [{ status: 'skipped' }] }],
    },
  ]);
  const sw = makeReport([
    { file: 'specs/sw.spec.mjs', path: ['sw'], title: 'sw case', tags: ['sw'], tests: [{ project: 'chromium', results: pass3() }] },
  ]);
  const quarantine = makeReport([
    {
      file: 'specs/demo.spec.mjs',
      path: ['demo'],
      title: 'quarantined case',
      tags: ['quarantine'],
      tests: [
        {
          project: 'chromium',
          annotations: [{ type: 'quarantine', description: 'since=2026-12-17 until=2027-01-07 issue=#123 reason=偶发' }],
          results: pass3(),
        },
      ],
    },
  ]);
  writeReport(dir, 'main.json', main);
  writeReport(dir, 'sw.json', sw);
  writeReport(dir, 'quarantine.json', quarantine);

  const res = buildNightlySummary({
    resultsDir: dir,
    historyFile: history,
    env: { GITHUB_SHA: 'abc1234', ENFORCE: '' },
    now: new Date('2026-12-16T19:31:05Z'),
  });
  assert.equal(res.ok, true);
  assert.match(res.markdown, /## E2E 夜间全量 · 2026-12-17（北京时间） · commit abc1234 · repeat-each=3 · retries=0/);
  assert.match(res.markdown, /\| 主集 \| 4 \| 1 \| 1 \| 1 \| 1 \|/);
  assert.match(res.markdown, /\| SW 参数表 \| 1 \| 1 \| 0 \| 0 \| 0 \|/);
  assert.match(res.markdown, /\| 隔离区 \| 1 \| 1 \| 0 \| 0 \| 0 \|/);
  assert.match(res.markdown, /flaky 率（主集）：25\.0%（昨晚 25\.0%，近 7 晚中位数 25\.0%）/);
  assert.match(res.markdown, /### 🔴 真失败（0\/3）/);
  assert.match(res.markdown, /\| specs\/demo\.spec\.mjs::demo › failed case \| chromium \| Error: expect/);
  assert.match(res.markdown, /### 🟡 flaky/);
  assert.match(res.markdown, /\| specs\/demo\.spec\.mjs::demo › flaky case \| webkit \| 2\/3 \| 7 \| Timeout 5000ms waiting for https:\/\/x\.test\/a\?… \|/);
  assert.match(res.markdown, /### 🧪 隔离区/);
  assert.match(res.markdown, /✅ 可出隔离/);
  assert.match(res.markdown, /- 建议隔离：specs\/demo\.spec\.mjs::demo › flaky case（webkit，近 7 晚 flaky 7 次）/);

  assert.equal(res.ndjson.ok, true);
  assert.equal(res.ndjson.err, null);
  assert.equal(res.ndjson.repeat, 3);
  assert.equal(res.ndjson.pw, '1.56.1');
  assert.deepEqual(res.ndjson.main, { total: 4, stable: 1, flaky: 1, failed: 1, skipped: 1, ms: 1000 });
  assert.equal(res.ndjson.flaky.length, 1);
  assert.equal(res.ndjson.flaky[0].pass, 2);
  assert.equal(res.ndjson.failed.length, 1);
  assert.equal(res.ndjson.q.length, 1);

  const lines = fs.readFileSync(history, 'utf8').trim().split('\n');
  assert.equal(lines.length, 8);
  assert.equal(JSON.parse(lines[7]).commit, 'abc1234');
});

test('summarize: 报告缺失时仍写 NDJSON，ok=false 并带 err', () => {
  const dir = tmpDir();
  writeReport(dir, 'main.json', makeReport([{ file: 'a.spec.mjs', path: [], title: 't', tests: [{ results: pass3() }] }]));
  const history = path.join(dir, 'nightly.ndjson');
  const res = buildNightlySummary({ resultsDir: dir, historyFile: history, env: { GITHUB_SHA: 'deadbee' }, now: new Date('2026-12-16T19:31:05Z') });
  assert.equal(res.ok, false);
  assert.match(res.ndjson.err, /缺少报告 sw\.json/);
  assert.match(res.ndjson.err, /缺少报告 quarantine\.json/);
  assert.match(res.markdown, /缺少报告 sw\.json/);
  const line = JSON.parse(fs.readFileSync(history, 'utf8').trim());
  assert.equal(line.ok, false);
  assert.ok(line.err);
});

test('summarize --pr: 只列出重试后通过的 flaky，不读历史不写 NDJSON', () => {
  const dir = tmpDir();
  writeReport(
    dir,
    'pr.json',
    makeReport([
      {
        file: 'specs/demo.spec.mjs',
        path: ['demo'],
        title: 'retry flaky',
        tests: [
          {
            project: 'chromium',
            status: 'flaky',
            results: [{ status: 'failed', error: 'Error: first attempt failed' }, { status: 'passed' }],
          },
        ],
      },
      { file: 'specs/demo.spec.mjs', path: ['demo'], title: 'ok', tests: [{ project: 'chromium', results: [{ status: 'passed' }] }] },
    ])
  );
  const res = buildPrSummary({ resultsDir: dir, env: { GITHUB_SHA: 'abc1234' }, now: new Date('2026-12-16T19:31:05Z') });
  assert.equal(res.ok, true);
  assert.match(res.markdown, /重试后才通过/);
  assert.match(res.markdown, /specs\/demo\.spec\.mjs::demo › retry flaky \| chromium \| Error: first attempt failed \| 第 2 次通过/);
  assert.equal(fs.existsSync(path.join(dir, 'nightly.ndjson')), false);
});

test('gate: flaky 不阻断；0/3 在 ENFORCE=1 时阻断，观察期不阻断', () => {
  const dir = tmpDir();
  const flakyFile = path.join(dir, 'flaky.json');
  writeReport(
    dir,
    'flaky.json',
    makeReport([
      {
        file: 'a.spec.mjs',
        path: [],
        title: 'flaky',
        tests: [{ project: 'chromium', results: [{ status: 'passed' }, { status: 'failed' }, { status: 'passed' }] }],
      },
    ])
  );
  assert.equal(evaluateGate([flakyFile], { enforce: true }).blocking, false);

  const failedFile = path.join(dir, 'failed.json');
  writeReport(
    dir,
    'failed.json',
    makeReport([
      {
        file: 'a.spec.mjs',
        path: [],
        title: 'broken',
        tests: [{ project: 'webkit', results: [{ status: 'failed' }, { status: 'failed' }, { status: 'failed' }] }],
      },
    ])
  );
  const obs = evaluateGate([failedFile], { enforce: false });
  assert.equal(obs.ok, false);
  assert.equal(obs.blocking, false);
  assert.equal(obs.failures.length, 1);
  const enf = evaluateGate([failedFile], { enforce: true });
  assert.equal(enf.blocking, true);

  // CLI 退出码
  const gateCli = path.join(HERE, 'gate.mjs');
  const run = (env) => spawnSync(process.execPath, [gateCli, failedFile], { env: { ...process.env, ...env }, encoding: 'utf8' });
  assert.equal(run({ ENFORCE: '0' }).status, 0);
  assert.equal(run({ ENFORCE: '1' }).status, 1);
  const missing = spawnSync(process.execPath, [gateCli, path.join(dir, 'nope.json')], { env: { ...process.env, ENFORCE: '1' }, encoding: 'utf8' });
  assert.equal(missing.status, 1);
});

test('sanitizeError 截断 120 字符并去掉 token/查询串', () => {
  const long = 'Error: failed at https://example.test/a?token=abcdefghijklmnopqrstuvwxyz0123456789 ' + 'x'.repeat(200);
  const s = sanitizeError(long);
  assert.ok(s.length <= 120);
  assert.match(s, /\?…/);
  assert.ok(!s.includes('abcdefghijklmnop'));
});
