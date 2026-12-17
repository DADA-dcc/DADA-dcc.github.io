/* check-meta.cjs — 静态页 SEO 与 space 资产一致性闸门（本地与 CI 共用）
 *
 * 规则（硬性，缺失即失败，退出码 1）：
 *   space/gh 下每个 .html：meta description、canonical、viewport、og:title、og:description、og:image 必填；
 *                          <title> 不得以 .md 结尾
 *   games 下每个 index.html：meta description、canonical、viewport 必填
 *   已检查页面必须出现在 sitemap.xml；og:description 必须与 meta description 一致
 *   所有 HTML：theme-color 必填，颜色为 #RGB 或 #RRGGBB；无 media 的声明不得重复
 *   404.html：href/src/srcset/action 与内联脚本 URL 不得使用相对路径
 *   space/assets 下 .js/.css：文件名 hash 必须为内容 MD5 前 8 位
 *   space/index.html：所有 ./assets/ 引用必须存在
 *   space/sw.js：PRECACHE 中所有本地文件必须存在
 *   所有 HTML：同源 <script src> / <link href> 引用必须存在（G9-04 B，2026-12-17）
 *
 * 用法：node .github/scripts/check-meta.cjs
 *       ROOT=/path/to/site node .github/scripts/check-meta.cjs   （CI 或临时目录用）
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const ROOT = process.env.ROOT || path.resolve(__dirname, '../..');
const errors = [];
let checked = 0;
let themeChecked = 0;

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

  if (smap && !smap.has(url) && !smap.has(url.replace(/\/$/, ''))) {
    errors.push(`${rel}  未出现在 sitemap.xml`);
  }
  const d = html.match(RE.desc);
  const od = html.match(/<meta[^>]+property=["']og:description["'][^>]*content=["']([^"']*)["']/i);
  if (d && od && d[1].trim() !== od[1].trim()) {
    errors.push(`${rel}  og:description 与 meta description 不一致`);
  }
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

function readAttribute(tag, name) {
  const match = tag.match(new RegExp(
    `(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'
  ));
  if (!match) return null;
  return (match[1] ?? match[2] ?? match[3]).trim();
}

function walkHtml(dir) {
  const files = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === 'tests') continue;
    const absolute = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walkHtml(absolute));
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.html')) files.push(absolute);
  }
  return files;
}

function checkThemeColor(rel, html) {
  const withoutComments = html.replace(/<!--[\s\S]*?-->/g, '');
  const tags = [...withoutComments.matchAll(/<meta\b[^>]*>/gi)]
    .map(match => match[0])
    .filter(tag => readAttribute(tag, 'name')?.toLowerCase() === 'theme-color');
  if (!tags.length) {
    errors.push(`${rel}  缺失: theme-color`);
    return;
  }
  if (tags.filter(tag => readAttribute(tag, 'media') === null).length > 1) {
    errors.push(`${rel}  theme-color/duplicate: 存在多个无 media 的 theme-color`);
  }
  for (const tag of tags) {
    const content = readAttribute(tag, 'content');
    if (!content || !/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(content)) {
      errors.push(`${rel}  theme-color/invalid: 非法颜色值 ${content || '(空)'}；应为 #RGB 或 #RRGGBB`);
    }
  }
}

function checkAllHtml() {
  for (const absolute of walkHtml(ROOT)) {
    const rel = path.relative(ROOT, absolute).split(path.sep).join('/');
    themeChecked++;
    checkThemeColor(rel, fs.readFileSync(absolute, 'utf8'));
  }
}

function check404NotFound() {
  const file = path.join(ROOT, '404.html');
  if (!fs.existsSync(file)) return;
  const html = fs.readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  const refs = [];
  for (const match of html.matchAll(/<[^>]+>/g)) {
    const tag = match[0];
    for (const name of ['href', 'src', 'action', 'srcset']) {
      const value = readAttribute(tag, name);
      if (value === null) continue;
      if (name === 'srcset') {
        for (const candidate of value.split(',')) {
          const url = candidate.trim().split(/\s+/, 1)[0];
          if (url) refs.push({ source: name, url });
        }
      } else {
        refs.push({ source: name, url: value });
      }
    }
  }
  for (const match of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
    const scriptUrl = /(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\bfetch\s*\(\s*|\bnew\s+URL\s*\(\s*)(["'])([^"']+)\1/gi;
    for (const ref of match[1].matchAll(scriptUrl)) refs.push({ source: 'inline-script', url: ref[2] });
  }
  const allowed = /^(\/|https?:|#|mailto:|data:)/i;
  const reported = new Set();
  for (const { source, url } of refs) {
    const key = source + '\0' + url;
    if (!allowed.test(url) && !reported.has(key)) {
      errors.push(`404.html  相对或非法 URL（${source}）: ${url || '(空)'}`);
      reported.add(key);
    }
  }
}


// G9-04 B（用户 2026-12-17 拍板）：check-meta 同源 script/link 引用存在性检查。
// 只查 <script src> 与 <link href>；相对路径按 HTML 所在目录解析，/ 开头按 ROOT 根；
// 同源绝对 URL（https://xs06.is-a.dev/...）一并查。外链/data:/mailto:/#/javascript: 跳过。
function checkSameOriginScriptLinkRefs() {
  const sameOriginAbs = /^https?:\/\/xs06\.is-a\.dev(?::\d+)?\//i;
  for (const absolute of walkHtml(ROOT)) {
    const rel = path.relative(ROOT, absolute).split(path.sep).join('/');
    const html = fs.readFileSync(absolute, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    const tags = [...html.matchAll(/<(?:script|link)\b[^>]*>/gi)].map(m => m[0]);
    for (const tag of tags) {
      const raw = /^<script/i.test(tag) ? readAttribute(tag, 'src') : readAttribute(tag, 'href');
      if (!raw) continue;
      const u = raw.trim();
      if (!u || u.startsWith('#') || u.startsWith('data:') || u.startsWith('mailto:') || u.startsWith('javascript:')) continue;
      let pathname = u;
      if (/^https?:\/\//i.test(u)) {
        if (!sameOriginAbs.test(u)) continue;
        try { pathname = new URL(u).pathname; } catch { continue; }
      } else if (u.startsWith('//')) continue;
      pathname = pathname.split('?')[0].split('#')[0];
      try { pathname = decodeURIComponent(pathname); } catch {}
      if (!pathname) continue;
      let target = pathname.startsWith('/')
        ? path.resolve(ROOT, pathname.slice(1))
        : path.resolve(path.dirname(absolute), pathname);
      if (pathname.endsWith('/')) target = path.join(target, 'index.html');
      const rootAbs = path.resolve(ROOT);
      if (target !== rootAbs && !target.startsWith(rootAbs + path.sep)) {
        errors.push(`${rel}  script/link 引用越界: ${u}`);
        continue;
      }
      let ok = false;
      try { ok = fs.statSync(target).isFile(); } catch {}
      if (!ok) errors.push(`${rel}  script/link 引用不存在: ${u}`);
    }
  }
}

checkAllHtml();
checkSameOriginScriptLinkRefs();
check404NotFound();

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

function checkThreeLock() {
  const lockRel = 'ops/three-lock.json';
  // 锁文件不在发布清单里（不可外泄），始终从仓库根读；其余被锁文件仍按 ROOT（CI 里是 _site）。
  const lockPath = path.join(path.resolve(__dirname, '../..'), 'ops', 'three-lock.json');
  if (!fs.existsSync(lockPath)) {
    errors.push(`${lockRel}  文件缺失`);
    return;
  }

  let lock;
  try {
    lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
  } catch (error) {
    errors.push(`${lockRel}  JSON 解析失败: ${error.message}`);
    return;
  }
  if (!Array.isArray(lock.three)) {
    errors.push(`${lockRel}  缺少 three 数组`);
    return;
  }

  const fromRoot = rel => path.resolve(ROOT, ...rel.split('/'));
  const listFiles = dir => {
    const files = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const absolute = path.join(dir, entry.name);
      if (entry.isDirectory()) files.push(...listFiles(absolute));
      else if (entry.isFile()) files.push(absolute);
    }
    return files;
  };

  for (const [index, rec] of lock.three.entries()) {
    const label = `three-lock[${rec.owner || index}]`;
    const filePath = fromRoot(rec.file);
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      errors.push(`${label}  ${rec.file} 文件缺失`);
      continue;
    }

    const stat = fs.statSync(filePath);
    let bytes = fs.readFileSync(filePath);
    if (bytes.length !== rec.bytes && bytes.includes(0x0d)) {
      // Windows 工作区的文本文件可能是 CRLF；锁值以 git blob（LF）为准，先按 LF 归一。
      const lf = Buffer.from(bytes.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
      if (lf.length === rec.bytes) bytes = lf;
    }
    if (bytes.length !== rec.bytes) {
      errors.push(`${label}  ${rec.file} 字节数 ${bytes.length} != 锁值 ${rec.bytes}`);
    }
    const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
    if (sha256 !== rec.sha256) {
      errors.push(`${label}  ${rec.file} sha256 ${sha256} != 锁值 ${rec.sha256}`);
    }

    if (rec.format === 'esm') {
      let match = bytes.toString('utf8').match(/\bREVISION\s*=\s*['"](\d+)['"]/);
      if (!match) {
        // r187 起 build 拆成 three.module.js + three.core.js：REVISION 常量只在 three.core.js 里定义。
        const corePath = path.join(path.dirname(filePath), 'three.core.js');
        if (fs.existsSync(corePath)) match = fs.readFileSync(corePath, 'utf8').match(/\bREVISION\s*=\s*['"](\d+)['"]/);
      }
      if (!match) errors.push(`${label}  ${rec.file} 找不到 REVISION`);
      else if (match[1] !== String(rec.revision)) {
        errors.push(`${label}  REVISION ${match[1]} != 锁值 ${rec.revision}`);
      }

      const pagePath = fromRoot(rec.page);
      if (!fs.existsSync(pagePath) || !fs.statSync(pagePath).isFile()) {
        errors.push(`${label}  ${rec.page} 文件缺失`);
      } else {
        const html = fs.readFileSync(pagePath, 'utf8');
        if (!rec.importmapKey) {
          // 无 importmap 通道（T206 R3 mecha）：page 的 <script type="module"> 里必须能解析出 rec.file。
          const moduleScripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)]
            .filter(match => readAttribute(`<script${match[1]}>`, 'type')?.toLowerCase() === 'module');
          const pageDir = path.posix.dirname('/' + rec.page);
          const moduleUrls = new Set();
          for (const m of moduleScripts) {
            for (const hit of m[2].matchAll(/['"]([^'"]+\.js)['"]/g)) {
              moduleUrls.add(path.posix.normalize(path.posix.join(pageDir, hit[1])));
            }
          }
          if (!moduleScripts.length) {
            errors.push(`${label}  ${rec.page} 缺少 <script type="module">`);
          } else if (!moduleUrls.has('/' + rec.file)) {
            errors.push(`${label}  ${rec.page} 的 module 脚本未 import ${rec.file}`);
          }
        } else {
          const importmaps = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)]
            .filter(match => readAttribute(`<script${match[1]}>`, 'type')?.toLowerCase() === 'importmap');
          if (!importmaps.length) {
            errors.push(`${label}  ${rec.page} 缺少 importmap`);
          } else {
            try {
              const importmap = JSON.parse(importmaps[0][2]);
              const actual = importmap.imports?.[rec.importmapKey];
              if (actual !== rec.importmapValue) {
                errors.push(`${label}  importmap ${rec.importmapKey}=${actual} != 锁值 ${rec.importmapValue}`);
              }
            } catch (error) {
              errors.push(`${label}  ${rec.page} importmap JSON 解析失败: ${error.message}`);
            }
          }
        }
      }
    } else if (rec.format === 'umd') {
      try {
        const revision = execFileSync(process.execPath, [
          '-e',
          'const three = require(process.argv[1]); process.stdout.write(String(three.REVISION));',
          filePath
        ], { encoding: 'utf8' }).trim();
        if (revision !== String(rec.revision)) {
          errors.push(`${label}  REVISION ${revision} != 锁值 ${rec.revision}`);
        }
      } catch (error) {
        errors.push(`${label}  ${rec.file} UMD REVISION 读取失败: ${error.message}`);
      }
    } else {
      errors.push(`${label}  未知 format: ${rec.format}`);
    }

    if (rec.addonsDir) {
      const addonsPath = fromRoot(rec.addonsDir);
      if (!fs.existsSync(addonsPath) || !fs.statSync(addonsPath).isDirectory()) {
        errors.push(`${label}  ${rec.addonsDir} 目录缺失`);
      } else {
        const files = listFiles(addonsPath);
        if (files.length !== rec.addonsFiles) {
          errors.push(`${label}  addons 文件数 ${files.length} != 锁值 ${rec.addonsFiles}`);
        }
        const addonsBytes = files.reduce((sum, file) => sum + fs.statSync(file).size, 0);
        if (addonsBytes !== rec.addonsBytes) {
          errors.push(`${label}  addons 总字节 ${addonsBytes} != 锁值 ${rec.addonsBytes}`);
        }
        for (const file of files.filter(file => file.toLowerCase().endsWith('.js'))) {
          const source = fs.readFileSync(file, 'utf8');
          // 只看非注释行：r187 GLTFLoader 的 JSDoc 注释里有 "from 'https://…'" 的示例文字。
          const codeLines = source.split(/\r?\n/).filter(line => !/^\s*(?:\/\/|\*|\/\*)/.test(line));
          const match = codeLines.join('\n').match(/from\s*['"](?:https?:|\/)/);
          if (match) {
            const rel = path.relative(ROOT, file).split(path.sep).join('/');
            errors.push(`${label}  ${rel} 含外链或绝对路径 import: ${match[0]}`);
          }
        }
      }
    }
  }

  // 本轮跳过 diff 同步修改校验：CI 未配置 fetch-depth，无法可靠取得比较基线。
}

checkThreeLock();

console.log(`检查 ${checked} 个静态页；theme-color 覆盖 ${themeChecked} 个 HTML（root: ${ROOT}）`);
if (errors.length) {
  console.log(`\n❌ 失败 ${errors.length} 条：`);
  errors.forEach(e => console.log('  ✗ ' + e));
  console.log('\n修复后重新运行：node .github/scripts/check-meta.cjs');
  process.exit(1);
}
console.log('\n✅ SEO、theme-color 与 space 资产一致性检查通过');
