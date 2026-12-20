# 站点质量基线与验收（site-quality）

> 口径日期：2026-12-19（本轮全面优化后）。数据来源：`patrol/audit_site.mjs`（Playwright 全站只读体检）+ Chrome DevTools Lighthouse（线上实测）。

## 1. 体检方式
```bash
# 全站（sitemap + 游戏目录）只读体检，产出 <out>.json / <out>.md
node patrol/audit_site.mjs --out patrol/site_audit_YYYYMMDD
```
检查项：HTTP 200、`<title>`、`description`、`canonical`、`h1` 个数、`main` 地标、`img[alt]`、外部域名、console error、页面体积。

## 2. 当前基线（12-19 19:52，线上 70 页）
| 指标 | 值 | 门槛 |
|---|---:|---|
| 200 | 70 / 70 | 100% |
| 缺 description | 0 | 0 |
| 缺 canonical | 0 | 0 |
| 缺 alt | 0 | 0 |
| 缺 h1 | 0 | 0 |
| 缺 main | 2 | 仅冻结区允许（`/space/mecha/viewer.html`、`/games/3d-park/`） |
| 带外部域页面 | 1 | 仅 `/space/` 自有 API（`ai.xs06.de5.net`） |
| console error 页 | 0 | 0 |

## 3. 页面分档（Lighthouse，desktop）
| 页面 | 分数 | 备注 |
|---|---|---|
| `/` | 100 / 100 / 100 / 100 | a11y 96→100（补 `<main>`） |
| `/space/` | 100 / 100 / 100 / 100 | 性能冻结区，12-21 后处理 |
| `/space/law/` | 100 / 100 / 100 / 100 | Agentic 98→100（CLS 0.071→0，静态预填 meta） |
| `/space/notes.html` | 100 | |
| `/games/whack/` 等游戏 | 100 | 补 `<main>` + 隐藏 h1 |
| `/space/mecha/` | 80 | CLS 0.211，perf 冻结区，12-21 后处理 |

## 4. 已知遗留（不在本轮范围）
- `/space/mecha/` CLS 0.211；`viewer.html` 与 `/games/3d-park/` 缺 `<main>` —— 均在 perf 冻结区（12-21 M3 判定后处理）
- pet2 精灵图 100×106 显示 120px（`image-size-responsive`）—— 在 `/space/` app bundle 冻结区
- 响应头类建议（CSP `frame-ancestors`、`X-Content-Type-Options`）—— 需 Cloudflare 权限

## 5. 回归触发
- 新增/改动任何 HTML 页 → 必须跑 `node .github/scripts/build-sitemap.mjs` 并提交 `sitemap.xml` + `.github/sitemap-state.json`（`check-meta` 会拦）
- 新增静态资源目录 → 确认 `deploy/manifest.txt` 覆盖（`games/**` 已覆盖 `games/_shared/`）
- 新增文件必须先 `git add` 再 `assemble.py`（它按 `git ls-files` 收集）

## 6. 12-20 本地回归与维护

在仓库根目录执行。下列检查均只读，适合提交前复查。

```sh
node space/tools/build-notes.mjs --check
node .github/scripts/enhance-library.mjs --check
node .github/scripts/check-station.mjs
node .github/scripts/build-sitemap.mjs --check
```

- 笔记分页模板变化时，`node space/tools/build-notes.mjs --pages-only` 只生成子页面。笔记源或目录变动需要完整生成。导出精讲后先运行 `node .github/scripts/enhance-library.mjs`。每次改动 HTML 都重新运行 `node .github/scripts/build-sitemap.mjs` 并提交实际内容变化。
- `check-station.mjs` 逐帧检查桌宠 manifest，分别从仓库根目录和 space 解析资源清单，核对本地分享图和 og:url。3D 乐园首次补齐 og:url 后应移除临时豁免。
- 拼图只在选关加载 384px 预览，文件名与原图一致，位于 `games/puzzle/previews/`。进入游戏后使用 `games/_shared/sprites/` 原图。预览总字节预算为原图的 20%。新导出游戏时检查预览映射、入口文件指纹及计分栏窄屏布局。
- `tests/e2e/specs/works-mobile.spec.mjs` 覆盖拼图预览切换、方块游戏窄屏控制、代码块与笔记分页。`node tests/e2e/sw-e2e.js 5` 在安装浏览器依赖后验证法律工具缓存隔离、JSON 直达、未知资源和离线检索。
- 本地 320px 检查仅覆盖首次呈现与选定交互。上线后继续用独立浏览器复测，单独记录 URL、提交和加载时刻。历史 Lighthouse 分数沿用原测量日期。
