#!/usr/bin/env node
/**
 * SW 参数表一致性检查 CLI（与 specs/sw-consistency.spec.mjs 共用 sw-matrix.mjs 的逻辑）
 * 用法：node tools/check-sw-matrix.mjs [--root <repoRoot>]
 */
import path from 'node:path';
import { checkSwMatrix, REPO_ROOT } from '../sw-matrix.mjs';

let root = REPO_ROOT;
const args = process.argv.slice(2);
if (args[0] === '--root' && args[1]) root = path.resolve(args[1]);

const res = checkSwMatrix(root);
for (const w of res.warnings) console.log(`WARN ${w}`);
for (const i of res.issues) console.error(`ERROR [${i.rule}] ${i.message}`);
if (res.ok) {
  console.log(`sw-matrix/check: 通过${res.legacy ? '（legacy 过渡态：严格检查待 sw.js 暴露 UPDATE_MODE/GET_VERSION）' : ''}`);
  console.log(
    '参数表：\n' +
      res.rows
        .map((r) => `  - ${r.id}: ${r.from}(${r.fromMode}) -> ${r.to}(${r.toMode})${r.pending ? ' [pending]' : ''}`)
        .join('\n')
  );
  process.exit(0);
}
console.error(`sw-matrix/check: ${res.issues.length} 条违规`);
process.exit(1);
