#!/usr/bin/env node
/**
 * @quarantine 隔离区规则检查（PR CI 级别 E）
 *
 * 用法：
 *   node tools/check-quarantine.mjs                  # 现场执行 playwright test --list 获取清单
 *   node tools/check-quarantine.mjs --input list.json
 *   node tools/check-quarantine.mjs --today 2026-12-20
 *
 * 规则：
 *   quarantine/meta            必须有 type='quarantine' 的 annotation，且 since/until/issue/reason 齐全
 *   quarantine/expired         until 早于今天（Asia/Shanghai）即报错
 *   quarantine/max-days        until - since 不超过 21 天
 *   quarantine/cap             隔离中的「用例」数不超过 max(3, 总数的 5%)
 *   quarantine/tag-consistency 有 @quarantine 标签就必须有 annotation，反之亦然
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const E2E_DIR = path.resolve(HERE, '..');

export function beijingToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(now);
}

function collectCases(listJson) {
  const cases = [];
  const walk = (suite, ancestors) => {
    const titlePath = suite.title ? [...ancestors, suite.title] : [...ancestors];
    for (const spec of suite.specs || []) {
      const file = spec.file || suite.file || '';
      // 去掉顶层文件套件标题（等于 file 或 file 的路径形态）
      const pathTitles = titlePath.filter((t, i) => !(i === 0 && (t === file || file.endsWith(t) || t.endsWith(file))));
      const annotations = [];
      for (const t of spec.tests || []) {
        for (const a of t.annotations || []) annotations.push(a);
      }
      cases.push({
        id: `${file}::${[...pathTitles, spec.title].join(' › ')}`,
        file,
        title: spec.title,
        titlePath: [...pathTitles, spec.title],
        tags: (spec.tags || []).map((t) => String(t).replace(/^@/, '')),
        annotations,
      });
    }
    for (const child of suite.suites || []) walk(child, titlePath);
  };
  for (const suite of listJson.suites || []) walk(suite, []);
  // 同一用例只保留一条（不同 project 在 spec.tests 里，不在 cases 重复）
  const map = new Map();
  for (const c of cases) if (!map.has(c.id)) map.set(c.id, c);
  return [...map.values()];
}

export function parseMeta(description) {
  const meta = {};
  const parts = String(description || '').split(/\s+(?=[A-Za-z_][A-Za-z0-9_]*=)/);
  for (const part of parts) {
    const m = part.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/s);
    if (m) meta[m[1]] = m[2].trim();
  }
  return meta;
}

function isValidDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function daysBetween(a, b) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
}

export function validateQuarantine(listJson, { today = beijingToday() } = {}) {
  const cases = collectCases(listJson);
  const violations = [];
  const add = (rule, c, message) => violations.push({ rule, id: c.id, message });

  const total = cases.length;
  const cap = Math.max(3, Math.floor(total * 0.05));
  const quarantined = [];

  for (const c of cases) {
    const hasTag = c.tags.includes('quarantine');
    const qAnnotations = c.annotations.filter((a) => a && a.type === 'quarantine');
    const hasAnnotation = qAnnotations.length > 0;

    if (hasTag !== hasAnnotation) {
      add(
        'quarantine/tag-consistency',
        c,
        hasTag ? '有 @quarantine 标签但缺少 type=quarantine 的 annotation' : '有 quarantine annotation 但缺少 @quarantine 标签'
      );
    }
    if (!hasTag && !hasAnnotation) continue;
    quarantined.push(c);

    if (qAnnotations.length !== 1) {
      if (qAnnotations.length > 1) add('quarantine/meta', c, '存在多个 quarantine annotation，只能有一个');
      continue;
    }
    const meta = parseMeta(qAnnotations[0].description);
    const missing = ['since', 'until', 'issue', 'reason'].filter((k) => !meta[k]);
    if (missing.length) {
      add('quarantine/meta', c, `quarantine annotation 缺少字段：${missing.join(', ')}`);
      continue;
    }
    if (!isValidDate(meta.since) || !isValidDate(meta.until)) {
      add('quarantine/meta', c, `日期格式非法（需 YYYY-MM-DD）：since=${meta.since} until=${meta.until}`);
      continue;
    }
    if (meta.until < today) {
      add('quarantine/expired', c, `until=${meta.until} 早于今天 ${today}（北京时间），到期必须处理：修复出隔离或续期并写明理由`);
    }
    const span = daysBetween(meta.since, meta.until);
    if (span < 0) {
      add('quarantine/max-days', c, `until=${meta.until} 早于 since=${meta.since}`);
    } else if (span > 21) {
      add('quarantine/max-days', c, `隔离周期 ${span} 天超过 21 天上限（since=${meta.since} until=${meta.until}）`);
    }
  }

  if (quarantined.length > cap) {
    violations.push({
      rule: 'quarantine/cap',
      id: '(cap)',
      message: `隔离中的用例数 ${quarantined.length} 超过上限 ${cap}（max(3, 总数 ${total} 的 5%)）`,
    });
  }

  return { ok: violations.length === 0, today, total, cap, quarantined: quarantined.length, violations };
}

function runPlaywrightList() {
  const cli = path.join(E2E_DIR, 'node_modules', '@playwright', 'test', 'cli.js');
  const stdout = execFileSync(process.execPath, [cli, 'test', '--list', '--reporter=json'], {
    cwd: E2E_DIR,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return JSON.parse(stdout);
}

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--input') opts.input = argv[++i];
    else if (a === '--today') opts.today = argv[++i];
  }
  return opts;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const opts = parseArgs(process.argv.slice(2));
  let listJson;
  try {
    listJson = opts.input ? JSON.parse(fs.readFileSync(opts.input, 'utf8')) : runPlaywrightList();
  } catch (e) {
    console.error('check-quarantine: 无法获取测试清单：' + (e && e.message ? e.message : e));
    process.exit(2);
  }
  const today = opts.today || process.env.E2E_TODAY || beijingToday();
  const result = validateQuarantine(listJson, { today });
  console.log(
    `quarantine/check: 隔离用例 ${result.quarantined} / 总用例 ${result.total}（上限 ${result.cap}） · 今天 ${result.today}（北京时间）`
  );
  if (!result.ok) {
    console.error(`发现 ${result.violations.length} 条隔离区规则违规：`);
    for (const v of result.violations) console.error(`  [${v.rule}] ${v.id}: ${v.message}`);
    process.exit(1);
  }
  console.log('quarantine/check: 全部规则通过');
}
