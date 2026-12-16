# XS 性能基线采集口径

本目录对应 T204。当前提交只落地 PR-1：站点打点、采集 spec、独立 Playwright 配置与 Nightly workflow；不写入 PR-2 基线数据，不设置告警，也不加入 required checks。

## 标记约定

标记统一使用 `xs:<页面>:<事件>`，采集端只读取 `xs:` 前缀。基线冻结后不得改名。

| 页面 | 标记 |
|---|---|
| 首页 | `xs:app:exec`、`xs:app:ready`、`xs:app:idle`；measure `xs:app:boot` |
| mecha viewer | `xs:mecha:boot`、`xs:mecha:glb-start`、`xs:mecha:glb-done`、`xs:mecha:first-frame`；measure `xs:mecha:glb` |
| 3d-park | `xs:park:boot`、`xs:park:scene-ready`、`xs:park:first-frame`、`xs:park:interactive` |

当前首页没有 theme 切换机制，因此本提交刻意不打 `xs:theme:applied`。该标记留给 theme-init PR1，在实际给 `documentElement` 设置主题属性或 class 的既有语句之后添加，不新增内联脚本。

所有打点都通过静默 try/catch 包裹；首帧标记在模型或场景第一次 render 后的下一次 rAF 中只记录一次。canvas 不是 LCP 候选元素，mecha 与 3d-park 主看 first-frame；首页 LCP 仍有效。

## Nightly 只采集、不告警

- workflow：`.github/workflows/perf-nightly.yml`，每天 02:30 CST 执行，也可手动指定目标。
- 配置：`playwright.perf.config.js`，独立使用 `tests/perf`，不进入 e2e-pr；`retries: 0`、`workers: 1`、单测试超时 180 秒。
- 页面：`/space/`、`/space/notes.html`、`/space/mecha/viewer.html`、`/games/3d-park/`。
- 每页执行 5 组 cold + warm。cold 使用全新 context；warm 在同一 context 内等待已有 SW ready 后 reload，没有 SW 的页面只复用浏览器缓存。
- context 使用 Pixel 5；CDP 设置 CPU 4 倍降速；网络不额外限速，并记录为 `network: none`。
- Chromium 启动使用 ANGLE + SwiftShader。Runner 的 3D 首帧和 fps 是软件渲染结果，只能观察趋势，不代表真机。
- mecha 保留 T147 点击后加载：每次 `goto(load)` 后点击一次既有 `#startView`，再等待 `xs:mecha:first-frame`。
- 目标标记最多等待 45 秒；超时只写 `timeout: true` 与错误信息，继续落盘，不使用 expect 断言。
- 等待标记后静置 3 秒，再读取 navigation、paint、xs marks / measures、resource 与观察器数据。3d-park 另外采样 5 秒 rAF，计算 fps 中位数与 p95 帧时长。
- 从首页 HTML 的 `app.<hash>.js` 提取 `deployedAssetHash`，不要假设它等于 `GIT_SHA`。

输出为 `perf-results/perf-nightly.json`，schema 是 `xs-perf/1`；每轮原始数据同时写入 `perf-results/raw/<page>-<cache>-<i>.json`。汇总按 cold / warm 分组，为每个数值指标记录 median、min、max。workflow 会生成步骤表格并上传 artifact，保留 90 天。

本地复现可安装既有 e2e 依赖；配置与 spec 通过 createRequire 绑定 `tests/e2e/package.json`，不需要新增依赖或根 package.json：

```powershell
npm ci --prefix tests/e2e
$env:PERF_BASE_URL = 'https://xs06.is-a.dev'
$env:PERF_RUNS = '5'
npm --prefix tests/e2e exec -- playwright test -c "$PWD/playwright.perf.config.js"
node tests/perf/summarize.mjs perf-results
```

已知限制：schedule 只在默认分支触发；仓库连续 60 天无活动时 GitHub 会自动停用定时任务。

## 本机 Lighthouse 移动端基线

代表页为 home、notes、mecha、park 四类，每类 5 次。执行前用浏览器各访问一次预热，这次不记录；接电源、使用高性能电源计划、关闭其他占资源程序并固定网络。3d-park URL 对应仓库根目录的 `games/3d-park/index.html`。

在仓库根目录使用 PowerShell：

```powershell
$d = "perf/baseline/w7/lh"; New-Item -ItemType Directory -Force $d | Out-Null
$pages = [ordered]@{ home='https://xs06.is-a.dev/space/'; notes='https://xs06.is-a.dev/space/notes.html';
  mecha='https://xs06.is-a.dev/space/mecha/viewer.html'; park='https://xs06.is-a.dev/games/3d-park/' }
foreach ($i in 1..5) { foreach ($k in $pages.Keys) {
  npx -y lighthouse@12 $pages[$k] --only-categories=performance `
    --output=json --output=html --output-path="$d/$k-$i" --quiet
} }
node tests/perf/lh-extract.mjs perf/baseline/w7/lh > perf/baseline/w7/lighthouse.md
```

外层是轮次、内层是页面，以交错执行摊平时间漂移。不加 headless 参数，用有界面模式让 3D 页走 GPU；`@12` 只锁大版本，实际版本以 JSON 的 `lighthouseVersion` 为准。默认模拟 Moto G Power、慢速 4G 与 CPU 4 倍降速。

`lh-extract.mjs` 提取 Perf、FCP、LCP、TBT、CLS、Speed Index、Total Byte Weight、`xs:*` user-timings 与 `environment.benchmarkIndex`，按页输出每轮、各指标中位数和极差。PR-2 的 `baseline.md` 还需记录日期、`perf-baseline-w7` tag、deployedAssetHash、LH 与 Chrome 版本、网络环境，并指定 Perf 中位轮的 HTML 为代表报告。

每个指标独立取中位数，不取平均。canvas 页 LCP 只记录不评价。默认模拟节流下，Lighthouse user-timings 是未节流实测值，只作参考；打点指标以 Nightly 的 CPU 4 倍降速数据为准。

## Chrome Coverage 手工口径

1. 用无痕窗口打开首页，在 DevTools 的 Coverage 面板选择 Per block。
2. 开始检测并重新加载；页面加载完成后静置 5 秒，不做任何操作。
3. 过滤 `app.`，记录 Total Bytes、Unused Bytes 与未使用百分比，作为首屏未使用率。
4. 不重新加载，继续典型路径：切换一次主题，打开一个小游戏后返回，再打开留言板与 AI 助手；记录会话未使用率。
5. 分别导出 `app-home-firstscreen.json` 与 `app-home-session.json` 到 `perf/baseline/w7/coverage/`。
6. 完整执行 3 次，各指标取中位数，写入 PR-2 的 `baseline.md`。

主题步骤依赖 theme-init PR1；机制尚未落地时应标注未执行，不在本 PR 增加主题逻辑。自动化 V8 Coverage 只可观察趋势，基线以手工结果为准。

## PR-2 冻结规则

PR-1 部署后，连续取 3 晚 Nightly 中位数，加一次本机 Lighthouse 与 3 次 Coverage，组成 W7 基线。基线 JSON 手工复制为 `perf/baseline/w7/nightly-YYYYMMDD.json` 后提交，不让 bot 自动提交。

有效改进必须同时满足：改动后中位数相对基线变化至少 10%，且新中位数落在基线 min–max 区间之外。否则视为噪声。每个优化 PR 附同口径复测表及改动前后各 3 晚 Nightly 数据。
