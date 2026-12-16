#!/usr/bin/env node
/**
 * 夜间门禁：主集或 SW 参数表里出现任何「用例 × 浏览器」0/3（真失败）即失败。
 * - flaky（1/3、2/3）与 skipped 永远不让任务失败；
 * - 隔离区不参与门禁；
 * - ENFORCE !== '1' 时为观察期：只打印，退出码 0。
 *
 * 用法：node tools/gate.mjs results/main.json results/sw.json
 */
import fs from 'node:fs';
import { parsePlaywrightReport, classify } from './summarize.mjs';

export function evaluateGate(reportFiles, { enforce = false } = {}) {
  const failures = [];
  const errors = [];
  for (const file of reportFiles) {
    if (!fs.existsSync(file)) {
      errors.push(`缺少报告 ${file}`);
      continue;
    }
    let parsed;
    try {
      parsed = parsePlaywrightReport(JSON.parse(fs.readFileSync(file, 'utf8')));
    } catch (e) {
      errors.push(`报告解析失败 ${file}: ${e.message}`);
      continue;
    }
    for (const g of parsed.groups) {
      if (classify(g) === 'failed') {
        failures.push({ file, id: g.id, project: g.project, pass: g.pass, fail: g.fail, error: g.error });
      }
    }
  }
  const blocking = enforce && (failures.length > 0 || errors.length > 0);
  return { ok: failures.length === 0 && errors.length === 0, blocking, failures, errors, enforce };
}

if (process.argv[1] && process.argv[1].endsWith('gate.mjs')) {
  const files = process.argv.slice(2);
  if (!files.length) {
    console.error('用法: node tools/gate.mjs <report1.json> [report2.json ...]');
    process.exit(2);
  }
  const enforce = String(process.env.ENFORCE ?? process.env.E2E_NIGHTLY_ENFORCE ?? '') === '1';
  const res = evaluateGate(files, { enforce });
  for (const e of res.errors) console.log(`门禁警告：${e}`);
  if (res.failures.length) {
    console.log(`门禁发现 ${res.failures.length} 个 0/3 真失败：`);
    for (const f of res.failures) console.log(`  - ${f.id} [${f.project}] ${f.pass}/${f.pass + f.fail} | ${f.error}`);
  } else if (!res.errors.length) {
    console.log('门禁：未发现 0/3 真失败');
  }
  if (enforce) {
    console.log(res.blocking ? '门禁：已开启（ENFORCE=1），阻断本次任务（exit 1）' : '门禁：已开启（ENFORCE=1），通过');
  } else {
    console.log('门禁：观察期，不阻断（ENFORCE 未开启，exit 0）');
  }
  process.exit(res.blocking ? 1 : 0);
}
