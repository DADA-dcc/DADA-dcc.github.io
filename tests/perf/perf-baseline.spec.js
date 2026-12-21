const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');
const requireE2E = createRequire(path.resolve(__dirname, '../e2e/package.json'));
const { test, devices } = requireE2E('@playwright/test');

const PAGES = [
  { id: 'home', path: '/space/', waitMark: 'xs:app:ready' },
  { id: 'notes', path: '/space/notes.html', waitMark: null },
  { id: 'mecha', path: '/space/mecha/viewer.html', waitMark: 'xs:mecha:first-frame' },
  { id: 'park', path: '/games/3d-park/', waitMark: 'xs:park:first-frame', fps: true },
];

const ROOT = path.resolve(__dirname, '../..');
const OUT = path.resolve(ROOT, process.env.PERF_OUT || 'perf-results');
const RAW = path.join(OUT, 'raw');
const BASE_URL = process.env.PERF_BASE_URL || 'https://xs06.is-a.dev';
const RUNS = Math.max(1, Number.parseInt(process.env.PERF_RUNS || '5', 10) || 5);
const pageRuns = new Map(PAGES.map((page) => [page.id, []]));
let deployedAssetHash = null;
let chromiumVersion = null;

function pageUrl(pageDef) {
  try { return new URL(pageDef.path, BASE_URL).href; }
  catch (error) { return BASE_URL.replace(/\/$/, '') + pageDef.path; }
}

function emptyRun(i, cache) {
  return {
    i,
    cache,
    timeout: false,
    nav: { ttfb: null, dcl: null, load: null },
    paint: { fcp: null, lcp: null },
    cls: 0,
    longTasks: { count: 0, totalMs: 0 },
    marks: {},
    measures: {},
    res: { count: 0, transferKB: 0, glb: null },
    fps: null,
  };
}

function recordError(run, error) {
  const message = error && error.message ? error.message : String(error);
  if (!run.errors) run.errors = [];
  run.errors.push(message);
  if ((error && error.name === 'TimeoutError') || /timeout/i.test(message)) run.timeout = true;
}

function writeJson(file, value) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
  } catch (error) {
    console.warn('性能数据落盘失败：' + file, error);
  }
}

function installObserver() {
  window.__xsObs = { lcp: 0, cls: 0, lt: [] };
  try {
    new PerformanceObserver((list) => {
      list.getEntries().forEach((entry) => { window.__xsObs.lcp = entry.startTime; });
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  } catch (error) {}
  try {
    new PerformanceObserver((list) => {
      list.getEntries().forEach((entry) => {
        if (!entry.hadRecentInput) window.__xsObs.cls += entry.value;
      });
    }).observe({ type: 'layout-shift', buffered: true });
  } catch (error) {}
  try {
    new PerformanceObserver((list) => {
      list.getEntries().forEach((entry) => { window.__xsObs.lt.push(entry.duration); });
    }).observe({ type: 'longtask', buffered: true });
  } catch (error) {}
}

function readPageMetrics() {
  const navigation = performance.getEntriesByType('navigation')[0];
  const fcp = performance.getEntriesByName('first-contentful-paint')[0];
  const observed = window.__xsObs || { lcp: 0, cls: 0, lt: [] };
  const longTasks = Array.isArray(observed.lt) ? observed.lt : [];
  const marks = {};
  const measures = {};
  performance.getEntriesByType('mark').forEach((entry) => {
    if (entry.name.startsWith('xs:')) marks[entry.name] = entry.startTime;
  });
  performance.getEntriesByType('measure').forEach((entry) => {
    if (entry.name.startsWith('xs:')) measures[entry.name] = entry.duration;
  });
  const resources = performance.getEntriesByType('resource');
  const glb = resources.find((entry) => /\.glb(?:$|\?)/.test(entry.name));
  return {
    nav: {
      ttfb: navigation ? navigation.responseStart : null,
      dcl: navigation ? navigation.domContentLoadedEventEnd : null,
      load: navigation ? navigation.loadEventEnd : null,
    },
    paint: {
      fcp: fcp ? fcp.startTime : null,
      lcp: observed.lcp || null,
    },
    cls: observed.cls || 0,
    longTasks: {
      count: longTasks.length,
      totalMs: longTasks.reduce((sum, duration) => sum + duration, 0),
    },
    marks,
    measures,
    res: {
      count: resources.length,
      transferKB: resources.reduce((sum, entry) => sum + (entry.transferSize || 0), 0) / 1024,
      glb: glb ? { transferKB: (glb.transferSize || 0) / 1024, ms: glb.duration } : null,
    },
  };
}

function sampleFps(page) {
  return page.evaluate(() => new Promise((resolve) => {
    const deltas = [];
    const startedAt = performance.now();
    let previous = 0;
    let finished = false;

    function finish() {
      if (finished) return;
      finished = true;
      const sortedDeltas = deltas.slice().sort((a, b) => a - b);
      const fpsValues = deltas.filter((value) => value > 0).map((value) => 1000 / value).sort((a, b) => a - b);
      const median = (values) => {
        if (!values.length) return null;
        const middle = Math.floor(values.length / 2);
        return values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
      };
      resolve({
        median: median(fpsValues),
        p95FrameMs: sortedDeltas.length
          ? sortedDeltas[Math.min(sortedDeltas.length - 1, Math.ceil(sortedDeltas.length * 0.95) - 1)]
          : null,
        frames: deltas.length,
        sampleMs: performance.now() - startedAt,
      });
    }

    function frame(now) {
      if (finished) return;
      if (previous) deltas.push(now - previous);
      previous = now;
      if (now - startedAt >= 5000) finish();
      else requestAnimationFrame(frame);
    }

    setTimeout(finish, 7000);
    requestAnimationFrame(frame);
  }));
}

async function bounded(promise, ms) {
  let timer;
  const timeout = new Promise((resolve, reject) => {
    timer = setTimeout(() => {
      const error = new Error('采集超时');
      error.name = 'TimeoutError';
      reject(error);
    }, ms);
  });
  try { return await Promise.race([promise, timeout]); }
  finally { clearTimeout(timer); }
}

async function captureAssetHash(page) {
  const html = await page.content();
  const match = html.match(/app\.([0-9a-f]{8})\.js/i);
  if (match) deployedAssetHash = match[1].toLowerCase();
}

async function prepareWarm(page) {
  await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return;
    const registrations = await navigator.serviceWorker.getRegistrations();
    if (!registrations.length) return;
    await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((resolve) => setTimeout(resolve, 10000)),
    ]);
  });
}

async function collectRun(page, pageDef, cache, i, preparationError) {
  const run = emptyRun(i, cache);
  if (preparationError) recordError(run, preparationError);
  let loaded = false;

  try {
    await page.goto(pageUrl(pageDef), { waitUntil: 'load', timeout: 30000 });
    loaded = true;
    if (pageDef.id === 'home') await captureAssetHash(page);
    if (pageDef.id === 'mecha') {
      // T147 的 viewer 是点击后加载；只触发既有入口，不改站点行为。
      await page.locator('#startView').click({ timeout: 5000 });
    }
  } catch (error) {
    recordError(run, error);
  }

  if (loaded && pageDef.waitMark) {
    try {
      await page.waitForFunction((name) => {
        return performance.getEntriesByType('mark').some((entry) => entry.name === name);
      }, pageDef.waitMark, { timeout: 45000 });
    } catch (error) {
      recordError(run, error);
    }
  }

  try { await page.waitForTimeout(3000); }
  catch (error) { recordError(run, error); }

  try {
    const metrics = await page.evaluate(readPageMetrics);
    run.nav = metrics.nav;
    run.paint = metrics.paint;
    run.cls = metrics.cls;
    run.longTasks = metrics.longTasks;
    run.marks = metrics.marks;
    run.measures = metrics.measures;
    run.res = metrics.res;
  } catch (error) {
    recordError(run, error);
  }

  if (loaded && pageDef.fps) {
    try { run.fps = await bounded(sampleFps(page), 10000); }
    catch (error) { recordError(run, error); }
  }

  writeJson(path.join(RAW, `${pageDef.id}-${cache}-${i}.json`), run);
  return run;
}

function valueAt(object, keyPath) {
  return keyPath.split('.').reduce((value, key) => {
    return value && typeof value === 'object' ? value[key] : undefined;
  }, object);
}

function stats(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  return { median, min: sorted[0], max: sorted[sorted.length - 1] };
}

function flattenRun(run) {
  const flattened = {};
  const paths = [
    'nav.ttfb', 'nav.dcl', 'nav.load', 'paint.fcp', 'paint.lcp', 'cls',
    'longTasks.count', 'longTasks.totalMs', 'res.count', 'res.transferKB',
    'res.glb.transferKB', 'res.glb.ms', 'fps.median', 'fps.p95FrameMs',
  ];
  paths.forEach((keyPath) => {
    const value = valueAt(run, keyPath);
    if (Number.isFinite(value)) flattened[keyPath] = value;
  });
  ['marks', 'measures'].forEach((group) => {
    Object.entries(run[group] || {}).forEach(([name, value]) => {
      if (Number.isFinite(value)) flattened[name] = value;
    });
  });
  // Derived durations are summary-only. Pair timestamps within one run.
  const marks = run.marks || {};
  for (const [name, start, end] of [
    ['decode-to-parse', 'glb-done', 'parse-done'],
    ['boot-to-first-frame', 'boot', 'first-frame'],
  ]) {
    const a = marks['xs:mecha:' + start];
    const b = marks['xs:mecha:' + end];
    if (Number.isFinite(a) && Number.isFinite(b) && b >= a) {
      flattened['xs:mecha:' + name] = b - a;
    }
  }
  return flattened;
}

function buildSummary(runs) {
  const summary = {};
  ['cold', 'warm'].forEach((cache) => {
    const flattened = runs.filter((run) => run.cache === cache).map(flattenRun);
    const names = new Set(flattened.flatMap((run) => Object.keys(run)));
    summary[cache] = {};
    Array.from(names).sort().forEach((name) => {
      const result = stats(flattened.map((run) => run[name]));
      if (result) summary[cache][name] = result;
    });
  });
  return summary;
}

for (const pageDef of PAGES) {
  for (let i = 1; i <= RUNS; i++) {
    test(`${pageDef.id} cold+warm ${i}`, async ({ browser }) => {
      const pair = [];
      let context = null;
      try {
        chromiumVersion = browser.version();
        context = await browser.newContext({ ...devices['Pixel 5'] });
        await context.addInitScript(installObserver);
        const page = await context.newPage();
        const cdp = await context.newCDPSession(page);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

        pair.push(await collectRun(page, pageDef, 'cold', i));
        let preparationError = null;
        try { await prepareWarm(page); }
        catch (error) { preparationError = error; }
        pair.push(await collectRun(page, pageDef, 'warm', i, preparationError));
      } catch (error) {
        ['cold', 'warm'].forEach((cache) => {
          if (pair.some((run) => run.cache === cache)) return;
          const run = emptyRun(i, cache);
          recordError(run, error);
          writeJson(path.join(RAW, `${pageDef.id}-${cache}-${i}.json`), run);
          pair.push(run);
        });
      } finally {
        pageRuns.get(pageDef.id).push(...pair);
        if (context) {
          try { await context.close(); }
          catch (error) { console.warn('关闭性能采集 context 失败', error); }
        }
      }
    });
  }
}

test.afterAll(async () => {
  const pages = PAGES.map((pageDef) => {
    const runs = (pageRuns.get(pageDef.id) || []).sort((a, b) => {
      return a.i - b.i || a.cache.localeCompare(b.cache);
    });
    return {
      id: pageDef.id,
      url: pageUrl(pageDef),
      runs,
      summary: buildSummary(runs),
    };
  });
  writeJson(path.join(OUT, 'perf-nightly.json'), {
    schema: 'xs-perf/1',
    collectedAt: new Date().toISOString(),
    gitSha: process.env.GIT_SHA || '',
    runId: process.env.RUN_ID || '',
    deployedAssetHash,
    env: {
      runner: process.env.RUNNER_OS === 'Linux' ? 'ubuntu-24.04' : (process.env.RUNNER_OS || 'local'),
      chromium: chromiumVersion,
      device: 'Pixel 5',
      cpuThrottle: 4,
      network: 'none',
      webgl: 'swiftshader',
    },
    pages,
  });
});
