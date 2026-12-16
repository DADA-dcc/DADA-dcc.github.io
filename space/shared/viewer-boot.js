// space/shared/viewer-boot.js —— v2
// 和具体模型无关。本步只有 mecha 使用；3d-park 复用另外立项（模块放哪个目录、SW 作用域、CSP 分组届时再定）。


export function probeWebGL({ requireV2 = false, minTextureSize = 2048 } = {}) {
  const c = document.createElement('canvas');            // 不插入页面
  let gl = null;
  try {
    gl = c.getContext('webgl2')
      || (!requireV2 && (c.getContext('webgl') || c.getContext('experimental-webgl')))
      || null;
  } catch { return { ok: false, reason: 'probe-error' }; }
  if (!gl) return { ok: false, reason: 'no-context' };
  const v = (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) ? 2 : 1;
  let maxTex = 0;
  try { maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) | 0; } catch {}
  try { gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch {}   // 释放：Safari 对同时存在的 context 数量有限制
  if (maxTex < minTextureSize) return { ok: false, reason: 'small-texture', v, maxTex };
  return { ok: true, v, maxTex };
}
// 注意：不要传 failIfMajorPerformanceCaveat（T206 §2②）


const NEXT = {
  idle:        ['probing'],
  probing:     ['unsupported', 'engine'],
  engine:      ['downloading', 'unsupported', 'error'],
  downloading: ['ready', 'lost', 'error'],
  ready:       ['lost'],
  lost:        ['ready', 'downloading', 'engine'],    // [B2] 恢复回到丢失前的状态；engine 只给手动重建用
  error:       ['probing'],
  unsupported: [],
};
const VIEW = {                                  // 每个状态下各元素是否显示
  idle:        { load: 1 }, probing: { load: 1 },
  unsupported: { fallback: 1 },
  engine:      { canvas: 1 }, downloading: { canvas: 1 }, ready: { canvas: 1 },
  lost:        { canvas: 1, restore: 1 },
  error:       { load: 1 },
};
function mark(ns, name, detail) {
  const n = `xs:${ns}:${name}`;
  try { performance.mark(n, detail ? { detail } : undefined); } catch { try { performance.mark(n); } catch {} }
}


export function createBoot(root, opts) {
  const o = { ns: 'mecha', requireV2: false, minTextureSize: 2048, restoreTimeoutMs: 5000, ...opts };
  const test = window[`__XS_${o.ns.toUpperCase()}_TEST__`] || null;      // 只有 e2e 用 addInitScript 注入时才存在
  if (test) {
    test.states = test.states || [];
    test.frames = test.frames || 0;
    if (test.restoreTimeoutMs) o.restoreTimeoutMs = test.restoreTimeoutMs;
  }


  const q = r => root.querySelector(`[data-role="${r}"]`);
  const el = { load: q('load'), canvas: q('canvas'), status: q('status'), fallback: q('fallback'), restore: q('restore') };
  const label = q('load-label') || el.load;            // [E4] 只改按钮里的文字 span，不清掉图标
  const loadText = label.textContent;
  const M = {
    probing: '正在检测图形支持…',
    engine: '正在加载 3D 引擎…',
    unsupported: o.requireV2
      ? '当前浏览器无法运行 3D 预览（需要 WebGL 2），下面是静态渲染图。'
      : '当前浏览器无法运行 3D 预览（需要开启 WebGL 图形加速），下面是静态渲染图。',
    ready: '3D 模型已就绪。',                           // [O9]
    lost: '渲染中断，正在尝试恢复…',
    lostManual: '渲染中断，点击"恢复"重新加载。',
    error: '3D 引擎加载失败，请重试。',
  };


  let state = 'idle', beforeLost = null, gen = 0, booted = false;
  let engine = null, renderer = null, dispose = null, restoreTimer = 0;


  // ---- 渲染循环：只在 downloading/ready 状态且页面可见时运行 ----
  const loop = (() => {
    let fn = null, raf = 0;
    const want = () => fn && (state === 'downloading' || state === 'ready') && document.visibilityState === 'visible';
    function tick(t) {
      raf = 0;
      try { fn(t); if (test) test.frames++; }          // [B5/O6] 帧计数，供 A10 验证恢复后确实在渲染
      catch (e) { renderFailed(e); return; }           // [B3]
      if (want()) raf = requestAnimationFrame(tick);
    }
    function sync() {
      const go = want();
      root.dataset.loop = go ? 'running' : (fn && state === 'ready' ? 'paused' : 'stopped');
      if (go && !raf) raf = requestAnimationFrame(tick);
      if (!go && raf) { cancelAnimationFrame(raf); raf = 0; }
    }
    return { set(f) { fn = f; sync(); }, clear() { fn = null; sync(); }, sync };
  })();
  document.addEventListener('visibilitychange', () => loop.sync());


  // ---- [B1] 写属性、切换显示，不检查状态转换 ----
  function apply(s, reason) {
    root.dataset.state = s;
    if (reason) root.dataset.reason = reason; else delete root.dataset.reason;
    const v = VIEW[s];
    el.load.hidden = !v.load; el.load.disabled = s === 'probing';
    label.textContent = s === 'error' ? '重试' : loadText;
    el.canvas.hidden = !v.canvas;
    el.fallback.hidden = !v.fallback;
    el.restore.hidden = !v.restore;
    el.status.textContent = M[s] || '';
    loop.sync();
  }
  // ---- [B1] 检查转换是否合法 ----
  function set(next, { reason } = {}) {
    if (!NEXT[state].includes(next)) return false;
    state = next;
    apply(next, reason);
    if (test) test.states.push(next);                  // [B5] 同步记录，不会漏掉 probing
    return true;
  }


  // ---- [B4] 每一代 boot 一份 ctx ----
  function makeCtx(my) {
    const live = () => my === gen;
    return {
      get engine() { return engine; }, get renderer() { return renderer; }, get canvas() { return el.canvas; },
      rebuild: booted,                                 // [E3] true 时打 rebuild-frame，不再打 first-frame
      loop: { set: f => { if (live()) loop.set(f); }, clear: () => { if (live()) loop.clear(); } },
      mark: (n, d) => mark(o.ns, n, d),
      ready() {
        if (!live() || state !== 'downloading') return;
        booted = true;
        set('ready');
        if (document.activeElement === document.body) el.canvas.focus({ preventScroll: true });   // [O9] 按钮隐藏后焦点不丢
      },
      fail(reason) { if (live()) mark(o.ns, 'fail', { reason }); },   // [O5] P0-1 只打点，不改状态；P0-2 接管
    };
  }


  // ---- [B4] 清理上一轮 ----
  function teardown() {
    gen++;                                             // 让上一轮所有晚到的回调失效
    clearTimeout(restoreTimer);
    loop.clear();
    try { dispose?.(); } catch {}
    dispose = null;
    try { renderer?.dispose(); } catch {}
    renderer = null;
    if (el.canvas.dataset.used) {                      // 用过的 canvas 绑着旧的 context，必须换新的
      const fresh = el.canvas.cloneNode(false);
      delete fresh.dataset.used;
      el.canvas.replaceWith(fresh);
      el.canvas = fresh;
    }
  }


  function unsupported(reason) {
    try { renderer?.dispose(); } catch {}
    renderer = null;
    set('unsupported', { reason });
    mark(o.ns, 'unsupported', { reason });
    el.fallback.focus();
  }


  async function start() {
    if (!set('probing')) return;                       // 双击、重复触发都在这里被挡掉
    mark(o.ns, 'probe');                               // [B7] perf 的新起点
    if (renderer || dispose) teardown();               // [B4] 从 error('run') 重试时先清理
    const p = probeWebGL({ requireV2: o.requireV2, minTextureSize: o.minTextureSize });
    root.dataset.webgl = p.ok ? String(p.v) : '0';
    if (!p.ok) return unsupported(p.reason);           // 这时还没有请求 three 和 GLB
    await boot();
  }


  async function boot() {
    const my = ++gen;
    set('engine');
    try { engine = await o.loadEngine(); }
    catch {
      if (my !== gen) return;
      mark(o.ns, 'fail', { reason: 'engine-load' });
      return set('error', { reason: 'engine-load' });
    }
    if (my !== gen) return;
    try { renderer = o.createRenderer(engine, el.canvas); el.canvas.dataset.used = '1'; }
    catch { return unsupported('webgl-init'); }
    if (test) {                                        // [B5] A10/A11 用同一个扩展对象来丢失和恢复 context
      const ext = renderer.getContext().getExtension('WEBGL_lose_context');
      test.lose = () => ext && ext.loseContext();
      test.restore = () => ext && ext.restoreContext();
    }
    watchContext(el.canvas, my);
    set('downloading');
    let d = null;
    try { d = (await o.run(makeCtx(my))) || null; }
    catch (e) {
      if (my !== gen) return;
      mark(o.ns, 'fail', { reason: 'run' });
      set('error', { reason: 'run' });
      setTimeout(() => { throw e; });                  // [B3] 不吞异常
      return;
    }
    if (my !== gen) { try { d?.(); } catch {} return; }   // [B4] 过期的 run 返回的 dispose 立即执行
    dispose = d;
  }


  // ---- context 丢失 ----
  function watchContext(canvas, my) {
    canvas.addEventListener('webglcontextlost', e => {
      e.preventDefault();
      if (my !== gen) return;
      const prev = state;
      if (!set('lost')) return;
      beforeLost = prev;                               // [B2]
      el.restore.disabled = true;
      clearTimeout(restoreTimer);
      restoreTimer = setTimeout(enableManual, o.restoreTimeoutMs);
    });
    canvas.addEventListener('webglcontextrestored', () => {
      if (my !== gen || state !== 'lost') return;
      clearTimeout(restoreTimer);
      set(beforeLost === 'ready' ? 'ready' : 'downloading');   // [B2/E1] 不管手动按钮是否已经可点
    });
  }
  function enableManual() {
    if (state !== 'lost') return;
    el.restore.disabled = false;
    el.status.textContent = M.lostManual;
  }
  function renderFailed(e) {                           // [B3]
    mark(o.ns, 'fail', { reason: 'render' });
    const prev = state;
    if (set('lost')) { beforeLost = prev; enableManual(); }   // 不是 context 丢失，不会自动恢复，直接允许手动
    setTimeout(() => { throw e; });
  }
  async function rebuild() {
    if (state !== 'lost' || el.restore.disabled) return;
    teardown();
    await boot();                                      // lost → engine → downloading → ready；GLB 命中 HTTP 缓存
  }


  el.load.addEventListener('click', start);
  el.restore.addEventListener('click', rebuild);
  apply('idle');                                       // [B1] 去掉按钮的 hidden，让按钮出现
  return { start, get state() { return state; } };     // [D2] 删除 bootInit
}
