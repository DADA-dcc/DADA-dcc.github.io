#!/usr/bin/env node
/**
 * csp-sweep 违规聚合：读取 Playwright JSON 报告里的 csp annotation，
 * 按 disposition、页面类型、指令、blocked、src:line 去重，统计重复命中，
 * 区分 WAF 质询与页面异常，并将 report-only 签名与已知违规台账对比。
 *
 * 用法：node tools/csp-aggregate.mjs <results/main.json> [out/csp-report.json] [known-violations.json]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const OWN_HOSTS = new Set(['xs06.is-a.dev', '127.0.0.1', 'localhost']);

function normalizeUri(value) {
  const raw = String(value || '');
  if (!raw || raw === 'inline' || raw === 'eval') return raw;
  if (raw.startsWith('blob:')) return 'blob:';
  if (raw.startsWith('data:')) return 'data:';
  try {
    const u = new URL(raw);
    if (!/^https?:$/.test(u.protocol)) return raw.split(/[?#]/)[0];
    if (OWN_HOSTS.has(u.hostname)) return u.pathname;
    return u.origin + u.pathname;
  } catch {
    return raw;
  }
}

function normalizedViolation(v) {
  return {
    disposition: v.disposition || 'report',
    directive: v.dir || '',
    blocked: normalizeUri(v.blocked),
    source: normalizeUri(v.src),
    line: v.line ?? null,
    sample: v.sample ? String(v.sample).slice(0, 60) : '',
  };
}

function signatureKey(type, v) {
  return [v.disposition, type, v.directive, v.blocked, v.source, v.line ?? ''].join('|');
}

function ledgerMatches(entry, signature) {
  const fields = [
    entry.pageType || 'default',
    entry.directive || '',
    normalizeUri(entry.blocked),
    normalizeUri(entry.source),
  ];
  const actual = [
    signature.type,
    signature.directive,
    signature.blocked,
    signature.source,
  ];
  if (entry.lineMatch !== 'any') {
    fields.push(entry.line ?? null);
    actual.push(signature.line ?? null);
  }
  if (fields.some((value, index) => value !== actual[index])) return false;
  if (entry.lineMatch === 'any') {
    // 无 sample 不放行：any 仅容忍同一脚本前缀的行号漂移，避免吸收同页新增 inline。
    if (!entry.sample || !signature.samples.some((sample) => sample.startsWith(entry.sample))) return false;
  }
  return signature.runs.some((run) => (
    (!entry.path || entry.path === run.path) && (!entry.browser || entry.browser === run.browser)
  ));
}

export function collectCspAnnotations(report) {
  const records = [];
  const seen = new Set();
  const pushAnn = (a, projectName) => {
    if (!a || a.type !== 'csp') return;
    let data;
    try {
      data = JSON.parse(a.description);
    } catch {
      return;
    }
    const key = `${data.path}|${data.sw ? 1 : 0}|${data.browser || projectName}|${data.repeat}|${JSON.stringify(data.v || [])}`;
    if (seen.has(key)) return;
    seen.add(key);
    records.push({
      ...data,
      t: data.t || 'default',
      browser: data.browser || projectName || 'unknown',
      v: data.v || [],
    });
  };
  const walk = (suite) => {
    for (const spec of suite.specs || []) {
      for (const t of spec.tests || []) {
        for (const a of t.annotations || []) pushAnn(a, t.projectName);
        for (const r of t.results || []) {
          for (const a of r.annotations || []) pushAnn(a, t.projectName);
        }
      }
    }
    for (const c of suite.suites || []) walk(c);
  };
  for (const s of report.suites || []) walk(s);
  return records;
}

export function aggregateCspReport(report, { ledger = {}, completeScan = true } = {}) {
  const records = collectCspAnnotations(report);
  const runKeyOf = (r) => `${r.path}${r.sw ? '#sw' : ''}@@${r.browser}`;
  const runs = new Map();
  for (const r of records) {
    const k = runKeyOf(r);
    if (!runs.has(k)) runs.set(k, { key: k, path: r.path, browser: r.browser, sw: !!r.sw, repeats: new Set() });
    runs.get(k).repeats.add(r.repeat);
  }

  const sigMap = new Map();
  for (const r of records) {
    const rk = runKeyOf(r);
    const seenInRepeat = new Set();
    for (const raw of r.v) {
      const v = normalizedViolation(raw);
      const sig = signatureKey(r.t, v);
      if (seenInRepeat.has(sig)) continue;
      seenInRepeat.add(sig);
      let e = sigMap.get(sig);
      if (!e) {
        e = {
          key: sig,
          type: r.t,
          ...v,
          samples: new Set(),
          runHits: new Map(),
        };
        sigMap.set(sig, e);
      }
      if (v.sample) e.samples.add(v.sample);
      if (!e.runHits.has(rk)) e.runHits.set(rk, new Set());
      e.runHits.get(rk).add(r.repeat);
    }
  }

  const signatures = [...sigMap.values()]
    .map((e) => {
      const detailRuns = [...runs.values()]
        .filter((run) => e.runHits.has(run.key))
        .map((run) => {
          const hits = e.runHits.get(run.key).size;
          const total = run.repeats.size;
          return { path: run.path, browser: run.browser, sw: run.sw, hits, total, partial: hits > 0 && hits < total };
        });
      return {
        key: e.key,
        type: e.type,
        disposition: e.disposition,
        directive: e.directive,
        blocked: e.blocked,
        source: e.source,
        line: e.line,
        hits: detailRuns.reduce((n, r) => n + r.hits, 0),
        partial: detailRuns.some((r) => r.partial),
        samples: [...e.samples],
        runs: detailRuns,
      };
    })
    .sort((a, b) => (b.hits - a.hits) || a.key.localeCompare(b.key));

  const known = Array.isArray(ledger.violations) ? ledger.violations : [];
  const reportOnly = signatures.filter((s) => s.disposition !== 'enforce');
  const newViolations = reportOnly.filter((s) => !known.some((entry) => ledgerMatches(entry, s)));
  const observedTypes = new Set(records.map((r) => r.t));
  const observedBrowsers = new Set(records.map((r) => r.browser));
  const observedPaths = new Set(records.map((r) => r.path));
  const missingViolations = completeScan ? known.filter((entry) => {
    if (!observedTypes.has(entry.pageType || 'default')) return false;
    if (entry.browser && !observedBrowsers.has(entry.browser)) return false;
    if (entry.path && !observedPaths.has(entry.path)) return false;
    return !reportOnly.some((signature) => ledgerMatches(entry, signature));
  }) : [];

  const challenges = records.filter((r) => r.challenge);
  const notReady = records.filter((r) => !r.challenge && (
    r.status === 'error' || r.status === 'not-ready' || String(r.status).startsWith('http-')
  ));
  const repeat = Math.max(1, ...[...runs.values()].map((r) => r.repeats.size));
  const metaWarnings = records.flatMap((r) => (r.metaWarnings || []).map((warning) => ({
    path: r.path,
    browser: r.browser,
    repeat: r.repeat,
    ...warning,
  })));
  const drifts = records.filter((r) => r.drift).map((r) => ({
    path: r.path,
    browser: r.browser,
    repeat: r.repeat,
    policyGroup: r.policyGroup,
    actual: r.drift.actual,
    expected: r.drift.expected,
  }));

  return {
    generatedAt: new Date().toISOString(),
    modes: [...new Set(records.map((r) => r.mode || 'live-inject'))],
    runs: [...runs.values()].map((r) => ({ path: r.path, browser: r.browser, sw: r.sw, repeats: r.repeats.size })),
    repeat,
    records: records.length,
    signatures,
    enforcedSignatures: signatures.filter((s) => s.disposition === 'enforce'),
    reportOnlySignatures: reportOnly,
    partialSignatures: signatures.filter((s) => s.partial),
    ledger: {
      known: known.length,
      completeScan,
      newViolations,
      missingViolations,
    },
    metaWarnings,
    drifts,
    challenges: challenges.map((r) => ({
      path: r.path,
      browser: r.browser,
      repeat: r.repeat,
      status: r.status,
      finalUrl: r.finalUrl,
      title: r.title,
      error: r.error || null,
    })),
    notReady: notReady.map((r) => ({
      path: r.path,
      browser: r.browser,
      repeat: r.repeat,
      status: r.status,
      finalUrl: r.finalUrl,
      title: r.title,
      error: r.error || null,
    })),
  };
}

function signatureLabel(s) {
  return `${s.type} ${s.directive} ${s.blocked || '(empty)'} ${s.source || '(inline)'}:${s.line ?? ''}`;
}

export function renderCspMarkdown(agg) {
  const lines = [];
  lines.push('### csp-sweep 违规聚合（按签名去重）');
  lines.push('');
  if (!agg.records) {
    lines.push('本次报告中没有 csp-sweep annotation（可能未运行 @csp 用例）。');
    return lines.join('\n');
  }
  lines.push(`- 模式：${agg.modes.join(', ')}`);
  lines.push(
    `- 运行 ${agg.records} 次页面×浏览器×重复（repeat=${agg.repeat}，共 ${agg.runs.length} 个页面×浏览器组合）`
  );
  lines.push(`- 违规签名 ${agg.signatures.length} 个；仅在部分重复中出现 ${agg.partialSignatures.length} 个`);
  lines.push(
    `- 强制 ${agg.enforcedSignatures.length} 个，只报告 ${agg.reportOnlySignatures.length} 个；` +
    `meta 指令警告 ${agg.metaWarnings.length} 条；响应头漂移 ${agg.drifts.length} 个`
  );
  lines.push(`- 疑似 WAF 质询 ${agg.challenges.length} 次；页面未就绪/错误 ${agg.notReady.length} 次`);
  lines.push(
    `- 台账已登记 ${agg.ledger.known} 条；新增只报告 ${agg.ledger.newViolations.length} 个；` +
    `本次未复现 ${agg.ledger.missingViolations.length} 条`
  );
  lines.push('');
  if (agg.signatures.length) {
    lines.push('| 生效方式 | 类型 | 指令 | 拦截源 | 位置 | 出现次数 | 重复命中 | 备注 |');
    lines.push('|---|---|---|---|---|---|---|---|');
    for (const s of agg.signatures) {
      const hitStr = s.runs
        .map((r) => `${r.path}${r.sw ? '(sw)' : ''}@${r.browser} ${r.hits}/${r.total}`)
        .join('; ')
        .replace(/\|/g, '\\|');
      const note = s.partial ? '⚠️ 部分重复出现（时序/懒加载相关）' : '全部重复出现';
      const loc = `${s.source || '(inline)'}:${s.line ?? ''}`.replace(/\|/g, '\\|');
      const disposition = s.disposition === 'enforce' ? '强制' : '只报告';
      const blocked = s.blocked.replace(/\|/g, '\\|');
      const cells = [disposition, s.type, s.directive, blocked, loc, s.hits, hitStr, note];
      lines.push(`| ${cells.join(' | ')} |`);
    }
    lines.push('');
  }
  if (agg.ledger.newViolations.length) {
    lines.push('#### ⚠️ 新增 Report-Only 违规（只告警，不阻断）');
    for (const s of agg.ledger.newViolations) lines.push(`- ${signatureLabel(s)}`);
    lines.push('');
  }
  if (agg.ledger.missingViolations.length) {
    lines.push('#### 台账条目本次未复现（可人工核实后清理）');
    for (const entry of agg.ledger.missingViolations) {
      const prefix = `${entry.pageType || 'default'} ${entry.directive || ''} ${entry.blocked || ''}`;
      lines.push(`- ${prefix} ${entry.source || '(inline)'}:${entry.line ?? ''}`);
    }
    lines.push('');
  }
  if (agg.drifts.length) {
    lines.push('#### Report-Only 响应头漂移');
    for (const d of agg.drifts) lines.push(`- ${d.path}@${d.browser}：实际响应头与 ${d.policyGroup} 策略文件不一致`);
    lines.push('');
  }
  if (agg.metaWarnings.length) {
    lines.push('#### meta CSP 控制台警告');
    for (const warning of agg.metaWarnings) {
      lines.push(`- ${warning.path}@${warning.browser}：${warning.text.replace(/\|/g, '\\|')}`);
    }
    lines.push('');
  }
  if (agg.challenges.length || agg.notReady.length) {
    lines.push('#### 疑似 WAF 质询 / 页面未就绪');
    lines.push('| 类别 | 路径 | 浏览器 | 第几次 | 状态 | 最终 URL | 标题/错误 |');
    lines.push('|---|---|---|---|---|---|---|');
    for (const c of agg.challenges) {
      const title = (c.title || c.error || '—').replace(/\|/g, '\\|');
      const cells = ['疑似 WAF 质询', c.path, c.browser, c.repeat, c.status, c.finalUrl || '—', title];
      lines.push(`| ${cells.join(' | ')} |`);
    }
    for (const c of agg.notReady) {
      const title = (c.error || c.title || '—').replace(/\|/g, '\\|');
      const cells = ['页面未就绪', c.path, c.browser, c.repeat, c.status, c.finalUrl || '—', title];
      lines.push(`| ${cells.join(' | ')} |`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (!args.length) {
    console.error('用法: node tools/csp-aggregate.mjs <main.json> [out.json] [known-violations.json]');
    process.exit(2);
  }
  const input = args[0];
  const output = args[1];
  if (!fs.existsSync(input)) {
    console.log('### csp-sweep 违规聚合（按签名去重）\n\n> ⚠️ 缺少主集报告，跳过 csp-sweep 聚合');
    process.exit(0);
  }
  let report;
  try {
    report = JSON.parse(fs.readFileSync(input, 'utf8'));
  } catch (e) {
    console.log(`### csp-sweep 违规聚合（按签名去重）\n\n> ⚠️ 报告解析失败：${e.message}`);
    process.exit(0);
  }
  const ledgerPath = args[2] || process.env.CSP_KNOWN ||
    path.join(REPO_ROOT, 'ops/csp/known-violations.json');
  const ledger = fs.existsSync(ledgerPath)
    ? JSON.parse(fs.readFileSync(ledgerPath, 'utf8'))
    : { violations: [] };
  const completeScan = !process.env.CSP_PAGES && !Number(process.env.CSP_MAX_PAGES || 0);
  const agg = aggregateCspReport(report, { ledger, completeScan });
  if (output) {
    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(output, JSON.stringify(agg, null, 2), 'utf8');
  }
  process.stdout.write(renderCspMarkdown(agg) + '\n');
  for (const s of agg.ledger.newViolations) {
    console.error(`::warning::CSP Report-Only 新违规（不阻断）：${signatureLabel(s)}`);
  }
  for (const entry of agg.ledger.missingViolations) {
    console.error(`::warning::CSP 台账条目本次未复现，可人工清理：${entry.pageType || 'default'} ${entry.directive || ''} ${entry.blocked || ''}`);
  }
}
