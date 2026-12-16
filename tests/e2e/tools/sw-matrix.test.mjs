import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SW_MATRIX, resolveMatrix, checkSwMatrix, readSwInfo, prevVersion, REPO_ROOT } from '../sw-matrix.mjs';
import { applySwOverride } from '../server.mjs';

function write(root, rel, content) {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, 'utf8');
}

function strictFixture({ spaceVersion = 'space-v7', spaceMode = 'immediate', parkVersion = 'park-v19', parkMode = 'immediate', parkPageHasCode = true } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-matrix-'));
  write(
    root,
    'space/sw.js',
    `const CACHE_VERSION = '${spaceVersion}';\nconst UPDATE_MODE = '${spaceMode}';\nself.addEventListener('message', (e) => { if (e.data?.type === 'GET_VERSION') e.ports[0]?.postMessage({ version: CACHE_VERSION, mode: UPDATE_MODE }); });\n`
  );
  write(root, 'space/index.html', '<script>if (waiting) { pendingWorker.postMessage({ type: "SKIP_WAITING" }); }</script>');
  write(
    root,
    'games/3d-park/sw.js',
    `const CACHE_VERSION = '${parkVersion}';\nconst UPDATE_MODE = '${parkMode}';\nself.addEventListener('message', (e) => { if (e.data?.type === 'GET_VERSION') e.ports[0]?.postMessage({ version: CACHE_VERSION, mode: UPDATE_MODE }); });\n`
  );
  write(root, 'games/3d-park/index.html', parkPageHasCode ? '<script>w.postMessage({ type: "SKIP_WAITING" });</script>' : '<script>/* no prompt */</script>');
  return root;
}

test('SW 参数表包含 home immediate、park-v19 immediate、park-v20 prompt(pending)', () => {
  const byId = Object.fromEntries(SW_MATRIX.map((r) => [r.id, r]));
  assert.equal(byId.home.toMode, 'immediate');
  assert.equal(byId.home.fromMode, 'immediate');
  assert.equal(byId.home.page, '/space/');
  assert.equal(byId['park-v19'].to, 'park-v19');
  assert.equal(byId['park-v19'].toMode, 'immediate');
  assert.equal(byId['park-v19'].page, '/games/3d-park/');
  assert.equal(byId['park-v20'].to, 'park-v20');
  assert.equal(byId['park-v20'].toMode, 'prompt');
  assert.equal(byId['park-v20'].pending, true);
});

test('resolveMatrix 从仓库真实 sw.js 解析 current / current-1', () => {
  const rows = resolveMatrix(REPO_ROOT);
  const home = rows.find((r) => r.id === 'home');
  const info = readSwInfo(REPO_ROOT, '/space/sw.js');
  assert.ok(info.version);
  assert.equal(home.to, info.version);
  assert.equal(home.from, prevVersion(info.version));
  assert.notEqual(home.from, home.to);
  assert.equal(prevVersion('park-v19'), 'park-v18');
});

test('当前仓库 sw.js 未暴露 UPDATE_MODE/GET_VERSION 时降级为 legacy 且不报错', () => {
  const res = checkSwMatrix(REPO_ROOT);
  assert.equal(res.ok, true);
  assert.equal(res.legacy, true);
  assert.ok(res.warnings.some((w) => /UPDATE_MODE/.test(w)));
});

test('一致性检查：严格模式下通过；模式不符/表没更新/prompt 缺页面代码均报错', () => {
  const okRoot = strictFixture();
  const ok = checkSwMatrix(okRoot);
  assert.equal(ok.legacy, false);
  assert.deepEqual(ok.issues, []);
  assert.equal(ok.ok, true);

  const modeMismatch = checkSwMatrix(strictFixture({ parkMode: 'prompt' }));
  assert.ok(modeMismatch.issues.some((i) => i.rule === 'sw-matrix/mode-mismatch'));

  const stalePending = checkSwMatrix(strictFixture({ parkVersion: 'park-v20', parkMode: 'immediate' }));
  assert.ok(stalePending.issues.some((i) => i.rule === 'sw-matrix/pending-stale'));

  const promptNoCode = checkSwMatrix(strictFixture({ parkMode: 'prompt', parkPageHasCode: false }));
  assert.ok(promptNoCode.issues.some((i) => i.rule === 'sw-matrix/prompt-page-code'));

  const promptWithCode = checkSwMatrix(strictFixture({ parkMode: 'prompt', parkPageHasCode: true }));
  assert.ok(!promptWithCode.issues.some((i) => i.rule === 'sw-matrix/prompt-page-code'));
  // 表里 park-v19 仍写 immediate，因此 prompt 模式会同时触发 mode-mismatch（符合预期）
  assert.ok(promptWithCode.issues.some((i) => i.rule === 'sw-matrix/mode-mismatch'));
});

test('applySwOverride：旧版 sw.js 注入 UPDATE_MODE/GET_VERSION 与模式开关', () => {
  const legacyPark = `const VERSION = 'v18-20261215';\nself.addEventListener('install', function (e) { e.waitUntil((async function () { await self.skipWaiting(); })()); });\nself.addEventListener('message', function (e) { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });\n`;
  const prompt = applySwOverride(legacyPark, { version: 'park-v20', mode: 'prompt' });
  assert.match(prompt, /const VERSION = 'park-v20';/);
  assert.match(prompt, /const UPDATE_MODE = 'prompt';/);
  assert.match(prompt, /if \(UPDATE_MODE === 'immediate'\) await self\.skipWaiting\(\);/);
  assert.match(prompt, /GET_VERSION/);
  assert.match(prompt, /if \(e\.data === 'SKIP_WAITING'\) self\.skipWaiting\(\);/);

  const immediate = applySwOverride(legacyPark, { version: 'park-v19', mode: 'immediate' });
  assert.match(immediate, /const UPDATE_MODE = 'immediate';/);
  assert.match(immediate, /self\.addEventListener\('install', \(event\) => \{ if \(UPDATE_MODE === 'immediate'\) event\.waitUntil\(self\.skipWaiting\(\)\); \}\);/);

  const native = `const CACHE_VERSION = 'space-v6';\nconst UPDATE_MODE = 'immediate';\nself.addEventListener('message', (e) => { if (e.data?.type === 'GET_VERSION') e.ports[0]?.postMessage({ version: CACHE_VERSION, mode: UPDATE_MODE }); });\n`;
  const out = applySwOverride(native, { version: 'space-v7', mode: 'prompt' });
  assert.match(out, /const CACHE_VERSION = 'space-v7';/);
  assert.match(out, /const UPDATE_MODE = 'prompt';/);
  assert.equal((out.match(/GET_VERSION/g) || []).length, 1);
  assert.ok(!out.includes('__e2e: GET_VERSION'));
  assert.throws(() => applySwOverride(native, { version: 'space-v7', mode: 'bad' }));
  assert.throws(() => applySwOverride(native, { version: 'bad version', mode: 'prompt' }));
});
