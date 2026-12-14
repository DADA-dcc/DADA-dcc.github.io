/* check-meta.cjs — 静态页 SEO 基础项闸门（本地与 CI 共用）
 *
 * 规则（硬性，缺失即失败，退出码 1）：
 *   space/gh 下每个 .html：meta description、canonical、viewport、og:title、og:description、og:image 必填；
 *                          <title> 不得以 .md 结尾
 *   games 下每个 index.html：meta description、canonical、viewport 必填
 * 提示（不失败）：
 *   页面未出现在 sitemap.xml；og:description 与 meta description 不一致
 *
 * 用法：node .github/scripts/check-meta.cjs
 *       ROOT=/path/to/site node .github/scripts/check-meta.cjs   （CI 或临时目录用）
 */
const fs = require('fs');
const path = require('path');

const ROOT = process.env.ROOT || path.resolve(__dirname, '../..');
const errors = [];
const warns = [];
let checked = 0;

const has = (re, html) => re.test(html);
const RE = {
  desc: /<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/i,
  canon: /<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']+)["']/i,
  ogTitle: /<meta[^>]+property=["']og:title["']/i,
  ogDesc: /<meta[^>]+property=["']og:description["']/i,
  ogImage: /<meta[^>]+property=["']og:image["']/i,
  viewport: /<meta[^>]+name=["']viewport["']/i,
  title: /<title>([^<]*)<\/title>/i
};

function sitemapSet() {
  const p = path.join(ROOT, 'sitemap.xml');
  if (!fs.existsSync(p)) return null;
  const xml = fs.readFileSync(p, 'utf8');
  const set = new Set();
  for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const u = m[1];
    set.add(u);
    // /x/index.html 与 /x/ 在 sitemap 里是同一条
    if (u.endsWith('/')) set.add(u + 'index.html');
    else set.add(u + '/');
  }
  return set;
}

const smap = sitemapSet();

function check(rel, html, needOg) {
  checked++;
  // 统一成 URL 路径：正斜杠 + 文件名编码（中文文件名在 sitemap 里是百分号编码）
  const segs = rel.split(path.sep);
  const urlPath = segs.map((s, i) => (i === segs.length - 1 ? encodeURIComponent(s) : s)).join('/');
  const url = 'https://xs06.is-a.dev/' + urlPath;
  const miss = [];
  if (!has(RE.desc, html)) miss.push('description');
  else if ((html.match(RE.desc)[1] || '').trim().length < 20) miss.push('description 过短(<20字)');
  if (!has(RE.canon, html)) miss.push('canonical');
  if (!has(RE.viewport, html)) miss.push('viewport（移动端会按桌面宽度渲染）');
  if (needOg) {
    if (!has(RE.ogTitle, html)) miss.push('og:title');
    if (!has(RE.ogDesc, html)) miss.push('og:description');
    if (!has(RE.ogImage, html)) miss.push('og:image');
  }
  const t = (html.match(RE.title) || [, ''])[1];
  if (needOg && /\.md$/i.test(t.trim())) miss.push('title 为 .md 文件名');
  if (miss.length) errors.push(`${rel}  缺失: ${miss.join(', ')}`);

  if (smap && !smap.has(url) && !smap.has(url.replace(/\/$/, ''))) warns.push(`${rel}  未出现在 sitemap.xml`);
  const d = html.match(RE.desc), od = html.match(/<meta[^>]+property=["']og:description["'][^>]*content=["']([^"']*)["']/i);
  if (d && od && d[1].trim() !== od[1].trim()) warns.push(`${rel}  og:description 与 meta description 不一致`);
}

const ghDir = path.join(ROOT, 'space/gh');
if (fs.existsSync(ghDir)) {
  for (const f of fs.readdirSync(ghDir).filter(x => x.endsWith('.html'))) {
    check(path.join('space/gh', f), fs.readFileSync(path.join(ghDir, f), 'utf8'), true);
  }
}

const gamesDir = path.join(ROOT, 'games');
if (fs.existsSync(gamesDir)) {
  for (const d of fs.readdirSync(gamesDir)) {
    const p = path.join(gamesDir, d, 'index.html');
    if (fs.existsSync(p)) check(path.join('games', d, 'index.html'), fs.readFileSync(p, 'utf8'), false);
  }
}

console.log(`检查 ${checked} 个静态页（root: ${ROOT}）`);
if (warns.length) {
  console.log(`\n提示 ${warns.length} 条：`);
  warns.forEach(w => console.log('  · ' + w));
}
if (errors.length) {
  console.log(`\n❌ 失败 ${errors.length} 条：`);
  errors.forEach(e => console.log('  ✗ ' + e));
  console.log('\n修复：node test/fix-meta.js（幂等，可重复执行）');
  process.exit(1);
}
console.log('\n✅ SEO 基础项全部齐备');
