/**
 * Run after exporting space/gh/*.html, before build-sitemap.mjs.
 * Only patch known template boundaries. Never regenerate article text.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = fileURLToPath(new URL('../../space/gh/', import.meta.url));
const check = process.argv.includes('--check');
const exportCSS = readFileSync(path.join(dir, 'reader.css'), 'utf8')
  .replace(/\r\n/g, '\n').split('/* XS additions */')[0].trim();
const icon = '<link rel="icon" type="image/svg+xml" href="/favicon.svg">';
const home = '<a class="xs-home" href="/space/">← XS 空间站</a>';
const readerNav = '<nav class="xs-nav" aria-label="站点导航">' + home
  + '<a href="./">GitHub 项目每日精讲 · 全集</a></nav>';
const filter = [
  '<div class="xs-search" role="search" hidden>',
  '<label for="xs-query">搜索精讲</label>',
  '<input id="xs-query" type="search" autocomplete="off" placeholder="项目、日期或关键词">',
  '<button type="button" id="xs-clear">清空</button>',
  '<output for="xs-query" id="xs-count" aria-live="polite"></output>',
  '</div>',
].join('');

function once(html, marker, replacement) {
  if (html.split(marker).length !== 2) throw new Error('Unexpected template near ' + marker);
  return html.replace(marker, () => replacement);
}

function catalog(html) {
  html = html.replace('href="https://xs06.is-a.dev/space/gh/index.html"', 'href="https://xs06.is-a.dev/space/gh/"');
  if (!html.includes('src="./catalog.js"')) {
    html = once(html, '</head>', '<link rel="stylesheet" href="./catalog.css"><script defer src="./catalog.js"></script></head>');
    html = once(html, '<main class="wrap">', '<main class="wrap">' + home);
    const firstGroup = html.indexOf('<h2 class="sec">');
    if (firstGroup < 0) throw new Error('Missing catalog groups');
    html = html.slice(0, firstGroup) + filter + html.slice(firstGroup);
  }
  let n = 0;
  html = html.replace(/<h3(?: id="xs-title-\d+")?>([^<]*)<\/h3>(\s*<p>[\s\S]*?<\/p>\s*)<a class="go"([^>]*)>/g,
    (_, title, summary, attrs) => {
      n += 1;
      const rest = attrs.replace(/ (?:id|aria-labelledby|rel)="[^"]*"/g, '');
      return '<h3 id="xs-title-' + n + '">' + title + '</h3>' + summary
        + '<a class="go"' + rest + ' rel="noopener" id="xs-open-' + n
        + '" aria-labelledby="xs-open-' + n + ' xs-title-' + n + '">';
    });
  if (!n || n !== html.split('class="card"').length - 1) throw new Error('Catalog card/link count mismatch');
  return html.replace(/(<a class="pdfbtn"[^>]*target="_blank")(?: rel="noopener")?>/, '$1 rel="noopener">');
}

function shareMeta(html, type) {
  const canonical = html.match(/<link rel="canonical" href="([^"]+)">/)?.[1];
  if (!canonical) throw new Error('Missing library canonical URL');
  for (const [key, value] of [['url', canonical], ['type', type]]) {
    const tag = '<meta property="og:' + key + '" content="' + value + '">';
    const old = html.match(new RegExp('<meta property="og:' + key + '"[^>]*>'))?.[0];
    html = old ? once(html, old, tag) : once(html, '</head>', tag + '</head>');
  }
  return html;
}

function reader(html) {
  if (!html.includes('href="./reader.css"')) {
    const style = html.match(/<style>[\s\S]*?<\/style>/)?.[0];
    // Keep any new or customized export styles for review.
    if (style !== '<style>' + exportCSS + '</style>') throw new Error('Review changed article CSS');
    html = once(html, style, '<link rel="stylesheet" href="./reader.css">');
    html = once(html, '<main><article>', '<main>' + readerNav + '<article>');
  }
  // A static tab stop also works without scripting. Remove redundant ones at runtime.
  html = html.replace(/<pre>/g, '<pre tabindex="0">');
  if (html.includes('<pre tabindex="0">') && !html.includes('src="./reader.js"')) {
    html = once(html, '</head>', '<script defer src="./reader.js"></script></head>');
  }
  // An empty corner cell labels no column. Promote the first cell of each row.
  html = html.replace(/<table>\s*<thead>\s*<tr>\s*<th><\/th>[\s\S]*?<\/table>/g, table =>
    table.replace('<th></th>', '<td></td>')
      .replace(/(<tbody>\s*|<\/tr>\s*)(<tr>\s*)<td>([^<]+)<\/td>/g, '$1$2<th scope="row">$3</th>'));
  // Wrapping the actual table preserves its table semantics on narrow screens.
  return html.replace(/(?:<div class="xs-table" tabindex="0">)?(<table>[\s\S]*?<\/table>)(?:<\/div><!--xs-table-->)?/g,
    '<div class="xs-table" tabindex="0">$1</div><!--xs-table-->');
}

const pending = [];
const files = readdirSync(dir).filter(name => name.endsWith('.html'));
for (const name of files) {
  const file = path.join(dir, name);
  const original = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  let html = name === 'index.html' ? catalog(original) : reader(original);
  html = shareMeta(html, name === 'index.html' ? 'website' : 'article');
  if (!html.includes('rel="icon"')) html = once(html, '</head>', icon + '</head>');
  if (html !== original) pending.push([file, html]);
}
if (check && pending.length) {
  console.error('Run node .github/scripts/enhance-library.mjs:', pending.map(([f]) => path.basename(f)));
  process.exitCode = 1;
} else {
  for (const [file, html] of pending) writeFileSync(file, html);
  console.log('Library:', files.length, 'checked,', pending.length, 'updated');
}
