import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = process.env.E2E_REPO_ROOT ? path.resolve(process.env.E2E_REPO_ROOT) : path.resolve(HERE, '../..');

/**
 * SW 更新参数表（一张表驱动 SW 更新测试）。
 *
 * 路径按仓库实际结构：3d-park 在 /games/3d-park/（不是 /space/3d-park/）。
 * 版本口径：
 *  - home 行的 current / current-1 在运行时从仓库 space/sw.js 解析，版本号递增后不用改表；
 *  - park-v19：v18 -> v19，immediate -> immediate；
 *  - park-v20：v19 -> v20，immediate -> prompt，尚未发布（pending: true），
 *    照样跑（用模拟版本验证机制），但不参与一致性检查；v20 发布时删掉 pending。
 *
 * 模式定义（与业务侧 sw.js / 页面端约定一致）：
 *  - immediate：install 完成后 skipWaiting()，activate 后 clients.claim()，页面不弹提示、不自动刷新；
 *  - prompt：install 后停在 waiting，收到 SKIP_WAITING 才激活；页面检测到 waiting 的 SW
 *    就显示提示条，用户点击后发消息，controllerchange 后刷新一次。
 */
export const SW_MATRIX = [
  {
    id: 'home',
    page: '/space/',
    sw: '/space/sw.js',
    scope: '/space/',
    from: 'current-1',
    to: 'current',
    fromMode: 'immediate',
    toMode: 'immediate',
  },
  {
    id: 'park-v19',
    page: '/games/3d-park/',
    sw: '/games/3d-park/sw.js',
    scope: '/games/3d-park/',
    from: 'park-v18',
    to: 'park-v19',
    fromMode: 'immediate',
    toMode: 'immediate',
  },
  {
    id: 'park-v20',
    page: '/games/3d-park/',
    sw: '/games/3d-park/sw.js',
    scope: '/games/3d-park/',
    from: 'park-v19',
    to: 'park-v20',
    fromMode: 'immediate',
    toMode: 'prompt',
    pending: true,
  },
];

// 纳入一致性检查的 SW（law 的 SW 不在本表范围）
export const SW_FILES = ['/space/sw.js', '/games/3d-park/sw.js'];

export function swFilePath(root, swPath) {
  return path.join(root, swPath.replace(/^\//, ''));
}

export function parseSwInfo(source) {
  const versionMatch = source.match(/(?:const|let|var)\s+(CACHE_VERSION|VERSION)\s*=\s*['"]([^'"]+)['"]/);
  const modeMatch = source.match(/(?:const|let|var)\s+UPDATE_MODE\s*=\s*['"]([^'"]+)['"]/);
  return {
    version: versionMatch ? versionMatch[2] : null,
    versionVar: versionMatch ? versionMatch[1] : null,
    mode: modeMatch ? modeMatch[1] : null,
    hasGetVersion: /GET_VERSION/.test(source),
  };
}

export function readSwInfo(root, swPath) {
  const file = swFilePath(root, swPath);
  if (!fs.existsSync(file)) return { version: null, versionVar: null, mode: null, hasGetVersion: false };
  return parseSwInfo(fs.readFileSync(file, 'utf8'));
}

export function prevVersion(version) {
  if (!version) return null;
  const m = version.match(/\d+/);
  if (!m) return `${version}-prev`;
  const n = Math.max(0, Number(m[0]) - 1);
  return version.slice(0, m.index) + String(n).padStart(m[0].length, '0') + version.slice(m.index + m[0].length);
}

export function resolveMatrix(root = REPO_ROOT) {
  return SW_MATRIX.map((row) => {
    const info = readSwInfo(root, row.sw);
    const resolveVersion = (v) => {
      if (v === 'current') return info.version;
      if (v === 'current-1') return prevVersion(info.version);
      return v;
    };
    return { ...row, from: resolveVersion(row.from), to: resolveVersion(row.to), repoVersion: info.version, repoMode: info.mode };
  });
}

function listPageSources(root, pagePath) {
  const dir = path.join(root, pagePath.replace(/^\/|\/$/g, ''));
  const files = [];
  const add = (f) => {
    if (fs.existsSync(f) && fs.statSync(f).isFile()) files.push(f);
  };
  add(path.join(dir, 'index.html'));
  add(path.join(dir, 'main.js'));
  for (const sub of ['assets', 'js']) {
    const subDir = path.join(dir, sub);
    if (fs.existsSync(subDir) && fs.statSync(subDir).isDirectory()) {
      for (const name of fs.readdirSync(subDir)) {
        if (/\.m?js$/.test(name)) add(path.join(subDir, name));
      }
    }
  }
  return files;
}

export function pageHasSkipWaiting(root, pagePath) {
  return listPageSources(root, pagePath).some((f) => fs.readFileSync(f, 'utf8').includes('SKIP_WAITING'));
}

/**
 * 一致性检查（不需要浏览器，PR 每个都跑）：
 *  - 每个 SW 必须在表里找到一行 to 等于当前版本、且非 pending，toMode 与 UPDATE_MODE 一致；
 *  - 仓库里的 park 已是 v20，表里那行却还是 pending -> 报错「SW 参数表没有更新」；
 *  - UPDATE_MODE 为 prompt 时，页面端脚本里必须能找到 SKIP_WAITING，否则报错。
 *
 * 业务侧 sw.js 尚未暴露 UPDATE_MODE / GET_VERSION 时（当前仓库处于此过渡态），
 * 严格检查降级为 legacy 警告，待业务侧提交落地后自动生效。
 */
export function checkSwMatrix(root = REPO_ROOT) {
  const rows = resolveMatrix(root);
  const issues = [];
  const warnings = [];
  const infos = {};

  for (const sw of SW_FILES) infos[sw] = readSwInfo(root, sw);

  for (const id of ['home', 'park-v19', 'park-v20']) {
    if (!rows.some((r) => r.id === id)) issues.push({ rule: 'sw-matrix/table', message: `SW 参数表缺少 ${id} 行` });
  }

  const missingContract = SW_FILES.filter((sw) => !infos[sw].mode || !infos[sw].hasGetVersion);
  const legacy = missingContract.length > 0;
  if (legacy) {
    warnings.push(
      `legacy: ${missingContract.join(', ')} 尚未暴露 UPDATE_MODE / GET_VERSION，跳过严格一致性检查（需业务侧 sw.js 配合提交）`
    );
  } else {
    for (const sw of SW_FILES) {
      const info = infos[sw];
      const candidates = rows.filter((r) => r.sw === sw);

      const currentRow = candidates.find((r) => !r.pending && r.to === info.version);
      if (!currentRow) {
        issues.push({
          rule: 'sw-matrix/current-row',
          message: `${sw} 当前版本 ${info.version} 在参数表中没有对应的非 pending 行（to 应等于当前版本）`,
        });
      } else if (currentRow.toMode !== info.mode) {
        issues.push({
          rule: 'sw-matrix/mode-mismatch',
          message: `${sw} UPDATE_MODE=${info.mode}，参数表 ${currentRow.id} 的 toMode=${currentRow.toMode}`,
        });
      }

      for (const r of candidates) {
        if (r.pending && r.to === info.version) {
          issues.push({
            rule: 'sw-matrix/pending-stale',
            message: `仓库 ${sw} 已是 ${info.version}，参数表 ${r.id} 仍标 pending：SW 参数表没有更新`,
          });
        }
      }

      if (info.mode === 'prompt') {
        for (const page of [...new Set(candidates.map((r) => r.page))]) {
          if (!pageHasSkipWaiting(root, page)) {
            issues.push({
              rule: 'sw-matrix/prompt-page-code',
              message: `${sw} 为 prompt 模式，但页面 ${page} 的脚本里找不到 SKIP_WAITING 提示代码`,
            });
          }
        }
      }
    }
  }

  return { ok: issues.length === 0, legacy, issues, warnings, rows, infos };
}
