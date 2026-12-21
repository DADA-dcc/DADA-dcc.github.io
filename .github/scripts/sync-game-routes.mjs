// Reapply the subdirectory mount after exporting one of these single-route games.
// Run with --check to validate only. Unknown export shapes fail before any write.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../../', import.meta.url));
const check = process.argv.includes('--check');
const games = ['2048','breakout','fruit','gomoku','match3','memory','puzzle',
  'shooter','snake','starfighter','tetris','whack','xiangqi'];
const edits = [];
for (const game of games) {
  const dir = path.join(root, 'games', game);
  const htmlFile = path.join(dir, 'index.html');
  const html = fs.readFileSync(htmlFile, 'utf8');
  const mount = '/games/' + game;
  assert(html.includes('rel="canonical" href="https://xs06.is-a.dev' + mount + '/"'), game + ': review canonical');
  const entries = [...html.matchAll(/src="\.\/(assets\/index-[\w-]+\.js)"/g)];
  assert.equal(entries.length, 1, game + ': unexpected entry');
  const from = entries[0][1];
  const bundle = fs.readFileSync(path.join(dir, from), 'utf8');
  // Translate an explicit index.html *inside* the mount. The router handles
  // query, hash and history bookkeeping. No global history overrides.
  const options = 'basepath:' + JSON.stringify(mount)
    + ',rewrite:{input:({url})=>{if(url.pathname==="/index.html")url.pathname="/";return url}},';
  if (bundle.includes('{' + options + 'routeTree:')) continue;
  const marker = /\{routeTree:[\w$]+,context:\{queryClient:[\w$]+\},scrollRestoration:!0,defaultPreloadStaleTime:0\}/g;
  assert.equal([...bundle.matchAll(marker)].length, 1, game + ': review router export');
  assert(!bundle.includes('basepath:') && !bundle.includes('rewrite:{input:'),
    game + ': review existing routing');
  const updated = bundle.replace(marker, match => '{' + options + match.slice(1));
  const stamp = createHash('sha256').update(updated).digest('hex').slice(0, 10);
  const to = 'assets/index-' + stamp + '.js';
  assert(!fs.existsSync(path.join(dir, to)), game + ': output already exists');
  edits.push({game, dir, htmlFile, from, to, updated, html:html.replace('./' + from, './' + to)});
}
if (check && edits.length) {
  console.error('Run node .github/scripts/sync-game-routes.mjs for', edits.map(e => e.game));
  process.exitCode = 1;
} else {
  for (const {dir, htmlFile, from, to, updated, html} of edits) {
    fs.writeFileSync(path.join(dir, to), updated, {flag:'wx'});
    fs.writeFileSync(htmlFile, html);
    fs.unlinkSync(path.join(dir, from));
  }
  console.log('Game mounts:', games.length, 'checked,', edits.length, 'updated');
}
