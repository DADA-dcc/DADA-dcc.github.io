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

const HTML_EXEMPTIONS = new Map();
const INLINE_STRICT = ['games/3d-park/index.html'];
const B64_ALLOW = [];

function toRepoPath(file) {
  return file.split(path.sep).join('/').replace(/\\/g, '/');
}

function walkHtml(dir) {
  const files = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === 'tests') continue;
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

function checkInlineStrict() {
  const executableType = new RegExp(
    '^(|module|(text|application)/(x-)?(java|ecma)script'
      + '|text/javascript1\\.[0-5]|text/(jscript|livescript))$',
    'i'
  );

  for (const rel of INLINE_STRICT) {
    const absolute = path.join(ROOT, ...rel.split('/'));
    const pageDir = path.dirname(absolute);
    let html;
    try {
      html = fs.readFileSync(absolute, 'utf8');
    } catch (error) {
      errors.push(`G1 ${rel}  读取失败: ${error.message}`);
      continue;
    }

    const execLines = [];
    let importmaps = 0;
    for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
      if (/\ssrc\s*=/i.test(match[1])) continue;
      const typeMatch = match[1].match(
        /\stype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i
      );
      const rawType = typeMatch ? (typeMatch[1] ?? typeMatch[2] ?? typeMatch[3]) : '';
      const type = rawType.trim();
      const line = html.slice(0, match.index).split('\n').length;
      if (/^importmap$/i.test(type)) importmaps++;
      else if (executableType.test(type)) execLines.push(line);
    }
    if (execLines.length) {
      errors.push(`G1 ${rel}  可执行内联 script 数量 ${execLines.length}，`
        + `必须为 0（行：${execLines.join(', ')}）`);
    }
    if (importmaps !== 1) {
      errors.push(`G1 ${rel}  importmap 数量 ${importmaps}，必须为 1`);
    }

    const tags = html.replace(/<!--[\s\S]*?-->/g, '')
      .replace(/(<(script|style)\b[^>]*>)[\s\S]*?(<\/\2\s*>)/gi, '$1$3');
    const handlers = [...tags.matchAll(/<[a-z][\w-]*\b[^>]*?\s(on[a-z]+)\s*=/gi)];
    if (handlers.length) {
      errors.push(`G1 ${rel}  on* 属性数量 ${handlers.length}，必须为 0`);
    }
    const jsUrls = [...tags.matchAll(
      /\s(?:href|src|action|formaction)\s*=\s*["']?\s*javascript:/gi
    )];
    if (jsUrls.length) {
      errors.push(`G1 ${rel}  javascript: URL 数量 ${jsUrls.length}，必须为 0`);
    }

    const sources = [{ rel, text: html }];
    let parkNames = [];
    try {
      parkNames = fs.readdirSync(pageDir, { withFileTypes: true })
        .filter(entry => entry.isFile() && /^park.*\.js$/.test(entry.name))
        .map(entry => entry.name)
        .sort();
    } catch (error) {
      errors.push(`G1 ${rel}  同目录 park*.js 枚举失败: ${error.message}`);
    }

    for (const name of parkNames) {
      const parkAbsolute = path.join(pageDir, name);
      const parkRel = toRepoPath(path.relative(ROOT, parkAbsolute));
      let text;
      try {
        text = fs.readFileSync(parkAbsolute, 'utf8');
      } catch (error) {
        errors.push(`G1 ${parkRel}  读取失败: ${error.message}`);
        continue;
      }
      sources.push({ rel: parkRel, text });

      for (const match of text.matchAll(/\.\/assets\/([A-Za-z0-9._/%~-]+)/g)) {
        let ref;
        try {
          ref = decodeURIComponent(match[1]);
        } catch {
          errors.push(`G1 ${parkRel}  资源 URL 百分号编码无效: ./assets/${match[1]}`);
          continue;
        }
        const assetAbsolute = path.resolve(pageDir, 'assets', ...ref.split('/'));
        try {
          if (!fs.statSync(assetAbsolute).isFile()) throw new Error('不是普通文件');
        } catch (error) {
          errors.push(`G1 ${parkRel}  ./assets/${match[1]} 所指文件不可用: ${error.message}`);
        }
      }
    }

    for (const source of sources) {
      const b64Pattern = /data:([\w.+\/-]+);base64,([A-Za-z0-9+\/=]{2049,})/g;
      for (const match of source.text.matchAll(b64Pattern)) {
        const line = source.text.slice(0, match.index).split('\n').length;
        const allowKey = `${source.rel}:${line}`;
        if (!B64_ALLOW.includes(allowKey)) {
          errors.push(`G1 ${allowKey}  base64 文本长度 ${match[2].length} > 2048，`
            + '未列入 B64_ALLOW');
        }
      }
    }
  }
}

checkInlineStrict();

if (errors.length) {
  console.error(`❌ 字节预算检查失败 ${errors.length} 条：`);
  errors.forEach(error => console.error(`  ✗ ${error}`));
  process.exit(1);
}
console.log(`✅ 字节预算检查通过：${htmlFiles.length} 个 HTML；`
  + `首页关键资源合计 ${formatBytes(criticalTotal)} / ${CRITICAL_LIMIT / KiB} KiB；`
  + `单页 HTML 常规上限 ${HTML_LIMIT / KiB} KiB`);
