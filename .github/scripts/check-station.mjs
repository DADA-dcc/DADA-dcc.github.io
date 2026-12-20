// Static checks for dynamically constructed paths and social preview metadata.
// Run this after build-sitemap.mjs, with ROOT pointing to a checkout or assembled site.
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = path.resolve(process.env.ROOT || fileURLToPath(new URL('../../', import.meta.url)));
const origin = 'https://xs06.is-a.dev';
const local = rel => path.join(root, rel);
const read = rel => readFileSync(local(rel), 'utf8');
const parse = rel => JSON.parse(read(rel));
function size(rel) {
  const stat = statSync(local(rel));
  assert(stat.isFile() && stat.size > 0, 'Missing or empty file: ' + rel);
  return stat.size;
}
function requireTag(html, re, file) {
  const match = html.match(re);
  assert(match && match[1], file + ': missing ' + re);
  return match[1];
}

const frames = new Set();
const animations = parse('space/pet2/manifest.json');
assert(Array.isArray(animations) && animations.length, 'Empty animation manifest');
const ids = new Set();
for (const {id, count} of animations) {
  assert(/^a\d+$/.test(id) && !ids.has(id), 'Invalid or duplicate animation: ' + id);
  ids.add(id);
  assert(Number.isInteger(count) && count > 0, 'Invalid frame count: ' + id);
  for (let i = 1; i <= count; i++) {
    const rel = 'space/pet2/' + id + '/f_' + String(i).padStart(2, '0') + '.webp';
    size(rel);
    frames.add(rel);
  }
}
for (const match of read('space/index.html').matchAll(/href="\.\/(pet2\/[^"]+\.webp)"/g)) {
  assert(frames.has('space/' + match[1]), 'Unknown pet preload: ' + match[1]);
}

let resources = 0;
for (const prefix of ['', 'space/']) {
  const items = parse(prefix + 'resources/index.json');
  assert(Array.isArray(items), 'Invalid resource list: ' + prefix);
  const paths = new Set();
  for (const item of items) {
    const file = item.path;
    assert(typeof file === 'string' && file.startsWith('resources/') &&
      !file.includes('\\') && !file.split('/').includes('..') && !paths.has(file),
      'Invalid or duplicate resource in ' + prefix + ': ' + file);
    size(prefix + file);
    paths.add(file);
    resources++;
  }
}

const puzzle = 'games/puzzle/';
const entry = requireTag(read(puzzle + 'index.html'), /src="\.\/(assets\/index-[\w-]+\.js)"/, puzzle);
const menu = read(puzzle + entry);
const levels = new Set([...menu.matchAll(/\/games\/_shared\/sprites\/([0-9a-f]{12}\.webp)/g)].map(m => m[1]));
assert(levels.size && menu.includes('/puzzle/previews/'), 'Missing gallery preview mapping');
let full = 0, previews = 0;
for (const file of levels) {
  full += size('games/_shared/sprites/' + file);
  previews += size(puzzle + 'previews/' + file);
}
assert(previews <= full * 0.20, 'Preview byte budget exceeded: ' + previews + ' / ' + full);

const pages = [...read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => new URL(m[1]));
assert(pages.length > 0, 'Empty sitemap');
let social = 0;
for (const url of pages) {
  assert.equal(url.origin, origin);
  const rel = decodeURIComponent(url.pathname.slice(1)) + (url.pathname.endsWith('/') ? 'index.html' : '');
  const html = read(rel);
  // The frozen park receives its social tags in the post-M3 release.
  if (url.pathname === '/games/3d-park/' && !html.includes('property="og:url"')) continue;
  const shared = requireTag(html, /<meta\b[^>]*property=["']og:url["'][^>]*content=["']([^"']+)["']/i, rel);
  assert.equal(decodeURI(shared), decodeURI(url.href), 'og:url mismatch: ' + rel);
  const image = new URL(requireTag(html, /<meta\b[^>]*property=["']og:image["'][^>]*content=["']([^"']+)["']/i, rel));
  assert.equal(image.origin, origin, 'Non-local social image: ' + rel);
  size(decodeURIComponent(image.pathname.slice(1)));
  social++;
}
console.log('Station:', ids.size, 'animations,', frames.size, 'frames,', resources, 'resources,',
  levels.size, 'puzzle previews (' + previews + ' B), social metadata', social + '/' + pages.length);
