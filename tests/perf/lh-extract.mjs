import fs from 'node:fs';
import path from 'node:path';

const directory = path.resolve(process.argv[2] || 'perf/baseline/w7/lh');
const pageOrder = ['home', 'notes', 'mecha', 'park'];
const auditFields = [
  ['fcp', 'first-contentful-paint'],
  ['lcp', 'largest-contentful-paint'],
  ['tbt', 'total-blocking-time'],
  ['cls', 'cumulative-layout-shift'],
  ['si', 'speed-index'],
  ['bytes', 'total-byte-weight'],
];

function listJson(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) return listJson(fullPath);
    return entry.isFile() && entry.name.endsWith('.json') ? [fullPath] : [];
  });
}

function numeric(report, auditName) {
  const value = report.audits?.[auditName]?.numericValue;
  return Number.isFinite(value) ? value : null;
}

function readReport(file) {
  const match = path.basename(file).match(/^(home|notes|mecha|park)-(\d+)(?:\.report)?\.json$/);
  if (!match) return null;
  const report = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!report.categories?.performance || !report.audits) return null;
  const row = {
    page: match[1],
    run: Number(match[2]),
    file,
    perf: Number.isFinite(report.categories.performance.score)
      ? report.categories.performance.score * 100 : null,
    lighthouseVersion: report.lighthouseVersion || null,
    chrome: report.environment?.hostUserAgent || null,
    benchmarkIndex: Number.isFinite(report.environment?.benchmarkIndex)
      ? report.environment.benchmarkIndex : null,
    timings: (report.audits['user-timings']?.details?.items || [])
      .filter((item) => typeof item.name === 'string' && item.name.startsWith('xs:'))
      .map((item) => ({
        name: item.name,
        startTime: Number.isFinite(item.startTime) ? item.startTime : null,
        duration: Number.isFinite(item.duration) ? item.duration : null,
      })),
  };
  for (const [field, auditName] of auditFields) row[field] = numeric(report, auditName);
  return row;
}

function stats(rows, field) {
  const values = rows.map((row) => row[field]).filter(Number.isFinite).sort((a, b) => a - b);
  if (!values.length) return { median: null, range: null };
  const middle = Math.floor(values.length / 2);
  const median = values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
  return { median, range: values[values.length - 1] - values[0] };
}

function format(value, field) {
  if (!Number.isFinite(value)) return '—';
  if (field === 'cls') return value.toFixed(4);
  if (field === 'perf') return value.toFixed(1);
  return value.toFixed(1);
}

function cells(row, field, value) {
  if (field === 'bytes') return format(Number.isFinite(value) ? value / 1024 : null, field);
  return format(value, field);
}

if (!fs.existsSync(directory)) throw new Error('Lighthouse 目录不存在：' + directory);
const rows = listJson(directory).map(readReport).filter(Boolean).sort((a, b) => {
  return pageOrder.indexOf(a.page) - pageOrder.indexOf(b.page) || a.run - b.run;
});
if (!rows.length) throw new Error('未找到 home/notes/mecha/park 轮次 JSON：' + directory);

const first = rows[0];
const chromeVersion = first.chrome?.match(/Chrome\/[\d.]+/)?.[0] || first.chrome || '未知';
const lines = [
  '# Lighthouse 移动端采集',
  '',
  `- Lighthouse：${first.lighthouseVersion || '未知'}`,
  `- Chrome：${chromeVersion}`,
  `- benchmarkIndex：${first.benchmarkIndex ?? '未知'}`,
  '- 默认移动端模拟节流；user-timings 为未节流实测值，只作参考。',
  '- 每个指标独立取中位数；canvas 页 LCP 只记录、不评价。',
  '',
];

for (const page of pageOrder) {
  const pageRows = rows.filter((row) => row.page === page);
  if (!pageRows.length) continue;
  lines.push(`## ${page}`, '');
  lines.push('| 轮 | Perf | FCP ms | LCP ms | TBT ms | CLS | SI ms | 传输 KB |');
  lines.push('|---:|---:|---:|---:|---:|---:|---:|---:|');
  const fields = ['perf', 'fcp', 'lcp', 'tbt', 'cls', 'si', 'bytes'];
  for (const row of pageRows) {
    lines.push(`| ${row.run} | ${fields.map((field) => cells(row, field, row[field])).join(' | ')} |`);
  }
  const medians = fields.map((field) => cells(null, field, stats(pageRows, field).median));
  const ranges = fields.map((field) => cells(null, field, stats(pageRows, field).range));
  lines.push(`| **中位数** | ${medians.join(' | ')} |`);
  lines.push(`| 极差 | ${ranges.join(' | ')} |`, '');

  lines.push(`### ${page} xs user-timings`, '');
  const timings = pageRows.flatMap((row) => row.timings.map((timing) => ({ ...timing, run: row.run })));
  if (!timings.length) {
    lines.push('未采到 xs user-timings。', '');
    continue;
  }
  lines.push('| 轮 | 名称 | startTime ms | duration ms |', '|---:|---|---:|---:|');
  timings.forEach((timing) => {
    lines.push(`| ${timing.run} | ${timing.name} | ${format(timing.startTime)} | ${format(timing.duration)} |`);
  });
  lines.push('');
}

console.log(lines.join('\n'));
