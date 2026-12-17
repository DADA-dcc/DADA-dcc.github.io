/* build-sitemap.mjs — 按页面内容 hash 维护 sitemap lastmod（仅 Node 内置模块）
 *
 * 用法：node .github/scripts/build-sitemap.mjs
 *       node .github/scripts/build-sitemap.mjs --check  （只校验，不写文件）
 *       node .github/scripts/build-sitemap.mjs --init   （首次迁移，保留现有 lastmod）
 *       ROOT=/path/to/site node .github/scripts/build-sitemap.mjs --check
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(process.env.ROOT || path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'));
const SITE_ORIGIN = 'https://xs06.is-a.dev';
const STATE_PATH = path.join(ROOT, '.github/sitemap-state.json');
const SITEMAP_PATH = path.join(ROOT, 'sitemap.xml');
// 与 check-sitemap.cjs 的 INDEX_WHITELIST 保持一致。
const EXCLUDED = new Set(['404.html', 'space/offline.html']);
const args = process.argv.slice(2);
const CHECK = args.includes('--check');
const INIT = args.includes('--init');

if (args.some(arg => arg !== '--check' && arg !== '--init') || (CHECK && INIT)) {
  console.error('用法：node .github/scripts/build-sitemap.mjs [--check|--init]');
  process.exit(2);
}

const normalize = text => text
  .replace(/^\uFEFF/, '')
  .replace(/\r\n?/g, '\n')
  .replace(/[ \t]+$/gm, '');
const hashOf = text => 'sha256-' + createHash('sha256').update(normalize(text)).digest('hex');
const toRepoPath = file => file.split(path.sep).join('/').replace(/\\/g, '/');

let cachedToday;
function today() {
  if (cachedToday) return cachedToday;
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date());
  const value = type => parts.find(part => part.type === type).value;
  cachedToday = `${value('year')}-${value('month')}-${value('day')}`;
  return cachedToday;
}

function loadState() {
  if (!existsSync(STATE_PATH)) return { version: 1, pages: {} };
  const state = JSON.parse(readFileSync(STATE_PATH, 'utf8'));
  if (state.version !== 1 || !state.pages || Array.isArray(state.pages)) {
    throw new Error('.github/sitemap-state.json 结构应为 {version:1, pages:{}}');
  }
  for (const [urlPath, entry] of Object.entries(state.pages)) {
    if (!urlPath.startsWith('/') || !entry || !/^sha256-[0-9a-f]{64}$/.test(entry.hash)
      || !/^\d{4}-\d{2}-\d{2}$/.test(entry.lastmod)) {
      throw new Error(`.github/sitemap-state.json 页面状态无效: ${urlPath}`);
    }
  }
  return state;
}

function walkHtml(dir) {
  const files = [];
  const entries = readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  for (const entry of entries) {
    if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === 'tests' || entry.name === '_site') continue;   // _site 是构建产物，本地存在时不得扫入
    const absolute = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walkHtml(absolute));
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.html')) files.push(absolute);
  }
  return files;
}

function urlPathFor(rel) {
  const encoded = rel.split('/').map(segment => encodeURIComponent(segment)).join('/');
  const urlPath = '/' + encoded;
  return urlPath.endsWith('/index.html') ? urlPath.slice(0, -'index.html'.length) : urlPath;
}

function discoverPages() {
  const pages = [];
  const seen = new Set();
  for (const absolute of walkHtml(ROOT)) {
    const rel = toRepoPath(path.relative(ROOT, absolute));
    if (EXCLUDED.has(rel)) continue;
    const urlPath = urlPathFor(rel);
    if (seen.has(urlPath)) throw new Error(`多个 HTML 指向同一 URL: ${urlPath}`);
    seen.add(urlPath);
    pages.push({ rel, urlPath, hash: hashOf(readFileSync(absolute, 'utf8')) });
  }
  return pages;
}

function tagValue(block, name) {
  const match = block.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)<\\/${name}>`, 'i'));
  return match ? match[1].trim() : null;
}

function readSitemap() {
  const xml = readFileSync(SITEMAP_PATH, 'utf8');
  const entries = [];
  const seen = new Set();
  for (const match of xml.matchAll(/<url\b[^>]*>[\s\S]*?<\/url>/gi)) {
    const block = match[0];
    const loc = tagValue(block, 'loc');
    const changefreq = tagValue(block, 'changefreq');
    const priority = tagValue(block, 'priority');
    if (!loc || !changefreq || !priority) throw new Error('sitemap.xml 存在缺字段的 <url>');
    const url = new URL(loc);
    if (url.origin !== SITE_ORIGIN || url.search || url.hash) {
      throw new Error(`sitemap.xml URL 无效: ${loc}`);
    }
    if (seen.has(url.pathname)) throw new Error(`sitemap.xml URL 重复: ${loc}`);
    seen.add(url.pathname);
    entries.push({
      urlPath: url.pathname,
      loc,
      lastmod: tagValue(block, 'lastmod') || '',
      changefreq,
      priority
    });
  }
  if (!entries.length) throw new Error('sitemap.xml 未找到任何 <url>');
  return { xml, entries };
}

function renderEntry(loc, lastmod, changefreq, priority) {
  return `  <url><loc>${loc}</loc><lastmod>${lastmod}</lastmod>`
    + `<changefreq>${changefreq}</changefreq><priority>${priority}</priority></url>`;
}

function renderSitemap(entries, pages) {
  const lines = [];
  const existing = new Set();
  for (const entry of entries) {
    existing.add(entry.urlPath);
    const page = pages[entry.urlPath];
    if (page) lines.push(renderEntry(entry.loc, page.lastmod, entry.changefreq, entry.priority));
  }
  for (const [urlPath, page] of Object.entries(pages)) {
    if (!existing.has(urlPath)) {
      lines.push(renderEntry(SITE_ORIGIN + urlPath, page.lastmod, 'monthly', '0.5'));
    }
  }
  return '<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + lines.join('\n') + '\n</urlset>\n';
}

function seedLastmod(page, sitemapByPath) {
  const existing = sitemapByPath.get(page.urlPath);
  if (existing && /^\d{4}-\d{2}-\d{2}$/.test(existing.lastmod)) return existing.lastmod;
  try {
    const date = execFileSync('git', ['log', '-1', '--format=%cs', '--', page.rel], {
      cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']
    }).trim();
    if (date) return date;
  } catch {
    // 无 git 历史时使用今天。
  }
  return today();
}

function writeIfChanged(file, content) {
  if (existsSync(file) && readFileSync(file, 'utf8') === content) return;
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
}

function main() {
  const state = loadState();
  const sitemap = readSitemap();
  const sitemapByPath = new Map(sitemap.entries.map(entry => [entry.urlPath, entry]));
  const next = {};
  const problems = [];

  for (const page of discoverPages()) {
    const previous = state.pages[page.urlPath];
    if (!INIT && previous && previous.hash === page.hash) {
      next[page.urlPath] = { hash: page.hash, lastmod: previous.lastmod };
      continue;
    }
    if (CHECK) {
      problems.push(`${page.urlPath}: ${previous ? '内容已变更' : '新页面'}`);
      // 校验结果不得随日期变化；此处只构造用于比对的确定性状态。
      next[page.urlPath] = {
        hash: page.hash,
        lastmod: previous?.lastmod || sitemapByPath.get(page.urlPath)?.lastmod || ''
      };
      continue;
    }
    next[page.urlPath] = {
      hash: page.hash,
      lastmod: INIT ? seedLastmod(page, sitemapByPath) : today()
    };
  }

  for (const urlPath of Object.keys(state.pages)) {
    if (!next[urlPath] && CHECK) problems.push(`${urlPath}: 页面已删除`);
  }

  const pages = Object.fromEntries(Object.keys(next).sort().map(urlPath => [urlPath, next[urlPath]]));
  const xml = renderSitemap(sitemap.entries, pages);
  if (CHECK) {
    if (normalize(sitemap.xml) !== normalize(xml)) problems.push('sitemap.xml 与 state 不一致');
    if (problems.length) {
      problems.forEach(problem => console.error('::error::' + problem));
      console.error('请本地运行 node .github/scripts/build-sitemap.mjs 并提交 sitemap.xml 和 .github/sitemap-state.json');
      process.exit(1);
    }
    console.log(`✅ sitemap 内容 hash 与 lastmod 检查通过：${Object.keys(pages).length} 条 URL`);
    return;
  }

  const stateText = JSON.stringify({ version: 1, pages }, null, 2) + '\n';
  writeIfChanged(STATE_PATH, stateText);
  writeIfChanged(SITEMAP_PATH, xml);
  console.log(`✅ sitemap ${INIT ? '初始化' : '更新'}完成：${Object.keys(pages).length} 条 URL`);
}

try {
  main();
} catch (error) {
  console.error('::error::' + error.message);
  process.exit(1);
}
