/* check-meta.cjs — 静态页 SEO 与 space 资产一致性闸门（本地与 CI 共用）
 *
 * 规则（硬性，缺失即失败，退出码 1）：
 *   space/gh 下每个 .html：meta description、canonical、viewport、og:title、og:description、og:image 必填；
 *                          <title> 不得以 .md 结尾
 *   games 下每个 index.html：meta description、canonical、viewport 必填
 *   space/assets 下 .js/.css：文件名 hash 必须为内容 MD5 前 8 位
 *   space/index.html：所有 ./assets/ 引用必须存在
 *   space/sw.js：PRECACHE 中所有本地文件必须存在
 * 提示（不失败）：
 *   页面未出现在 sitemap.xml；og:description 与 meta description 不一致
 *
 * 用法：node .github/scripts/check-meta.cjs
 *       ROOT=/path/to/site node .github/scripts/check-meta.cjs   （CI 或临时目录用）
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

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

function checkSpaceAssets() {
  const spaceDir = path.resolve(ROOT, 'space');
  if (!fs.existsSync(spaceDir)) return;

  const assetsDir = path.join(spaceDir, 'assets');
  const indexPath = path.join(spaceDir, 'index.html');
  const swPath = path.join(spaceDir, 'sw.js');
  const isFile = (file) => {
    try {
      return fs.statSync(file).isFile();
    } catch {
      return false;
    }
  };
  const checkFile = (base, reference, label) => {
    const target = path.resolve(base, ...reference.split('/'));
    if (!target.startsWith(base + path.sep) || !isFile(target)) {
      errors.push(`${label}  文件不存在或路径越界`);
    }
  };

  if (!fs.existsSync(assetsDir)) errors.push('space/assets  目录缺失');
  else {
    for (const name of fs.readdirSync(assetsDir).filter(f => /\.(js|css)$/.test(f))) {
      const file = path.join(assetsDir, name);
      const rel = path.relative(ROOT, file).split(path.sep).join('/');
      const parsed = name.match(/^.+\.([0-9a-f]{8})\.(js|css)$/);
      if (!parsed) {
        errors.push(`${rel}  文件名应为 <名称>.<MD5前8位>.js/css`);
        continue;
      }
      const hash = crypto.createHash('md5').update(fs.readFileSync(file)).digest('hex').slice(0, 8);
      if (parsed[1] !== hash) errors.push(`${rel}  hash ${parsed[1]} != 内容 MD5 ${hash}`);
    }
  }

  if (!isFile(indexPath)) errors.push('space/index.html  文件缺失');
  else {
    const html = fs.readFileSync(indexPath, 'utf8');
    const refs = new Set([...html.matchAll(/\.\/assets\/([A-Za-z0-9._/-]+)/g)].map(m => m[1]));
    for (const ref of refs) checkFile(assetsDir, ref, `space/index.html  ./assets/${ref}`);
  }

  if (!isFile(swPath)) errors.push('space/sw.js  文件缺失');
  else {
    const sw = fs.readFileSync(swPath, 'utf8');
    const list = sw.match(/\bconst\s+PRECACHE\s*=\s*\[([\s\S]*?)\];/);
    if (!list) errors.push('space/sw.js  找不到 PRECACHE 列表');
    else {
      const urls = new Set();
      for (const entry of list[1].split(',').map(s => s.trim()).filter(Boolean)) {
        const literal = entry.match(/^(['"])(\/space\/[^'"]*)\1$/);
        if (literal) {
          urls.add(literal[2]);
          continue;
        }
        const identifier = entry.match(/^([A-Za-z_$][\w$]*)$/);
        const declaration = identifier && sw.match(new RegExp(
          `\\bconst\\s+${identifier[1]}\\s*=\\s*['"](/space/[^'"]*)['"]`
        ));
        if (declaration) urls.add(declaration[1]);
        else errors.push(`space/sw.js  无法解析 PRECACHE 项: ${entry}`);
      }
      for (const url of urls) {
        const clean = url.split(/[?#]/, 1)[0];
        let ref;
        try {
          ref = decodeURIComponent(clean.slice('/space/'.length)) || 'index.html';
        } catch {
          errors.push(`space/sw.js  PRECACHE URL 编码无效: ${url}`);
          continue;
        }
        checkFile(spaceDir, ref, `space/sw.js  PRECACHE ${url}`);
      }
    }
  }
}

checkSpaceAssets();

console.log(`检查 ${checked} 个静态页（root: ${ROOT}）`);
if (warns.length) {
  console.log(`\n提示 ${warns.length} 条：`);
  warns.forEach(w => console.log('  · ' + w));
}
if (errors.length) {
  console.log(`\n❌ 失败 ${errors.length} 条：`);
  errors.forEach(e => console.log('  ✗ ' + e));
  console.log('\n修复后重新运行：node .github/scripts/check-meta.cjs');
  process.exit(1);
}
console.log('\n✅ SEO 基础项与 space 资产一致性检查通过');
