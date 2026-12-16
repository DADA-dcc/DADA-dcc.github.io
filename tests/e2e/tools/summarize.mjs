#!/usr/bin/env node
/**
 * E2E 步骤摘要 + NDJSON 历史
 *
 * 用法：
 *   node tools/summarize.mjs <resultsDir> [history.ndjson]   # 夜间全量：输出 Markdown 并追加一行 NDJSON
 *   node tools/summarize.mjs <resultsDir> --pr               # PR：只列出重试后通过的 flaky，不读历史、不写 NDJSON
 *
 * 输入：resultsDir/main.json、sw.json、quarantine.json（Playwright JSON reporter 输出）
 * 输出：标准输出 Markdown（CI 里重定向进 $GITHUB_STEP_SUMMARY）
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { beijingToday, parseMeta } from './check-quarantine.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const E2E_DIR = path.resolve(HERE, '..');

const SECTION_DEFS = [
  { key: 'main', file: 'main.json', label: '主集' },
  { key: 'sw', file: 'sw.json', label: 'SW 参数表' },
  { key: 'quarantine', file: 'quarantine.json', label: '隔离区' },
];

export function sanitizeError(msg) {
  let s = String(msg || '').split('\n')[0].trim();
  s = s.replace(/([?&](?:token|key|sig|signature|auth|code|access_token|secret)=)[^&\s]+/gi, '$1***');
  s = s.replace(/(https?:\/\/[^\s?]+)\?[^\s]*/g, '$1?…');
  s = s.replace(/\b[A-Za-z0-9_-]{32,}\b/g, '***');
  return s.length > 120 ? s.slice(0, 117) + '...' : s;
}

function firstError(result) {
  if (!result) return '';
  const errs = result.errors || (result.error ? [result.error] : []);
  for (const e of errs) {
    const msg = e && (e.message || e.stack || (typeof e === 'string' ? e : ''));
    if (msg) return sanitizeError(msg);
  }
  return '';
}

/**
 * 解析 Playwright JSON 报告，按「文件 :: 标题路径 :: projectName」聚合。
 * repeat-each 下同一用例的每次重复在 JSON 里是 spec.tests 里的独立条目。
 */
export function parsePlaywrightReport(report) {
  const groups = new Map();
  let durationMs = 0;

  const walk = (suite, ancestors) => {
    const titlePath = suite.title ? [...ancestors, suite.title] : [...ancestors];
    const file = suite.file || '';
    const fileTitle = (suite.title || '').replace(/\\/g, '/');
    const pathTitles = titlePath.filter((t, i) => {
      if (i !== 0) return true;
      const n = String(t).replace(/\\/g, '/');
      return !(n === file || n.endsWith(file) || file.endsWith(n));
    });

    for (const spec of suite.specs || []) {
      const specFile = spec.file || file;
      const title = [...pathTitles, spec.title].join(' › ');
      const id = `${specFile}::${title}`;
      for (const t of spec.tests || []) {
        const project = t.projectName || t.projectId || 'unknown';
        const key = `${id}::${project}`;
        let g = groups.get(key);
        if (!g) {
          g = {
            key,
            id,
            file: specFile,
            title,
            project,
            pass: 0,
            fail: 0,
            skip: 0,
            errors: [],
            annotations: [],
            retriedFlaky: 0,
            retryNote: '',
          };
          groups.set(key, g);
        }
        for (const a of t.annotations || []) g.annotations.push(a);
        const results = t.results || [];
        if (!results.length) {
          if (t.status === 'skipped' || t.expectedStatus === 'skipped') g.skip++;
          continue;
        }
        let sawFail = false;
        let sawRetryPass = false;
        results.forEach((r, idx) => {
          if (typeof r.duration === 'number') durationMs += r.duration;
          for (const a of r.annotations || []) g.annotations.push(a);
          if (r.status === 'passed') {
            g.pass++;
            if (sawFail && idx > 0) sawRetryPass = true;
          } else if (r.status === 'skipped') {
            g.skip++;
          } else {
            g.fail++;
            sawFail = true;
            const err = firstError(r);
            if (err && g.errors.length < 3) g.errors.push(err);
          }
        });
        if (t.status === 'flaky' || sawRetryPass) {
          g.retriedFlaky++;
          g.retryNote = `第 ${results.length} 次通过`;
        }
      }
    }
    for (const child of suite.suites || []) walk(child, titlePath);
  };

  for (const suite of report.suites || []) walk(suite, []);
  const list = [...groups.values()].map((g) => ({ ...g, error: g.errors[0] || '' }));
  return { groups: list, durationMs };
}

export function classify(g) {
  if (g.pass + g.fail === 0) return 'skipped';
  if (g.fail === 0) return 'stable';
  if (g.pass > 0) return 'flaky';
  return 'failed';
}

function sectionStats(groups, durationMs) {
  const s = { total: groups.length, stable: 0, flaky: 0, failed: 0, skipped: 0, ms: Math.round(durationMs || 0) };
  for (const g of groups) s[classify(g)]++;
  return s;
}

function fmtDuration(ms) {
  if (!ms) return '0s';
  if (ms >= 60_000) return `${Math.round(ms / 60_000)}m`;
  if (ms >= 1000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.round(ms)}ms`;
}

function pct(n, total) {
  if (!total) return '0.0%';
  return `${((n / total) * 100).toFixed(1)}%`;
}

function loadSection(resultsDir, def) {
  const file = path.join(resultsDir, def.file);
  if (!fs.existsSync(file)) return { ...def, report: null, error: `缺少报告 ${def.file}` };
  try {
    const report = JSON.parse(fs.readFileSync(file, 'utf8'));
    const parsed = parsePlaywrightReport(report);
    return { ...def, report: parsed, error: null };
  } catch (e) {
    return { ...def, report: null, error: `报告解析失败 ${def.file}: ${e.message}` };
  }
}

function readHistory(historyFile) {
  if (!historyFile || !fs.existsSync(historyFile)) return [];
  const lines = fs
    .readFileSync(historyFile, 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const out = [];
  for (const line of lines) {
    try {
      out.push(JSON.parse(line));
    } catch {
      // 忽略坏行
    }
  }
  return out;
}

function hasEntry(arr, id, project) {
  return Array.isArray(arr) && arr.some((e) => e && e.id === id && e.project === project);
}

function getQuarantineMeta(group) {
  const ann = group.annotations.find((a) => a && a.type === 'quarantine');
  return ann ? parseMeta(ann.description) : {};
}

function rateOf(line) {
  const m = line && line.main;
  if (!m || !m.total) return null;
  return (m.flaky / m.total) * 100;
}

function median(nums) {
  if (!nums.length) return null;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function getCommit(env) {
  if (env.GITHUB_SHA) return String(env.GITHUB_SHA).slice(0, 7);
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: E2E_DIR, encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

function getPlaywrightVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(E2E_DIR, 'package.json'), 'utf8'));
    return pkg.devDependencies?.['@playwright/test'] || 'unknown';
  } catch {
    return 'unknown';
  }
}

export function buildNightlySummary({ resultsDir, historyFile = null, env = process.env, now = new Date() }) {
  const sections = {};
  for (const def of SECTION_DEFS) sections[def.key] = loadSection(resultsDir, def);

  const errors = SECTION_DEFS.map((d) => sections[d.key].error).filter(Boolean);
  const ok = errors.length === 0;
  const history = readHistory(historyFile);
  const recent = history.slice(-7);

  const stats = {};
  for (const def of SECTION_DEFS) {
    const s = sections[def.key];
    stats[def.key] = s.report
      ? sectionStats(s.report.groups, s.report.durationMs)
      : { total: 0, stable: 0, flaky: 0, failed: 0, skipped: 0, ms: 0 };
  }

  const mainGroups = sections.main.report ? sections.main.report.groups : [];
  const swGroups = sections.sw.report ? sections.sw.report.groups : [];
  const qGroups = sections.quarantine.report ? sections.quarantine.report.groups : [];

  const mainFlaky = mainGroups.filter((g) => classify(g) === 'flaky');
  const mainFailed = mainGroups.filter((g) => classify(g) === 'failed');
  const swFlaky = swGroups.filter((g) => classify(g) === 'flaky');
  const swFailed = swGroups.filter((g) => classify(g) === 'failed');

  const repeat = Math.max(3, ...[...mainGroups, ...swGroups, ...qGroups].map((g) => g.pass + g.fail));
  const today = beijingToday(now);
  const dateStr = today;
  const commit = getCommit(env);
  const enforce = String(env.ENFORCE ?? env.E2E_NIGHTLY_ENFORCE ?? '') === '1';

  const flakyRate = stats.main.total ? (stats.main.flaky / stats.main.total) * 100 : 0;
  const prevRate = history.length ? rateOf(history[history.length - 1]) : null;
  const medianRate = median(recent.map(rateOf).filter((v) => v !== null));

  const lines = [];
  lines.push(`## E2E 夜间全量 · ${dateStr}（北京时间） · commit ${commit} · repeat-each=${repeat} · retries=0`);
  lines.push('');
  lines.push('| 集合 | 用例×浏览器 | 稳定 | flaky | 失败(0/3) | 跳过 | 用时 |');
  lines.push('|---|---|---|---|---|---|---|');
  for (const def of SECTION_DEFS) {
    const s = stats[def.key];
    const sec = sections[def.key];
    if (sec.error) {
      lines.push(`| ${def.label} | — | — | — | — | — | — |`);
    } else {
      lines.push(`| ${def.label} | ${s.total} | ${s.stable} | ${s.flaky} | ${s.failed} | ${s.skipped} | ${fmtDuration(s.ms)} |`);
    }
  }
  lines.push('');
  const prevStr = prevRate === null ? '—' : `${prevRate.toFixed(1)}%`;
  const medStr = medianRate === null ? '—' : `${medianRate.toFixed(1)}%`;
  lines.push(`flaky 率（主集）：${flakyRate.toFixed(1)}%（昨晚 ${prevStr}，近 7 晚中位数 ${medStr}）`);
  lines.push(enforce ? '门禁：已开启（ENFORCE=1），存在 0/3 真失败将阻断' : '门禁：观察期，不阻断（ENFORCE 未开启）');
  for (const e of errors) lines.push(`> ⚠️ ${e}`);
  lines.push('');

  // 真失败
  lines.push('### 🔴 真失败（0/3）');
  lines.push('| 用例 | 浏览器 | 首条错误 | 连续失败晚数 |');
  lines.push('|---|---|---|---|');
  const allFailed = [...mainFailed, ...swFailed];
  for (const g of allFailed) {
    let streak = 1;
    for (let i = history.length - 1; i >= 0; i--) {
      if (hasEntry(history[i].failed, g.id, g.project)) streak++;
      else break;
    }
    lines.push(`| ${g.id} | ${g.project} | ${g.error.replace(/\|/g, '\\|')} | ${streak} |`);
  }
  lines.push('');

  // flaky
  lines.push('### 🟡 flaky');
  lines.push('| 用例 | 浏览器 | 通过 | 近 7 晚 flaky 次数 | 首条错误 |');
  lines.push('|---|---|---|---|---|');
  const allFlaky = [...mainFlaky, ...swFlaky];
  const flakyHistory = new Map();
  for (const g of allFlaky) {
    const nights = recent.filter((l) => hasEntry(l.flaky, g.id, g.project)).length;
    flakyHistory.set(`${g.id}::${g.project}`, nights);
    lines.push(`| ${g.id} | ${g.project} | ${g.pass}/${g.pass + g.fail} | ${nights} | ${g.error.replace(/\|/g, '\\|')} |`);
  }
  lines.push('');

  // 隔离区
  lines.push('### 🧪 隔离区');
  lines.push('| 用例 | 原因 | 到期 | 今晚 | 连续全绿 | 建议 |');
  lines.push('|---|---|---|---|---|---|');
  const suggestions = [];
  for (const g of qGroups) {
    const meta = getQuarantineMeta(g);
    const cls = classify(g);
    const total = g.pass + g.fail;
    let tonight;
    if (cls === 'failed') tonight = `**0/${total} ⚠️ 已从偶发恶化为坏了**`;
    else if (cls === 'skipped') tonight = 'skipped';
    else tonight = `${g.pass}/${total}`;
    let green = 0;
    if (cls === 'stable') {
      green = 1;
      for (let i = history.length - 1; i >= 0; i--) {
        const q = history[i].q;
        const hit = Array.isArray(q) && q.find((e) => e && e.id === g.id && e.project === g.project);
        if (hit && hit.pass >= (history[i].repeat || repeat)) green++;
        else break;
      }
    }
    const canRelease = cls === 'stable' && green >= 7;
    let advice = canRelease ? '✅ 可出隔离' : '继续观察';
    if (cls === 'failed') {
      advice = '⚠️ 隔离区出现 0/3：按准入规则不能隔离，请修复或 test.fixme() 关联 issue';
      suggestions.push(`隔离区出现 0/3（恶化成真失败）：${g.id}（${g.project}）`);
    } else if (canRelease) {
      suggestions.push(`可出隔离：${g.id}（${g.project}，连续 ${green} 晚全绿）`);
    }
    if (meta.until) {
      const days = Math.round((Date.parse(`${meta.until}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
      if (days < 0) suggestions.push(`隔离已过期：${g.id}（到期 ${meta.until}）`);
      else if (days <= 3) suggestions.push(`隔离即将到期（≤3 天）：${g.id}（到期 ${meta.until}）`);
    }
    lines.push(`| ${g.id} | ${meta.reason || '—'} | ${meta.until || '—'} | ${tonight} | ${green} | ${advice} |`);
  }
  lines.push('');

  for (const g of mainFlaky) {
    const nights = flakyHistory.get(`${g.id}::${g.project}`) || 0;
    if (nights >= 2) suggestions.push(`建议隔离：${g.id}（${g.project}，近 7 晚 flaky ${nights} 次）`);
  }
  lines.push('### 建议');
  if (suggestions.length) for (const s of suggestions) lines.push(`- ${s}`);
  else lines.push('- 无');
  lines.push('');

  const ndjson = {
    at: now.toISOString(),
    commit,
    pw: getPlaywrightVersion(),
    repeat,
    main: stats.main,
    sw: stats.sw,
    quarantine: stats.quarantine,
    flaky: mainFlaky.map((g) => ({ id: g.id, project: g.project, pass: g.pass })),
    failed: mainFailed.map((g) => ({ id: g.id, project: g.project, pass: g.pass })),
    q: qGroups.map((g) => ({ id: g.id, project: g.project, pass: g.pass })),
    ok,
    err: errors.length ? errors.join('; ') : null,
  };

  if (historyFile) {
    fs.mkdirSync(path.dirname(historyFile), { recursive: true });
    fs.appendFileSync(historyFile, JSON.stringify(ndjson) + '\n', 'utf8');
  }

  return { markdown: lines.join('\n'), ndjson, ok };
}

export function buildPrSummary({ resultsDir, env = process.env, now = new Date() }) {
  const prFile = path.join(resultsDir, 'pr.json');
  const fallback = path.join(resultsDir, 'main.json');
  const file = fs.existsSync(prFile) ? prFile : fallback;
  const lines = [];
  const commit = getCommit(env);
  const today = beijingToday(now);
  lines.push(`## E2E PR · ${today}（北京时间） · commit ${commit} · retries=1`);
  lines.push('');
  if (!fs.existsSync(file)) {
    lines.push('> ⚠️ 缺少 PR 测试报告（pr.json / main.json）');
    return { markdown: lines.join('\n'), ok: false };
  }
  let parsed;
  try {
    parsed = parsePlaywrightReport(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch (e) {
    lines.push(`> ⚠️ PR 测试报告解析失败：${e.message}`);
    return { markdown: lines.join('\n'), ok: false };
  }
  const retried = parsed.groups.filter((g) => g.retriedFlaky > 0);
  if (!retried.length) {
    lines.push('无重试后通过的 flaky 用例。');
    return { markdown: lines.join('\n'), ok: true };
  }
  lines.push('### 🟡 重试后才通过（flaky）');
  lines.push('| 用例 | 浏览器 | 首次失败 | 重试结果 |');
  lines.push('|---|---|---|---|');
  for (const g of retried) {
    lines.push(`| ${g.id} | ${g.project} | ${g.error.replace(/\|/g, '\\|')} | ${g.retryNote || '重试后通过'} |`);
  }
  lines.push('');
  return { markdown: lines.join('\n'), ok: true };
}

function parseArgs(argv) {
  const opts = { pr: false, resultsDir: 'results', historyFile: null };
  const pos = [];
  for (const a of argv) {
    if (a === '--pr') opts.pr = true;
    else pos.push(a);
  }
  if (pos[0]) opts.resultsDir = pos[0];
  if (pos[1]) opts.historyFile = pos[1];
  return opts;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.pr) {
    const res = buildPrSummary({ resultsDir: opts.resultsDir });
    process.stdout.write(res.markdown + '\n');
    if (!res.ok) process.exitCode = 1;
  } else {
    const res = buildNightlySummary({ resultsDir: opts.resultsDir, historyFile: opts.historyFile });
    process.stdout.write(res.markdown + '\n');
  }
}
