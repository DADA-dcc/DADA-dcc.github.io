# 端到端测试（tests/e2e）说明

本目录是 XS 空间站的 Playwright Test 测试套件，覆盖主集 smoke、SW 更新参数表（`@sw`）、
隔离区（`@quarantine`）以及线上 CSP 扫描（`@full @csp`）。旧版 `sw-e2e.js`（基于 Playwright 库的
自定义脚本，5 个场景 30 项断言）保留并在 PR 工作流中继续运行。

## 目录

```
tests/e2e/
  playwright.config.mjs   Playwright 配置（nightly retries=0 / CI retries=1，chromium + webkit）
  server.mjs              本地静态服务器 + POST /__e2e/sw 测试覆盖接口（只用于测试）
  sw-matrix.mjs           SW 更新参数表 + 一致性检查（供 spec 与 tools 共用）
  ../../ops/csp/           Report-Only 策略唯一来源、已知违规台账与观察计时
  sw-e2e.js               旧版 SW 端到端脚本（node sw-e2e.js）
  specs/
    smoke.spec.mjs            主集快速用例（@smoke）
    sw-consistency.spec.mjs   SW 参数表一致性检查（@smoke，不需要浏览器）
    sw-matrix.spec.mjs        SW 参数表行为用例（@sw，必须串行）
    csp-sweep.spec.mjs        线上 CSP 扫描（@full @csp）
  tools/
    summarize.mjs        步骤摘要（分类 stable/flaky/failed/skipped、NDJSON 历史、PR 模式）
    gate.mjs             夜间门禁（ENFORCE=1 时 0/3 真失败才阻断）
    check-quarantine.mjs @quarantine 隔离区规则检查
    check-sw-matrix.mjs  SW 参数表一致性检查 CLI
    csp-aggregate.mjs    csp-sweep 违规按签名去重/部分重复统计/WAF 质询区分
    *.test.mjs           工具单测（node --test tools/*.test.mjs）
```

## 标签总表

| 标签 | 含义 | PR | 夜间 |
|---|---|---|---|
| 不打标签，或 `@smoke` | 快、确定、走本地服务器 | ✓（retries=1） | ✓（repeat-each=3） |
| `@full` | 慢，或者访问线上站点 | ✗ | ✓（repeat-each=3） |
| `@csp` | csp-sweep 专用，与 `@full` 一起打 | ✗ | 随 `@full` 一起跑 |
| `@sw` | SW 参数表，必须串行 | 第一周 ✗（旧版 `sw-e2e.js` 仍单独跑） | 单独一步 `--workers=1 --project=chromium` |
| `@quarantine` | 隔离中 | ✗ | 单独一步，repeat-each=3，永远不让任务失败 |

## 常用命令（在 `tests/e2e/` 下）

```bash
npm ci
npx playwright install --with-deps chromium webkit

# PR 主集（排除 @full/@quarantine/@sw，失败重试 1 次）
npx playwright test --grep-invert "@full|@quarantine|@sw" --retries=1
node tools/check-quarantine.mjs
node tools/summarize.mjs results --pr >> "$GITHUB_STEP_SUMMARY"

# 夜间全量（E2E_NIGHTLY=1 使 retries=0）
E2E_NIGHTLY=1 npx playwright test --grep-invert "@quarantine|@sw" --repeat-each=3 --retries=0
E2E_NIGHTLY=1 npx playwright test --grep @sw --grep-invert @quarantine --repeat-each=3 --retries=0 --workers=1 --project=chromium
E2E_NIGHTLY=1 npx playwright test --grep @quarantine --repeat-each=3 --retries=0 --pass-with-no-tests
node tools/csp-aggregate.mjs results/main.json results/csp-sweep.json >> "$GITHUB_STEP_SUMMARY"
node tools/summarize.mjs results ../../perf-data/e2e/nightly.ndjson >> "$GITHUB_STEP_SUMMARY"
node tools/gate.mjs results/main.json results/sw.json   # ENFORCE=1 才阻断

# 旧版 SW 脚本与工具单测
node sw-e2e.js
node --test tools/*.test.mjs
```

本地调试 csp-sweep 可用 `CSP_PAGES=/space/` 只跑指定页面，`CSP_BASE` 可改目标站点。`CSP_MODE` 支持 `local`、`live-inject`、`live-header`，缺省仍为 `live-inject`，因此既有 nightly 调用不变。

## 判定口径

- 夜间 `--retries=0` + `--repeat-each=3`：同一「用例 × 浏览器」按通过次数分类：
  3/3 稳定；1/3 或 2/3 为 flaky（统计，不让任务失败）；0/3 为真失败（观察期只标红，
  `E2E_NIGHTLY_ENFORCE=1` 后由 `tools/gate.mjs` 阻断）；skipped 不计入。
- PR 保持 `retries=1`，`tools/summarize.mjs --pr` 只列出「重试后才通过」的 flaky，不读历史、不做门禁。
- 每次夜间运行向 `perf-data` 分支的 `e2e/nightly.ndjson` 追加一行；某一步没有产出报告时也写一行并置
  `"ok": false` 与 `err`。NDJSON 记录 `pw`（Playwright 版本，锁死在 `package.json` 的 `1.56.1`，升级需单独提 PR）。
- Playwright 版本锁死在 `package.json`：`@playwright/test` 与 `playwright` 均为 `1.56.1`。

## @quarantine 隔离机制

标记写在用例上（标签决定在哪里跑，annotation 记录元数据，不另维护清单）：

```js
test('park › 全屏切换', {
  tag: ['@full', '@quarantine'],
  annotation: {
    type: 'quarantine',
    description: 'since=2026-12-17 until=2027-01-07 issue=#123 reason=webkit 下 fullscreenchange 偶发不触发',
  },
}, async ({ page }) => { /* 用例本身不动 */ });
```

- **准入**（满足任意一条，由人提 PR 确认）：近 7 晚里有 ≥2 晚是 flaky；或在 PR 上因偶发失败挡住合并 ≥2 次。
  真失败（稳定 0/3）不能隔离，那是 bug：要么修，要么 `test.fixme()` 并关联 issue。
- **规则**（`tools/check-quarantine.mjs`，PR CI 级别 E）：
  - `quarantine/meta`：必须有 `type: 'quarantine'` annotation，且 `since`、`until`、`issue`、`reason` 四项齐全；
  - `quarantine/expired`：`until` 早于今天（Asia/Shanghai）即报错；
  - `quarantine/max-days`：`until - since` 不超过 21 天；
  - `quarantine/cap`：隔离中的用例数不超过 `max(3, 总数的 5%)`；
  - `quarantine/tag-consistency`：有 `@quarantine` 标签就必须有 annotation，反之亦然。
- **隔离期间**：PR 用 `--grep-invert @quarantine` 排除；夜间单独一步 repeat=3，结果进摘要，永远不让任务失败。
  隔离区出现 0/3 时摘要会醒目标注「已从偶发恶化为坏了」。
- **退出**：隔离区连续 7 晚 chromium 和 webkit 都是 3/3，摘要提示「可出隔离」；出隔离提 PR 同时删除标签和 annotation。

## SW 参数表（sw-matrix.mjs）

模式定义：

| 模式 | SW 端 | 页面端 | 用户感受 |
|---|---|---|---|
| `immediate` | install 完成后 `skipWaiting()`，activate 后 `clients.claim()` | 不弹提示，不自动刷新，下一次导航用上新资源 | 无感 |
| `prompt` | install 后停在 waiting，收到 `SKIP_WAITING` 才激活 | 检测到 waiting 的 SW 显示提示条；点击后发消息，`controllerchange` 后刷新一次 | 由用户决定，游戏中不被打断 |

参数表（`SW_MATRIX`）：

| id | 页面 | SW | from → to | 模式 | 备注 |
|---|---|---|---|---|---|
| `home` | `/space/` | `/space/sw.js` | `current-1` → `current`（运行时从仓库 sw.js 解析） | immediate → immediate | 首页无状态需保护 |
| `park-v19` | `/games/3d-park/` | `/games/3d-park/sw.js` | park-v18 → park-v19 | immediate → immediate | 仓库实际路径是 `/games/3d-park/` |
| `park-v20` | `/games/3d-park/` | `/games/3d-park/sw.js` | park-v19 → park-v20 | immediate → prompt | `pending: true`，v20 发布后删掉 |

本地测试服务器 `server.mjs` 把仓库映射到 `http://127.0.0.1:4173`，`sw.js` 一律 `Cache-Control: no-store`；
`POST /__e2e/sw { path, version, mode }` 读取仓库里的真实 `sw.js`，只替换版本号与 `UPDATE_MODE` 再返回；
`POST /__e2e/reset` 重置全局状态（因此 `@sw` 必须 `--workers=1` 串行，每个用例开始前重置）。

> **当前过渡态说明**：截至本次提交，业务侧 `space/sw.js`、`games/3d-park/sw.js` 尚未暴露
> `UPDATE_MODE` / `GET_VERSION`（park 仍为 v18），页面端也还没有 v19/v20 的提示代码。
> 按分工边界本次只改 `tests/e2e/` 与工作流，不改 `space/` 与业务 sw.js：
> - `specs/sw-matrix.spec.mjs` 在 sw.js 缺少该契约时自动 `test.skip` 并写明原因，业务侧落地后自动启用；
> - `server.mjs` 在过渡态只注入 `UPDATE_MODE` / `GET_VERSION` 协议与模式开关（不改缓存/路由逻辑），
>   原生分支已就绪（`sw.js` 自带 `UPDATE_MODE` 时只替换其值）；
> - `specs/sw-consistency.spec.mjs` / `tools/check-sw-matrix.mjs` 在过渡态降级为 legacy 警告；
>   严格规则（当前版本无对应行、模式不符、v20 仍 pending、prompt 模式页面缺 `SKIP_WAITING`）
>   已由 `tools/sw-matrix.test.mjs` 用合成 fixture 验证。
> - `fixtures/sw-contract/` 是按 T191 方案写的最小 sw.js + 页面夹具，用于在业务侧未落地时验证 `@sw`
>   用例本身。运行：
>   `E2E_REPO_ROOT="$PWD/fixtures/sw-contract" E2E_NIGHTLY=1 npx playwright test specs/sw-matrix.spec.mjs --grep @sw --repeat-each=3 --retries=0 --workers=1 --project=chromium`
>   （本机实测 9/9 通过；把 park-v20 的 toMode 改成 immediate 时 prompt 断言会失败）。
> - `specs/sw-matrix.spec.mjs` 关闭了 trace（`test.use({ trace: 'off' })`）：Playwright tracing 会挂接
>   Service Worker target，在 headless Chromium 下与 `skipWaiting()/activate` 存在时序竞争，实测会
>   造成约 50% 假失败；其他用例仍保持 `trace: 'retain-on-failure'`。

## csp-sweep（@full @csp）

- 页面清单来自 `sitemap.xml` 加 `/space/mecha/viewer.html` 与 `/space/__csp_404__`。
  `local` 默认访问 `127.0.0.1:4173` 并读取 `E2E_REPO_ROOT` 指向的产物；`live-inject` 与
  `live-header` 默认访问 `https://xs06.is-a.dev`，均可用 `CSP_BASE` 覆盖。
- 策略唯一事实来源是 `ops/csp/policy-base.txt`、`policy-notes.txt`、`policy-webgl.txt`。
  `/space/notes.html` 与 `/space/notes/` 使用 notes；`/space/mecha/` 和 `/games/3d-park/` 使用 WebGL；
  其余页面使用 base。
- `local` 与 `live-inject` 通过 `page.route` 只给 document 响应加 Report-Only 头，并去掉
  report-uri/report-to；`live-header` 不注入，逐字核对线上响应头与策略文件，漂移会让用例失败。
- 用 `securitypolicyviolation` 收集 disposition、指令、blockedURI、sourceFile、行号和 sample，
  同时收集 meta 指令控制台警告。只有 `disposition=enforce` 的违规让用例失败；report-only
  新违规由聚合器发 warning 并写入 Job Summary，不阻断 CI。浏览器上下文不启用 bypassCSP。
- `serviceWorkers: block` 保证主集拦截生效，另有 `csp-sweep-sw` 允许 SW 单独检查首页。
- `tools/csp-aggregate.mjs` 保留原有重复命中、部分重复和 WAF 区分，并按
  `ops/csp/known-violations.json` 对比新增与未复现条目。抽样运行时不错误提示全量台账清理。
- `local` 的 Chromium 包含 theme-init 哈希一致性检查；脚本与哈希文件都未上线时明确跳过。
- 定时工作流 `.github/workflows/csp-observe.yml` 每天 UTC 19:00 跑 Chromium，每周四加跑 WebKit，
  上传 `csp-report.json` 与 `csp-report-webkit.json` 并保留 30 天。手动运行可选择 `live-header`，供未来分支 B 使用。
