#!/usr/bin/env node
/**
 * csp-sweep 违规聚合：读取 Playwright JSON 报告里的 csp annotation，
 * 按签名 (类型, 指令, blocked, src:line) 去重，统计每个签名在 repeat-each=3 里的命中次数，
 * 单独列出只在 1/3 或 2/3 重复中出现的签名，并区分「被 WAF 质询」与「页面真的坏了」。
 *
 * 用法：node tools/csp-aggregate.mjs <results/main.json> [out/csp-sweep.json]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const sigOf = (v) => `${v.dir || ''}|${v.blocked || ''}|${v.src || ''}:${v.line ?? ''}`;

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
    records.push({ ...data, browser: data.browser || projectName || 'unknown', v: data.v || [] });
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

export function aggregateCspReport(report) {
  const records = collectCspAnnotations(report);
  const runKeyOf = (r) => `${r.path}${r.sw ? '#sw' : ''}@@${r.browser}`;
  const runs = new Map(); // runKey -> { path, browser, sw, repeats: Set }
  for (const r of records) {
    const k = runKeyOf(r);
    if (!runs.has(k)) runs.set(k, { key: k, path: r.path, browser: r.browser, sw: !!r.sw, repeats: new Set() });
    runs.get(k).repeats.add(r.repeat);
  }

  const sigMap = new Map(); // sig -> { type, dir, blocked, src, line, samples:Set, runHits: Map<runKey, Set<repeat>> }
  for (const r of records) {
    const rk = runKeyOf(r);
    const seenInRepeat = new Set();
    for (const v of r.v) {
      const sig = sigOf(v);
      if (seenInRepeat.has(sig)) continue;
      seenInRepeat.add(sig);
      let e = sigMap.get(sig);
      if (!e) {
        e = {
          key: sig,
          type: r.t,
          directive: v.dir || '',
          blocked: v.blocked || '',
          source: v.src || '',
          line: v.line ?? null,
          samples: new Set(),
          runHits: new Map(),
        };
        sigMap.set(sig, e);
      }
      if (v.sample) e.samples.add(String(v.sample).slice(0, 60));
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

  const challenges = records.filter((r) => r.challenge);
  const notReady = records.filter((r) => !r.challenge && (r.status === 'error' || r.status === 'not-ready' || String(r.status).startsWith('http-')));
  const repeat = Math.max(1, ...[...runs.values()].map((r) => r.repeats.size));

  return {
    generatedAt: new Date().toISOString(),
    runs: [...runs.values()].map((r) => ({ path: r.path, browser: r.browser, sw: r.sw, repeats: r.repeats.size })),
    repeat,
    records: records.length,
    signatures,
    partialSignatures: signatures.filter((s) => s.partial),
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

export function renderCspMarkdown(agg) {
  const lines = [];
  lines.push('### csp-sweep 违规聚合（按签名去重）');
  lines.push('');
  if (!agg.records) {
    lines.push('本次报告中没有 csp-sweep annotation（可能未运行 @csp 用例）。');
    return lines.join('\n');
  }
  lines.push(
    `- 运行 ${agg.records} 次页面×浏览器×重复（repeat=${agg.repeat}，共 ${agg.runs.length} 个页面×浏览器组合）`
  );
  lines.push(
    `- 违规签名 ${agg.signatures.length} 个；仅在部分重复中出现 ${agg.partialSignatures.length} 个`
  );
  lines.push(`- 疑似 WAF 质询 ${agg.challenges.length} 次；页面未就绪/错误 ${agg.notReady.length} 次`);
  lines.push('');
  if (agg.signatures.length) {
    lines.push('| 类型 | 指令 | 拦截源 | 位置 | 出现次数 | 重复命中 | 备注 |');
    lines.push('|---|---|---|---|---|---|---|');
    for (const s of agg.signatures) {
      const hitStr = s.runs
        .map((r) => `${r.path}${r.sw ? '(sw)' : ''}@${r.browser} ${r.hits}/${r.total}`)
        .join('; ')
        .replace(/\|/g, '\\|');
      const note = s.partial ? '⚠️ 部分重复出现（时序/懒加载相关）' : '全部重复出现';
      const loc = `${s.source || '(inline)'}:${s.line ?? ''}`.replace(/\|/g, '\\|');
      lines.push(
        `| ${s.type} | ${s.directive} | ${s.blocked.replace(/\|/g, '\\|')} | ${loc} | ${s.hits} | ${hitStr} | ${note} |`
      );
    }
    lines.push('');
  }
  if (agg.challenges.length || agg.notReady.length) {
    lines.push('#### 疑似 WAF 质询 / 页面未就绪');
    lines.push('| 类别 | 路径 | 浏览器 | 第几次 | 状态 | 最终 URL | 标题/错误 |');
    lines.push('|---|---|---|---|---|---|---|');
    for (const c of agg.challenges) {
      lines.push(
        `| 疑似 WAF 质询 | ${c.path} | ${c.browser} | ${c.repeat} | ${c.status} | ${c.finalUrl || '—'} | ${(c.title || c.error || '—').replace(/\|/g, '\\|')} |`
      );
    }
    for (const c of agg.notReady) {
      lines.push(
        `| 页面未就绪 | ${c.path} | ${c.browser} | ${c.repeat} | ${c.status} | ${c.finalUrl || '—'} | ${(c.error || c.title || '—').replace(/\|/g, '\\|')} |`
      );
    }
    lines.push('');
  }
  return lines.join('\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (!args.length) {
    console.error('用法: node tools/csp-aggregate.mjs <main.json> [out.json]');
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
  const agg = aggregateCspReport(report);
  if (output) {
    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(output, JSON.stringify(agg, null, 2), 'utf8');
  }
  process.stdout.write(renderCspMarkdown(agg) + '\n');
}
