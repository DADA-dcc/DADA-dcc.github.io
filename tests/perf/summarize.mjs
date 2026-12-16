import fs from 'node:fs';
import path from 'node:path';

const directory = path.resolve(process.argv[2] || 'perf-results');
const file = path.join(directory, 'perf-nightly.json');

if (!fs.existsSync(file)) {
  console.log('## XS 性能采集\n\n未生成 perf-nightly.json；请下载 artifact 检查原始采集情况。');
  process.exit(0);
}

const data = JSON.parse(fs.readFileSync(file, 'utf8'));
const lines = [
  '## XS 性能采集',
  '',
  `- 采集时间：${data.collectedAt || '未知'}`,
  `- Git SHA：${data.gitSha || '未知'}`,
  `- Run ID：${data.runId || '未知'}`,
  `- 部署资产 hash：${data.deployedAssetHash || '未识别'}`,
  `- 环境：${data.env?.runner || '未知'} / Chromium ${data.env?.chromium || '未知'} / Pixel 5 / CPU 4x`,
  '- 口径：仅采集，不告警；3D 软件渲染数据只用于趋势观察。',
  '',
  '| 页面 | 缓存 | 轮数 | 超时 | FCP ms | LCP ms | boot / GLB ms | first-frame ms | fps 中位 | p95 帧 ms | 长任务总 ms |',
  '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
];

function format(value, digits = 1) {
  return Number.isFinite(value) ? value.toFixed(digits) : '—';
}

function metric(summary, cache, name) {
  return summary?.[cache]?.[name]?.median;
}

for (const page of data.pages || []) {
  const measureName = page.id === 'home' ? 'xs:app:boot'
    : page.id === 'mecha' ? 'xs:mecha:glb' : null;
  const firstFrameName = page.id === 'mecha' ? 'xs:mecha:first-frame'
    : page.id === 'park' ? 'xs:park:first-frame' : null;
  for (const cache of ['cold', 'warm']) {
    const runs = (page.runs || []).filter((run) => run.cache === cache);
    const timeouts = runs.filter((run) => run.timeout).length;
    lines.push(`| ${page.id} | ${cache} | ${runs.length} | ${timeouts} | ` +
      `${format(metric(page.summary, cache, 'paint.fcp'))} | ` +
      `${format(metric(page.summary, cache, 'paint.lcp'))} | ` +
      `${format(measureName ? metric(page.summary, cache, measureName) : null)} | ` +
      `${format(firstFrameName ? metric(page.summary, cache, firstFrameName) : null)} | ` +
      `${format(metric(page.summary, cache, 'fps.median'))} | ` +
      `${format(metric(page.summary, cache, 'fps.p95FrameMs'))} | ` +
      `${format(metric(page.summary, cache, 'longTasks.totalMs'))} |`);
  }
}

lines.push('', '原始分轮数据与各指标 median / min / max 见 perf-nightly.json。', '');
console.log(lines.join('\n'));
