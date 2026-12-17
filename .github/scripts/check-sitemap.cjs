/* check-sitemap.cjs — sitemap、canonical 与 robots 一致性闸门（本地与 CI 共用）
 *
 * 用法：node .github/scripts/check-sitemap.cjs
 *       ROOT=/path/to/site node .github/scripts/check-sitemap.cjs
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(process.env.ROOT || path.join(__dirname, '../..'));
const SITE_ORIGIN = 'https://xs06.is-a.dev';
const INDEX_WHITELIST = new Set(['404.html', 'space/offline.html']);
const errors = [];

function toRepoPath(file) {
  return file.split(path.sep).join('/').replace(/\\/g, '/');
}

function walkHtml(dir) {
  const files = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === 'tests' || entry.name === '_site') continue;   // _site 是构建产物，本地存在时不得扫入
    const absolute = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walkHtml(absolute));
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.html')) {
      files.push(toRepoPath(path.relative(ROOT, absolute)));
    }
  }
  return files;
}

function isFile(file) {
  try {
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

// 将站点 URL 反解为正斜杠仓库路径；目录 URL 与显式 index.html 归一到同一文件。
function urlToRepoPath(raw, label) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    errors.push(`${label}  不是有效的绝对 URL: ${raw || '(空)'}`);
    return null;
  }
  if (url.origin !== SITE_ORIGIN || url.username || url.password) {
    errors.push(`${label}  必须使用 ${SITE_ORIGIN} 前缀: ${raw}`);
    return null;
  }
  if (url.search || url.hash) {
    errors.push(`${label}  不应包含 query 或 hash: ${raw}`);
    return null;
  }

  let decoded;
  try {
    decoded = decodeURIComponent(url.pathname).replace(/\\/g, '/');
  } catch {
    errors.push(`${label}  URL 百分号编码无效: ${raw}`);
    return null;
  }
  if (decoded.includes('\0')) {
    errors.push(`${label}  URL 含空字符: ${raw}`);
    return null;
  }

  let rel = decoded.replace(/^\/+/, '');
  if (decoded.endsWith('/')) rel += 'index.html';
  const absolute = path.resolve(ROOT, ...rel.split('/'));
  const relative = path.relative(ROOT, absolute);
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    errors.push(`${label}  URL 路径越出仓库: ${raw}`);
    return null;
  }
  return toRepoPath(relative);
}

function readAttribute(tag, name) {
  const match = tag.match(new RegExp(
    `(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'
  ));
  if (!match) return null;
  return (match[1] ?? match[2] ?? match[3]).trim();
}

function canonicalHrefs(html) {
  const hrefs = [];
  const withoutComments = html.replace(/<!--[\s\S]*?-->/g, '');
  for (const match of withoutComments.matchAll(/<link\b[^>]*>/gi)) {
    const rel = readAttribute(match[0], 'rel');
    if (rel && /(?:^|\s)canonical(?:\s|$)/i.test(rel)) {
      hrefs.push(readAttribute(match[0], 'href'));
    }
  }
  return hrefs;
}

const sitemapPath = path.join(ROOT, 'sitemap.xml');
const sitemapByFile = new Map();
let sitemapXml = null;
try {
  sitemapXml = fs.readFileSync(sitemapPath, 'utf8');
} catch (error) {
  errors.push(`sitemap.xml  读取失败: ${error.message}`);
}

let htmlFiles = [];
let indexableCount = 0;
if (sitemapXml !== null) {
  const locs = [...sitemapXml.matchAll(/<loc\b[^>]*>([\s\S]*?)<\/loc>/gi)]
    .map(match => match[1].trim());
  if (!locs.length) errors.push('sitemap.xml  未找到任何 <loc> URL');

  for (const raw of locs) {
    const rel = urlToRepoPath(raw, `sitemap.xml  ${raw}`);
    if (!rel) continue;
    if (sitemapByFile.has(rel)) {
      errors.push(`sitemap.xml  多个 URL 指向同一文件 ${rel}: ${sitemapByFile.get(rel)} 与 ${raw}`);
      continue;
    }
    sitemapByFile.set(rel, raw);
    if (!isFile(path.join(ROOT, ...rel.split('/')))) {
      errors.push(`sitemap.xml  URL 对应文件不存在: ${raw} -> ${rel}`);
    }
  }

  try {
    htmlFiles = walkHtml(ROOT);
  } catch (error) {
    errors.push(`遍历 HTML 失败: ${error.message}`);
  }

  for (const rel of htmlFiles) {
    if (INDEX_WHITELIST.has(rel)) continue;
    indexableCount++;
    const sitemapUrl = sitemapByFile.get(rel);
    if (!sitemapUrl) errors.push(`${rel}  未收录到 sitemap.xml（预期 ${SITE_ORIGIN} 下的对应 URL）`);

    let html;
    try {
      html = fs.readFileSync(path.join(ROOT, ...rel.split('/')), 'utf8');
    } catch (error) {
      errors.push(`${rel}  读取失败: ${error.message}`);
      continue;
    }
    const hrefs = canonicalHrefs(html);
    if (!hrefs.length) {
      errors.push(`${rel}  缺失 <link rel="canonical">`);
      continue;
    }
    if (hrefs.length > 1) errors.push(`${rel}  存在 ${hrefs.length} 个 canonical，应只保留一个`);

    const href = hrefs[0];
    if (!href) {
      errors.push(`${rel}  canonical 缺失有效 href`);
      continue;
    }
    const canonicalRel = urlToRepoPath(href, `${rel} canonical`);
    if (canonicalRel && canonicalRel !== rel) {
      errors.push(`${rel}  canonical 与 sitemap 不一致: ${href} -> ${canonicalRel}；`
        + `sitemap 为 ${sitemapUrl || '(未收录)'} -> ${rel}`);
    }
  }
}

try {
  const robots = fs.readFileSync(path.join(ROOT, 'robots.txt'), 'utf8');
  const sitemapLine = /^\s*Sitemap\s*:\s*https:\/\/xs06\.is-a\.dev\/sitemap\.xml\s*$/i;
  if (!robots.split(/\r?\n/).some(line => sitemapLine.test(line))) {
    errors.push(`robots.txt  缺少独立行: Sitemap: ${SITE_ORIGIN}/sitemap.xml`);
  }
} catch (error) {
  errors.push(`robots.txt  读取失败: ${error.message}`);
}

if (errors.length) {
  console.error(`❌ sitemap/robots 检查失败 ${errors.length} 条：`);
  errors.forEach(error => console.error(`  ✗ ${error}`));
  process.exit(1);
}
console.log(`✅ sitemap/robots 检查通过：${sitemapByFile.size} 条 URL，`
  + `${indexableCount} 个可收录页面（白名单 ${INDEX_WHITELIST.size} 个），canonical 均一致`);
