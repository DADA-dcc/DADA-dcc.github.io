/* check-budget.cjs — 静态页与首页关键资源字节预算（1 KiB = 1024 字节）
 *
 * 用法：node .github/scripts/check-budget.cjs
 *       ROOT=/path/to/site node .github/scripts/check-budget.cjs
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(process.env.ROOT || path.join(__dirname, '../..'));
const KiB = 1024;
const HTML_LIMIT = 110 * KiB;
const CRITICAL_LIMIT = 300 * KiB;
const errors = [];
const sizeCache = new Map();

const HTML_EXEMPTIONS = new Map([
  ['space/notes.html', {
    limit: null
    // 原因：笔记聚合页待瘦身，当前约 467 KB，暂时豁免单页上限。
    // TODO: 拆分或按需加载笔记内容，降至 110 KiB 后移除此豁免。
  }],
  ['games/3d-park/index.html', {
    limit: 120 * KiB
    // 原因：Three.js 3D 游乐园为单文件页面，允许最高 120 KiB。
    // TODO: 拆分场景与样式，降至 110 KiB 后移除此豁免。
  }]
]);

function toRepoPath(file) {
  return file.split(path.sep).join('/').replace(/\\/g, '/');
}

function walkHtml(dir) {
  const files = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.name === '.git') continue;
    const absolute = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walkHtml(absolute));
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.html')) {
      files.push(toRepoPath(path.relative(ROOT, absolute)));
    }
  }
  return files;
}

function fileSize(rel) {
  if (sizeCache.has(rel)) return sizeCache.get(rel);
  let size = null;
  try {
    const stat = fs.statSync(path.join(ROOT, ...rel.split('/')));
    if (!stat.isFile()) throw new Error('不是普通文件');
    size = stat.size;
  } catch (error) {
    errors.push(`${rel}  无法取得文件大小: ${error.message}`);
  }
  sizeCache.set(rel, size);
  return size;
}

function formatBytes(bytes) {
  return `${bytes.toLocaleString('en-US')} B（${(bytes / KiB).toFixed(2)} KiB）`;
}

function checkSize(label, size, limit) {
  if (size !== null && size > limit) {
    errors.push(`${label}  大小 ${formatBytes(size)}，超过阈值 ${formatBytes(limit)}`);
  }
}

function checkFile(rel, limit) {
  const size = fileSize(rel);
  checkSize(rel, size, limit);
  return size;
}

checkFile('space/index.html', 40 * KiB);

const assetsDir = path.join(ROOT, 'space', 'assets');
try {
  const assets = fs.readdirSync(assetsDir, { withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => entry.name)
    .sort();
  for (const name of assets) {
    if (/^app\..*\.js$/.test(name)) checkFile(`space/assets/${name}`, 140 * KiB);
    if (/^app\..*\.css$/.test(name)) checkFile(`space/assets/${name}`, 40 * KiB);
  }
} catch (error) {
  errors.push(`space/assets  读取失败: ${error.message}`);
}

let criticalTotal = null;
const indexSize = fileSize('space/index.html');
if (indexSize !== null) {
  let html;
  try {
    html = fs.readFileSync(path.join(ROOT, 'space', 'index.html'), 'utf8');
  } catch (error) {
    errors.push(`space/index.html  读取资源引用失败: ${error.message}`);
  }

  if (html !== undefined) {
    const resources = new Set(['space/index.html']);
    for (const match of html.matchAll(/\.\/assets\/([A-Za-z0-9._/%~-]+)/g)) {
      let ref;
      try {
        ref = decodeURIComponent(match[1]);
      } catch {
        errors.push(`space/index.html  资源 URL 百分号编码无效: ./assets/${match[1]}`);
        continue;
      }
      const absolute = path.resolve(assetsDir, ...ref.split('/'));
      if (absolute === assetsDir || !absolute.startsWith(assetsDir + path.sep)) {
        errors.push(`space/index.html  资源路径越出 space/assets: ./assets/${match[1]}`);
        continue;
      }
      resources.add(toRepoPath(path.relative(ROOT, absolute)));
    }

    criticalTotal = 0;
    for (const rel of [...resources].sort()) {
      const size = fileSize(rel);
      if (size !== null) criticalTotal += size;
    }
    checkSize(`首页关键资源合计（${[...resources].sort().join(' + ')}）`, criticalTotal, CRITICAL_LIMIT);
  }
}

let htmlFiles = [];
try {
  htmlFiles = walkHtml(ROOT);
} catch (error) {
  errors.push(`遍历 HTML 失败: ${error.message}`);
}
for (const rel of htmlFiles) {
  const exemption = HTML_EXEMPTIONS.get(rel);
  const size = fileSize(rel);
  if (exemption && exemption.limit === null) continue;
  checkSize(rel, size, exemption ? exemption.limit : HTML_LIMIT);
}

checkFile('space/assets/og-cover.png', 100 * KiB);

if (errors.length) {
  console.error(`❌ 字节预算检查失败 ${errors.length} 条：`);
  errors.forEach(error => console.error(`  ✗ ${error}`));
  process.exit(1);
}
console.log(`✅ 字节预算检查通过：${htmlFiles.length} 个 HTML；`
  + `首页关键资源合计 ${formatBytes(criticalTotal)} / ${CRITICAL_LIMIT / KiB} KiB；`
  + `space/notes.html 按豁免表跳过单页上限`);
