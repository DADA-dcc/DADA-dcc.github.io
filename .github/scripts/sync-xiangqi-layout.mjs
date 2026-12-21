// Standalone Vite export. Only update the verified board component, not React itself.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const dir = fileURLToPath(new URL('../../games/xiangqi/', import.meta.url));
const page = path.join(dir, 'index.html');
const html = readFileSync(page, 'utf8');
const entry = html.match(/src="\.\/(assets\/index-[\w-]+\.js)"/)[1];
const bundle = readFileSync(path.join(dir, entry), 'utf8');
function one(text, source, replacement) {
  assert.equal(text.split(source).length, 2, 'Review the board export near ' + source.slice(0,44));
  return text.replace(source, () => replacement);
}
if (bundle.includes('const resizeBoard=()=>g(_.clientWidth/uu)')) {
  console.log('Board mount already synchronized');
} else {
  assert(bundle.includes('Ss=56,en=100,uu=Ss*2+'), 'Unexpected board coordinates');
  // v is a scale (CSS pixels per SVG unit). Read layout before first paint.
  let next = one(bundle,
    '[v,g]=Z.useState(48);Z.useEffect(()=>{const _=m.current;if(!_)return;const E=new ResizeObserver(()=>g(_.clientWidth/uu));return E.observe(_),()=>E.disconnect()},[])',
    '[v,g]=Z.useState(0);Z.useLayoutEffect(()=>{const _=m.current;if(!_)return;const resizeBoard=()=>g(_.clientWidth/uu);resizeBoard();const E=new ResizeObserver(resizeBoard);return E.observe(_),()=>E.disconnect()},[])');
  // Only mount the pieces once the board has real geometry. Centre each on
  // the same intersection as the SVG grid, hit targets and move markers.
  next = one(next, 'children:p.map(({piece:_,square:E})=>L.jsx(__,',
    'children:b>0&&p.map(({piece:_,square:E})=>L.jsx(__,');
  next = one(next, 'm=Sn(s)*o+(o-h)/2,v=Le(s)*o+(o-h)/2',
    'm=Kt(Sn(s))*(o/en)-h/2,v=Zt(Le(s))*(o/en)-h/2');
  const hash = createHash('sha256').update(next).digest('hex').slice(0,10);
  const target = 'assets/index-' + hash + '.js';
  assert(!existsSync(path.join(dir, target)));
  writeFileSync(path.join(dir, target),next,{flag:'wx'});
  writeFileSync(page,one(html,entry,target));
  unlinkSync(path.join(dir,entry));
  console.log(entry,'->',target);
}
