import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.E2E_REPO_ROOT ? path.resolve(process.env.E2E_REPO_ROOT) : path.resolve(HERE, '../..');
const HOST = '127.0.0.1';
const DEFAULT_PORT = Number(process.env.E2E_PORT || 4173);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.mp4': 'video/mp4',
  '.glb': 'model/gltf-binary',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.pdf': 'application/pdf',
};

// 测试专用 SW 覆盖状态：key = sw 路径，value = { version, mode }
// 全局状态，所以 @sw 用例必须串行（--workers=1），每个用例开始前重置。
const swOverrides = new Map();

function getVersionHandler(versionVar) {
  return [
    '',
    '// __e2e: GET_VERSION 协议（业务侧 sw.js 原生暴露后不再注入）',
    "self.addEventListener('message', (event) => {",
    '  const data = event.data;',
    "  if (data && data.type === 'GET_VERSION') {",
    '    const port = event.ports && event.ports[0];',
    '    if (port) port.postMessage({ version: ' + versionVar + ', mode: UPDATE_MODE });',
    '  }',
    '});',
    '',
  ].join('\n');
}

/**
 * 把仓库里的真实 sw.js 改写成测试变体：只替换版本号和更新模式。
 * 若 sw.js 尚未暴露 UPDATE_MODE / GET_VERSION（过渡态），只注入这两项协议与模式开关，
 * 不改缓存/路由逻辑；业务侧落地后自动走原生分支。
 */
export function applySwOverride(source, { version, mode }) {
  if (!version || !/^[A-Za-z0-9._-]+$/.test(version)) throw new Error(`invalid version: ${version}`);
  if (mode !== 'immediate' && mode !== 'prompt') throw new Error(`invalid mode: ${mode}`);

  const versionRe = /((?:const|let|var)\s+(CACHE_VERSION|VERSION)\s*=\s*['"])([^'"]+)(['"])/;
  const m = source.match(versionRe);
  if (!m) throw new Error('version declaration (CACHE_VERSION/VERSION) not found');
  const versionVar = m[2];
  const nativeMode = /(?:const|let|var)\s+UPDATE_MODE\s*=\s*['"][^'"]+['"]/.test(source);

  let out = source.replace(versionRe, (_, pre, _name, _v, q) => `${pre}${version}${q}`);

  if (nativeMode) {
    out = out.replace(
      /((?:const|let|var)\s+UPDATE_MODE\s*=\s*['"])[^'"]+(['"])/,
      (_, pre, q) => `${pre}${mode}${q}`
    );
    if (!/GET_VERSION/.test(out)) out += getVersionHandler(versionVar);
    return out;
  }

  // 过渡态：注入 UPDATE_MODE 声明
  const declRe = new RegExp(`((?:const|let|var)\\s+${versionVar}\\s*=\\s*['"][^'"]+['"];)`);
  out = out.replace(declRe, `$1\nconst UPDATE_MODE = '${mode}';`);

  if (mode === 'prompt') {
    // 旧版 park sw.js 在 install 里无条件 skipWaiting；prompt 模式改为按模式判断
    out = out.replace(/await self\.skipWaiting\(\);/g, "if (UPDATE_MODE === 'immediate') await self.skipWaiting();");
  } else {
    // immediate 模式：install 完成后立即跳过等待（原逻辑无 skipWaiting 时由该监听器补上）
    out += [
      '',
      "// __e2e: immediate 模式 install 后 skipWaiting",
      "self.addEventListener('install', (event) => { if (UPDATE_MODE === 'immediate') event.waitUntil(self.skipWaiting()); });",
      '',
    ].join('\n');
  }
  out += getVersionHandler(versionVar);
  return out;
}

function sendJson(res, status, data) {
  const body = Buffer.from(JSON.stringify(data));
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': body.length, 'Cache-Control': 'no-store' });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > 64 * 1024) {
        reject(new Error('body too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export function createServer() {
  return http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url, `http://${HOST}`);
      let pathname;
      try {
        pathname = decodeURIComponent(u.pathname);
      } catch {
        res.writeHead(400, { 'Content-Type': 'text/plain' });
        return res.end('bad path');
      }

      if (pathname === '/__e2e/reset' && req.method === 'POST') {
        swOverrides.clear();
        return sendJson(res, 200, { ok: true, overrides: 0 });
      }

      if (pathname === '/__e2e/sw' && req.method === 'POST') {
        const raw = await readBody(req);
        let data;
        try {
          data = JSON.parse(raw || '{}');
        } catch {
          return sendJson(res, 400, { ok: false, error: 'invalid json' });
        }
        if (data.reset) {
          swOverrides.clear();
          return sendJson(res, 200, { ok: true, overrides: 0 });
        }
        const swPath = String(data.path || '');
        if (!swPath.startsWith('/') || !swPath.endsWith('/sw.js')) {
          return sendJson(res, 400, { ok: false, error: 'path must be an absolute */sw.js path' });
        }
        const file = path.join(ROOT, swPath);
        if (!fs.existsSync(file)) return sendJson(res, 404, { ok: false, error: `not found: ${swPath}` });
        try {
          // 预校验改写是否可行，避免把错误延迟到浏览器注册阶段
          applySwOverride(fs.readFileSync(file, 'utf8'), { version: data.version, mode: data.mode });
        } catch (e) {
          return sendJson(res, 400, { ok: false, error: e.message });
        }
        swOverrides.set(swPath, { version: String(data.version), mode: String(data.mode) });
        return sendJson(res, 200, { ok: true, path: swPath, version: data.version, mode: data.mode });
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { 'Content-Type': 'text/plain' });
        return res.end('method not allowed');
      }

      let rel = pathname;
      if (rel.endsWith('/')) rel += 'index.html';
      let file = path.join(ROOT, rel);
      const normRoot = path.normalize(ROOT + path.sep);
      if (!path.normalize(file).startsWith(normRoot) && path.normalize(file) !== path.normalize(ROOT)) {
        res.writeHead(403, { 'Content-Type': 'text/plain' });
        return res.end('forbidden');
      }
      if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
      if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('not found: ' + pathname);
      }

      const ext = path.extname(file).toLowerCase();
      const isSw = pathname.endsWith('/sw.js') || pathname === '/sw.js';
      const override = isSw ? swOverrides.get(pathname) : null;
      let body;
      if (override) {
        const source = fs.readFileSync(file, 'utf8');
        body = Buffer.from(applySwOverride(source, override), 'utf8');
      } else {
        body = fs.readFileSync(file);
      }
      const headers = {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Content-Length': body.length,
        // sw.js 一律 no-store；其他资源也 no-store 保证本地测试确定性
        'Cache-Control': 'no-store',
        'Service-Worker-Allowed': '/',
      };
      res.writeHead(200, headers);
      if (req.method === 'HEAD') return res.end();
      res.end(body);
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('server error: ' + String(e && e.message ? e.message : e));
    }
  });
}

export function startServer(port = DEFAULT_PORT) {
  return new Promise((resolve) => {
    const server = createServer();
    server.listen(port, HOST, () => resolve(server));
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startServer().then((server) => {
    const port = server.address().port;
    console.log(`[e2e-server] http://${HOST}:${port}/space/ (root=${ROOT})`);
  });
}
