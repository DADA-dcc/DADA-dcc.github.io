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
  downloading: ['parsing', 'lost', 'error'],
  parsing:     ['rendering', 'downloading', 'lost', 'error'],
  rendering:   ['ready', 'lost', 'error'],
  ready:       ['lost'],
  lost:        ['ready', 'downloading', 'parsing', 'rendering', 'engine'],   // [B2] 恢复回到丢失前的状态；engine 只给手动重建用
  error:       ['probing'],
  unsupported: [],
};
const VIEW = {                                  // 每个状态下各元素是否显示
  idle:        { load: 1 }, probing: { load: 1 },
  unsupported: { fallback: 1 },
  engine:      { canvas: 1, progress: 1 },
  downloading: { canvas: 1, progress: 1 },
  parsing:     { canvas: 1, progress: 1 },
  rendering:   { canvas: 1, progress: 1 },
  ready:       { canvas: 1 },
  lost:        { canvas: 1, restore: 1 },
  error:       { load: 1 },
};
function mark(ns, name, detail) {
  const n = `xs:${ns}:${name}`;
  try { performance.mark(n, detail ? { detail } : undefined); } catch { try { performance.mark(n); } catch {} }
}


export function createBoot(root, opts) {
  const o = { ns: 'mecha', requireV2: false, minTextureSize: 2048, restoreTimeoutMs: 5000,
              stallMs: 15000, backoffMs: [1000, 3000], jitterMs: 500, retryAfterCapMs: 10000,
              glbUrl: '', ...opts };
  const test = window[`__XS_${o.ns.toUpperCase()}_TEST__`] || null;      // 只有 e2e 用 addInitScript 注入时才存在
  if (test) {
    test.states = test.states || [];
    test.frames = test.frames || 0;
    if (test.restoreTimeoutMs) o.restoreTimeoutMs = test.restoreTimeoutMs;
    if (test.stallMs) o.stallMs = test.stallMs;
    if (Array.isArray(test.backoffMs)) o.backoffMs = test.backoffMs;
    if (test.jitterMs != null) o.jitterMs = test.jitterMs;
    if (test.retryAfterCapMs) o.retryAfterCapMs = test.retryAfterCapMs;
  }


  const q = r => root.querySelector(`[data-role="${r}"]`);
  const el = { load: q('load'), canvas: q('canvas'), status: q('status'), fallback: q('fallback'), restore: q('restore'),
               progress: q('progress'), pct: q('pct'), fill: q('fill'), loading: q('loading') };
  // ---- P0-3：data-glb-src / data-glb-bytes 是唯一来源（不再从 options 传 glbUrl）----
  let glbBytes = Math.max(0, Math.floor(Number(root.dataset.glbBytes) || 0));   // 0 = 没有分母；R4.2 起每轮 boot 重读（回退会切换）
  if (root.dataset.glbSrc) o.glbUrl = new URL(root.dataset.glbSrc, document.baseURI).href;
  const label = q('load-label') || el.load;            // [E4] 只改按钮里的文字 span，不清掉图标
  const loadText = label.textContent;
  const M = {
    probing: '正在检测图形支持…',
    engine: '正在加载 3D 引擎…',
    downloading: '正在下载模型…',
    parsing: '正在解析模型…',
    rendering: '正在准备渲染…',
    unsupported: o.requireV2
      ? '当前浏览器无法运行 3D 预览（需要 WebGL 2），下面是静态渲染图。'
      : '当前浏览器无法运行 3D 预览（需要开启 WebGL 图形加速），下面是静态渲染图。',
    ready: '3D 模型已就绪。',                           // [O9]
    lost: '渲染中断，正在尝试恢复…',
    lostManual: '渲染中断，点击"恢复"重新加载。',
    error: '3D 引擎加载失败，请重试。',
  };
  const REASON_TEXT = {
    network: '网络连接失败，请检查网络后重试。',
    timeout: '下载超时，请重试。',
    'http-5xx': '服务器暂时不可用，请稍后重试。',
    'http-429': '请求过于频繁，请稍后重试。',
    'http-404': '模型文件不存在（404），请刷新页面后重试。',
    blocked: '模型下载被拦截（返回了网页），请稍后重试。',
    'bad-payload': '模型文件损坏，请重试。',
    parse: '模型解析失败，请重试。',
    offline: '网络已断开，请检查网络连接后重试。',
  };


  let state = 'idle', beforeLost = null, gen = 0, booted = false;
  let decodeAutoRetried = false;   // R5 #1：粘性解码错误自动重来最多 1 次（防循环）
  let engine = null, renderer = null, dispose = null, restoreTimer = 0;


  // ---- 渲染循环：只在 downloading/parsing/rendering/ready 状态且页面可见时运行 ----
  const loop = (() => {
    let fn = null, raf = 0;
    const want = () => fn && (state === 'downloading' || state === 'parsing' || state === 'rendering' || state === 'ready') && document.visibilityState === 'visible';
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
    if (el.loading) el.loading.hidden = !v.progress;
    if (el.progress) el.progress.hidden = !v.progress;
    el.status.textContent = s === 'error' ? (REASON_TEXT[reason] || M.error) : (M[s] || '');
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
        if (!live() || state !== 'rendering') return;
        booted = true;
        failStreak = 0;
        if (!set('ready')) return;
        setProgress(100);                     // P0-3：100 只在首帧后（ready）这一下
        if (document.activeElement === document.body) el.canvas.focus({ preventScroll: true });   // [O9] 按钮隐藏后焦点不丢
      },
      fail(reason) { if (live()) enterError(reason); },   // P0-2 接管：走统一终态出口
    };
  }


  // ---- [B4] 清理上一轮 ----
  function teardown() {
    gen++;                                             // 让上一轮所有晚到的回调失效
    attempt++;                                         // [P0-2] 上一轮在途 attempt 也一起作废
    clearTimeout(restoreTimer);
    clearTimeout(retryTimer);
    if (onlineHandler) { removeEventListener('online', onlineHandler); onlineHandler = null; }
    unmountHook = null;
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
    resetProgress();                          // P0-3：新一轮从 0 开始（含 error→重试）
    set('engine');
    // R4.2：引擎加载前做 WASM/decoder 预检；失败则 onFallback 切旧 GLB，loadEngine 跳过 decoder。
    let useMeshopt = true;
    if (typeof o.preflight === 'function') {
      try { useMeshopt = !!(await o.preflight()); } catch { useMeshopt = false; }
      if (my !== gen) return;                        // R4.2d：preflight 期间被 teardown/重试抢先 → 本轮作废
      if (!useMeshopt && typeof o.onFallback === 'function') { try { o.onFallback(); } catch {} }
      else if (useMeshopt && typeof o.onNoFallback === 'function') { try { o.onNoFallback(); } catch {} }   // R4.2d：回退不粘住
    }
    // R4.2：回退切换 data-glb-src/bytes 后，本轮要重新读取（URL 与分母都跟着换）。
    if (root.dataset.glbSrc) o.glbUrl = new URL(root.dataset.glbSrc, document.baseURI).href;
    glbBytes = Math.max(0, Math.floor(Number(root.dataset.glbBytes) || 0));
    let eng;
    try { eng = await o.loadEngine(useMeshopt); }
    catch {
      if (my !== gen) return;
      mark(o.ns, 'fail', { reason: 'engine-load' });
      return set('error', { reason: 'engine-load' });
    }
    if (my !== gen) return;                            // R4.2e：先取局部再查 gen，过期 boot 不得写回 engine
    engine = eng;
    try { renderer = o.createRenderer(engine, el.canvas); el.canvas.dataset.used = '1'; }
    catch { return unsupported('webgl-init'); }
    if (test) {                                        // [B5] A10/A11 用同一个扩展对象来丢失和恢复 context
      const ext = renderer.getContext().getExtension('WEBGL_lose_context');
      test.lose = () => ext && ext.loseContext();
      test.restore = () => ext && ext.restoreContext();
    }
    watchContext(el.canvas, my);
    set('downloading');
    setProgress(5);                           // P0-3：engine 段收尾 → downloading 段起点 5
    const ctx = makeCtx(my);
    let h = null;
    try { h = await o.run(ctx); }
    catch (e) {
      if (my !== gen) return;
      mark(o.ns, 'fail', { reason: 'run' });
      set('error', { reason: 'run' });
      setTimeout(() => { throw e; });                   // [B3] 不吞异常
      return;
    }
    if (typeof h === 'function') h = { dispose: h };     // 兼容 P0-1 的旧返回形态
    h = h || {};
    if (my !== gen) { try { h?.dispose?.(); } catch {} return; }
    dispose = h?.dispose || null;
    unmountHook = h?.unmountModel || null;
    await loadGLB(my, ctx, h?.mountModel);               // ← 新增：下载 + 解析 + 重试
  }


  // ================== P0-2：GLB 下载 + 解析 + 重试 ==================
  let attempt = 0;            // 尝试编号：每次 fetch 尝试 +1（与 P0-1 的 gen 分开，见 §4.2）
  let retryTimer = 0;         // 退避的 setTimeout
  let failStreak = 0;         // 连续进入 error 的次数；到 ready 清零
  let onlineHandler = null;   // offline 的 online 监听
  let unmountHook = null;     // viewer.html 的模型级卸载（applyModel 挂载后登记）

  function sleep(ms) { return new Promise(res => { retryTimer = setTimeout(res, ms); }); }

  function withBust(u) {       // ?r=<时间戳>：绕开边缘节点/SW 的坏缓存
    const x = new URL(u, document.baseURI);
    x.searchParams.set('r', String(Date.now()));
    return x.href;
  }

  function retryAfterMs(res) { // 整数秒或 HTTP-date（RFC 7231）都认；没有/不合法返回 0
    const v = res.headers.get('retry-after');
    if (!v) return 0;
    const n = Number(v);
    if (Number.isFinite(n) && n > 0) return Math.min(n * 1000, o.retryAfterCapMs);
    const at = new Date(v).getTime();
    if (Number.isFinite(at)) { const d = at - Date.now(); if (d > 0) return Math.min(d, o.retryAfterCapMs); }
    return 0;
  }

  async function parseGLB(buffer) {  // GLTFLoader.parse 包成 Promise（r128 签名 parse(data,path,onLoad,onError)）
    const gltf = await new Promise((resolve, reject) => {
      new engine.GLTFLoader().parse(buffer, new URL(o.glbUrl, document.baseURI).href, resolve, reject);
    });
    if (test && test.parseDelayMs) await sleep(test.parseDelayMs);   // [B5] 给「解析期间 context 丢失」拉开时间窗
    return gltf;
  }

  function pickDenominator(res) {                       // P0-3 ②：分母的选取顺序
    if (glbBytes > 0) return glbBytes;                 // ① HTML 的 data-glb-bytes，唯一权威来源
    if (!res.headers.get('content-encoding')) {         // ② 只在没有 Content-Encoding 时才信 Content-Length
      const n = Number(res.headers.get('content-length')) || 0;
      if (n > 0) return n;
    }
    return 0;                                           // ③ 0 = 不定进度（setIndeterminate）
  }

  // 一次尝试：{ ok:true, buffer } | { ok:false, reason, retryAfter?, stale?:true }
  async function fetchOnce(url, my) {
    const ac = new AbortController();
    let stall = 0, stalled = false;
    const arm = () => {                                // 连续 o.stallMs 没收到任何字节 → abort
      clearTimeout(stall);
      stall = setTimeout(() => { stalled = true; ac.abort(); }, o.stallMs);
    };
    try {
      arm();                                           // 连接/响应头阶段也要受 15s 保护
      const res = await fetch(url, { cache: 'reload', signal: ac.signal });
      if (my !== attempt) return { ok: false, stale: true };
      if (res.status === 404) return { ok: false, reason: 'http-404' };
      if (res.status === 429) return { ok: false, reason: 'http-429', retryAfter: retryAfterMs(res) };
      if (res.status >= 500)  return { ok: false, reason: 'http-5xx',  retryAfter: retryAfterMs(res) };
      if (!res.ok)            return { ok: false, reason: 'http-' + res.status };
      if ((res.headers.get('content-type') || '').toLowerCase().includes('text/html'))
        return { ok: false, reason: 'blocked' };        // Cloudflare 挑战页 → 不自动重试，记日志
      if (!res.body) return { ok: false, reason: 'bad-payload' };

      const reader = res.body.getReader();
      const chunks = []; let loaded = 0;
      const total = pickDenominator(res);               // P0-3 ②：attr → 无 Content-Encoding 的 CL → 0
      for (;;) {
        const { done, value } = await reader.read();
        if (my !== attempt) { try { reader.cancel(); } catch {} return { ok: false, stale: true }; }
        if (done) break;
        arm();                                          // 收到一个 chunk 就重置「停滞」计时
        chunks.push(value); loaded += value.byteLength;
        progressBytes(loaded, total);                   // ← P0-3 的接口，P0-2 只占位（§6.4）
      }
      const buf = new Uint8Array(loaded);
      let at = 0; for (const c of chunks) { buf.set(c, at); at += c.byteLength; }
      if (buf.length < 4 || buf[0] !== 0x67 || buf[1] !== 0x6c || buf[2] !== 0x54 || buf[3] !== 0x46)
        return { ok: false, reason: 'bad-payload' };    // 前 4 字节必须是 'glTF'
      return { ok: true, buffer: buf.buffer };
    } catch (e) {
      if (my !== attempt) return { ok: false, stale: true };
      if (stalled) return { ok: false, reason: 'timeout' };
      if (navigator.onLine === false) return { ok: false, reason: 'offline' };
      return { ok: false, reason: 'network' };
    } finally { clearTimeout(stall); }
  }

  function armOnline(my) {       // offline：等 online 事件，恢复后自动重试 1 次（走 start()）
    if (onlineHandler) removeEventListener('online', onlineHandler);
    onlineHandler = () => {
      removeEventListener('online', onlineHandler); onlineHandler = null;
      if (my === gen && state === 'error') start();
    };
    addEventListener('online', onlineHandler);
  }

  function disposeObject3D(root) {   // 解析出一半的场景：每个对象 geometry/material/texture 的 dispose()
    if (!root || !root.traverse) return;
    root.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
      for (const m of mats) {
        for (const k in m) { const v = m[k]; if (v && v.isTexture) v.dispose(); }
        m.dispose();
      }
    });
  }

  function advance(next) {            // [B4] lost 期间不丢推进：记恢复目标并放行
    if (state === 'lost') { beforeLost = next; return true; }
    return set(next);
  }

  function enterError(reason) {             // 终态 error 的统一出口
    try { unmountHook && unmountHook(); } catch {}
    failStreak++;
    mark(o.ns, 'fail', { reason });          // detail.reason = §4 表里的字符串
    if (set('error', { reason })) el.load.focus();   // 焦点移到「重试」按钮（它是 VIEW.error.load=1 的那个）
    if (failStreak >= 4) el.fallback.hidden = false;  // 首次 + 手动重试失败 3 次 → “查看静态大图”
  }

  async function loadGLB(my, ctx, mountModel) {
    let retry = 0;          // 已用的可重试类重试次数（上限 o.backoffMs.length = 2）
    let payloadRetry = 0;   // 已用的负载类重试次数（上限 1）
    let url = o.glbUrl;
    let first = true;       // 只在第一次 attempt 打 glb-start

    for (;;) {
      if (my !== gen) return;
      try { unmountHook && unmountHook(); } catch {}       // [B1] 重试前先做模型级卸载（幂等）
      const id = ++attempt;                                // 本次 attempt 的编号
      if (first) { first = false; mark(o.ns, 'glb-start'); }

      const r = await fetchOnce(url, id);
      if (id !== attempt || my !== gen) return;            // 过期 attempt：什么都不做（§4.2）
      if (r.ok) {
        mark(o.ns, 'glb-done');                            // 下载完成
        try { performance.measure('xs:mecha:glb', 'xs:mecha:glb-start', 'xs:mecha:glb-done'); } catch {}
        if (!advance('parsing')) return;
        setProgress(92);
        let gltf;
        try { gltf = await parseGLB(r.buffer); }
        catch (e) {
          if (id !== attempt || my !== gen) return;
          if (e && e.__xsSticky && !decodeAutoRetried) {   // R5 #1：仅粘性解码错误才自动走 fallback 重来，且每会话最多一次
            decodeAutoRetried = true;
            enterError('parse');
            start();
            return;
          }
          if (payloadRetry < 1) {                          // parse：同上 1 次，之后手动
            payloadRetry++; mark(o.ns, 'retry', { n: payloadRetry, reason: 'parse' });
            url = withBust(o.glbUrl);
            if (!advance('downloading')) return;           // 回 downloading 重新下载
            continue;
          }
          return enterError('parse');
        }
        if (id !== attempt || my !== gen) return;
        if (!advance('rendering')) return;
        mark(o.ns, 'parse-done');
        setProgress(98);
        try { unmountHook && unmountHook(); } catch {}     // [B1] mountModel 前先卸载旧模型
        try { mountModel(gltf, ctx); } catch (e) { try { disposeObject3D(gltf.scene); } catch {} throw e; }
        return;                                             // 之后 animate 的首帧调 ctx.ready() → set('ready')
      }

      const transient = r.reason === 'network' || r.reason === 'timeout'
        || r.reason === 'http-5xx' || r.reason === 'http-429';
      if (transient && retry < o.backoffMs.length) {        // 2 次：1s、3s ± 抖动
        retry++;
        mark(o.ns, 'retry', { n: retry, reason: r.reason });
        const wait = r.retryAfter || (o.backoffMs[retry - 1] + Math.floor(Math.random() * o.jitterMs));
        await sleep(wait);
        if (id !== attempt || my !== gen) return;
        continue;
      }
      if ((r.reason === 'bad-payload' || r.reason === 'parse') && payloadRetry < 1) {
        payloadRetry++;                                     // bad-payload：1 次，加 ?r=
        mark(o.ns, 'retry', { n: payloadRetry, reason: r.reason });
        url = withBust(o.glbUrl);
        continue;
      }
      if (r.reason === 'offline') armOnline(my);            // 等 online 事件
      if (r.reason === 'blocked') { try { console.warn('[mecha] GLB blocked: content-type text/html'); } catch {} }
      return enterError(r.reason);
    }
  }

  // ===== P0-3：进度（唯一写点）=====
  let pShown = 0, pNext = 0, pRaf = 0, pIndet = false, pWarned = false;

  function resetProgress() {               // boot() 开头调用：新一轮从 0 开始，清掉上一轮
    if (pRaf) cancelAnimationFrame(pRaf);
    pRaf = 0; pShown = 0; pNext = 0; pIndet = false; pWarned = false;
    if (el.progress) { el.progress.setAttribute('aria-valuenow', '0'); el.progress.removeAttribute('aria-valuetext'); }
    if (el.pct) el.pct.textContent = '0%';
    if (el.fill) el.fill.style.width = '0%';
  }

  function flushProgress() {               // rAF 回调：一帧最多写一次 DOM
    pRaf = 0;
    if (pNext <= pShown) return;
    pShown = pNext;
    // 未知分母时进度条保持不定态。解析/渲染阶段仍会推进内部阶段值，
    // 但不能把这些阶段点写成 aria-valuenow，否则会误导为有可靠百分比。
    if (pIndet && pShown < 100) return;
    pIndet = false;
    if (el.progress) { el.progress.setAttribute('aria-valuenow', String(pShown)); el.progress.removeAttribute('aria-valuetext'); }
    if (el.pct) el.pct.textContent = pShown + '%';
    if (el.fill) el.fill.style.width = pShown + '%';
  }

  function setProgress(n) {                // 唯一数字写点：floor + 只增不减 + rAF 节流
    const v = Math.floor(Math.max(0, Math.min(100, n)));
    // Content-Encoding 或缺少分母时，下载阶段只报告已加载字节数。
    // 解析阶段的固定状态点（92/98）仍可恢复为确定态，便于用户知道模型
    // 已离开下载阶段。下载过程产生的 5–90 会继续保持不定态。
    if (pIndet && v < 92) { pNext = Math.max(pNext, v); return; }
    if (pIndet && v >= 92) pIndet = false;
    if (v <= pShown) return;               // 只增不减：比已显示的还小 → 丢掉
    pNext = Math.max(pNext, v);
    if (!pRaf) pRaf = requestAnimationFrame(flushProgress);
  }

  function setIndeterminate(loaded) {       // total===0：remove aria-valuenow，只报「已加载 N KB」
    if (!pIndet) { pIndet = true; if (el.progress) el.progress.removeAttribute('aria-valuenow'); }
    const kb = Math.round(loaded / 1024);
    if (el.progress) el.progress.setAttribute('aria-valuetext', '已加载 ' + kb + ' KB');
    if (el.pct) el.pct.textContent = '已加载 ' + kb + ' KB';
  }

  function progressBytes(loaded, total) {   // P0-3 整段换掉（T206 §4③）
    if (total > 0) {
      if (loaded > total && !pWarned) {     // HTML 的 data-glb-bytes 过期
        pWarned = true;
        try { console.warn('xs:mecha:denominator-mismatch', loaded, total); } catch {}
      }
      setProgress(5 + 85 * Math.min(loaded / total, 1));   // 5 → 90；loaded>D 时 Math.min 钳在 90
    } else {
      setIndeterminate(loaded);
    }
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
      if (beforeLost) set(beforeLost);                    // [B2/E1] 不管手动按钮是否已经可点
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
