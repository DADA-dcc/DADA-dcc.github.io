# T203 D1：CSP 盘点

- 盘点日期：2026-12-16。
- 基线：ae13d06；工作区业务文件与 HEAD 一致。
- 分支：A。本机无 Cloudflare 凭据，不改 Transform Rules、Worker 或任何线上设置。
- 统计口径：Git 跟踪的 60 个 HTML 包含 tests/e2e/fixtures 下 2 个测试夹具；发布面实际为 58 页。外链与内联代码统计覆盖 space/、games/ 的 HTML、JS、CSS，并修正递归 pathspec 漏掉 space 根目录 HTML 的问题。

## ① meta CSP 写法与分组

共 14 页有强制 meta CSP，4 种写法；其余 46 个 Git HTML 无 meta，其中发布面 44 页、测试夹具 2 页。

| 写法 | 候选策略组 | 页数 | 页面 |
|---|---|---:|---|
| notes 通用写法：script-src 含 unsafe-inline 与 static.cloudflareinsights.com，connect-src 含 cloudflareinsights.com；引号以 &#39; 编码 | notes | 11 | space/notes.html 及 space/notes/ 下 10 页 |
| default-src none、script-src none，仅放行内联样式与 data 图片 | 通用 | 1 | space/offline.html |
| script-src 含 unsafe-inline 与 static.cloudflareinsights.com，script-src-attr none，connect-src 另放行 ai、sync | 通用 | 1 | space/index.html |
| script-src 含 unsafe-inline 与 static.cloudflareinsights.com，connect-src https:，font-src 另含 data: | 通用 | 1 | space/law/index.html |

WebGL 页面 space/mecha/index.html、space/mecha/viewer.html、games/3d-park/index.html 当前都没有 meta CSP。

## ② script-src 对 unsafe-inline 的依赖

按 HTML 实体解码后再解析指令，结果如下：

| 分类 | 页数 | 文件 |
|---|---:|---|
| meta-inline：script-src 含 unsafe-inline | 13 | space/index.html、space/law/index.html、space/notes.html、space/notes/ 下 10 页 |
| meta-strict：有 meta 且 script-src 不含 unsafe-inline | 1 | space/offline.html，其 script-src 为 none |
| 无 meta | 46 | 发布面 44 页，另含 2 个 SW 测试夹具；未来 theme-init 按无强制约束处理 |

Lead 的字面初测为 2 页，对应 space/index.html 与 space/law/index.html。另外 11 个 notes 页面使用 &#39;，粗筛不会命中字面 unsafe-inline；本盘点以解码后的 13 页作为后续哈希检查依据。现有 meta 一律未改。

## ③ 外部域名与 allowlist 归组

原始扫描共识别 79 个主机名字符串。下表只把确认会参与页面运行或现有强制策略声明的域名纳入候选策略；canonical、普通链接、JSON-LD、SVG 命名空间、源码注释、文档和示例 URL 不等于资源加载。

| 域名 | 原始命中 | 实际用途与范围 | 策略处理 |
|---|---:|---|---|
| static.cloudflareinsights.com | 13 | notes 11 页仅 meta 声明，仓库/静态抓取无实际 beacon 脚本；space/index.html 与 space/law/index.html 同样仅在 meta 中声明 | 仅 policy-notes.txt 的 script-src 放行 |
| cloudflareinsights.com | 12 | notes 11 页仅 meta 声明，仓库/静态抓取无实际 RUM 连接；space/index.html 仅在 meta 中声明 | 仅 policy-notes.txt 的 connect-src 放行 |
| fonts.googleapis.com | 12 | 2048、gomoku、memory、snake、starfighter、xiangqi 共 6 页的样式表与 preconnect | 三组策略继承 base 的 style-src 放行 |
| fonts.gstatic.com | 6 | 上述 6 页的字体文件与 preconnect | 三组策略继承 base 的 font-src 放行 |
| g.cdn.meoo.host | 78 | breakout、fruit、match3、puzzle、shooter、tetris、whack、xiangqi 的构建资源中的图片或 CSS 背景 | 三组策略继承 base 的 img-src 放行 |
| ai.xs06.de5.net | 4 | 首页 AI token 与 chat completions 请求，另有普通链接 | base 的 connect-src 放行 |
| sync.xs06.de5.net | 2 | 首页同步服务连接 | base 的 connect-src 放行 |
| cdn.jsdelivr.net | 1 | 本地 model-viewer.min.js 内嵌的解码器路径字符串；当前页面未配置从该 CDN 加载 | 暂不放行，等真实违规或加载配置证据 |
| www.gstatic.com | 2 | 本地 model-viewer.min.js 内嵌的 Draco 路径字符串；当前页面未配置从该 CDN 加载 | 暂不放行，等真实违规或加载配置证据 |

csp-observe 首跑（run 49733186966）发现 46 页由 Cloudflare 运行时边缘注入的 cloudflareinsights beacon 被拦，合计 94 hits。

three.js、GLTFLoader 与 3d-park 的模块均在仓库本地，没有 unpkg、jsdelivr 或 gstatic 的页面级脚本依赖。没有 iframe；表单均为同源页面内交互，没有跨域 action，因此 frame-src 取 none、form-action 取 self。

其余主机名归类如下，不进入 allowlist：

- 站点自身、文档标识与命名空间：xs06.is-a.dev、schema.org、www.w3.org。
- 普通导航或文章内容：github.com、raw.githubusercontent.com、ai.xs06.de5.net 的链接部分，以及 gh 文章中的示例、安装和项目地址。
- 第三方源码中的注释、许可证、论文与文档：apache.org、react.dev、wikipedia.org、khronos.org、threejs.org、mozilla.org、ietf.org、euclideanspace.com 等。
- 示例或占位：example.com、api.example.com、docs.example.com、localhost、127.0.0.1、site.com。
- 本地 bundle 中未由当前页面加载配置启用的 CDN 字符串，不靠静态出现次数放宽策略。

## ④ 内联脚本与内联事件处理器

按 T203 给定正则统计，16 个 HTML 命中内联脚本，共 21 处；2 个 HTML 命中内联事件处理器，共 15 处。这些只进入 Report-Only 观察，本轮不外移、不改 meta。

| 文件 | 内联脚本 | 内联事件处理器 |
|---|---:|---:|
| games/3d-park/index.html | 3 | 1 |
| space/index.html | 3 | 0 |
| space/notes.html | 2 | 0 |
| games/arena-zero/index.html | 1 | 0 |
| space/mecha/index.html | 1 | 14 |
| space/mecha/viewer.html | 1 | 0 |
| space/notes/ 下 10 页 | 各 1，共 10 | 0 |
| 合计 | 21 | 15 |

3d-park 的 importmap 与 module 内联脚本、notes 的 JSON-LD、mecha 的 onclick 都属于后续报告分类对象；本轮不推进强制。

## ⑤ 没有 meta CSP 的页面

发布面 44 页：

- 根目录：404.html、index.html。
- games：2048、3d-park、arena-zero、breakout、fruit、gomoku、match3、memory、puzzle、shooter、snake、starfighter、tetris、whack、xiangqi，共 15 个 index.html。
- space/gh：index.html、周合辑_2026-W46.html、周合辑_2026-W47.html、周合辑_2026-W48.html，以及 2026-11-15 至 2026-12-12 间现有 21 篇文章页，共 25 页。
- space/mecha：index.html、viewer.html，共 2 页。

测试夹具 2 页：tests/e2e/fixtures/sw-contract/games/3d-park/index.html、tests/e2e/fixtures/sw-contract/space/index.html。它们不是发布面，不进入站点策略计数。

## 策略映射结论

- 通用：policy-base.txt；按实际运行补充 Google Fonts、g.cdn.meoo.host、ai 与 sync。
- notes：policy-notes.txt；除 /space/notes/ 外，也把具有相同 meta 声明的 /space/notes.html 归入该组。
- WebGL：policy-webgl.txt；/space/mecha/ 与 /games/3d-park/ 使用 wasm-unsafe-eval、blob 图片与连接、blob worker 例外。
- theme-init 尚未上线，不创建或填充哈希，不改任何页面；哈希一致性检查在本轮应明确跳过。
- ops/ 未加入 deploy/manifest.txt，不发布到站点。
- space/index.html:36 的 meta CSP 已与 policy-base 同步加 'wasm-unsafe-eval'（第十一轮）。
- csp-observe 复跑 49747871823 的 newViolations 为 27（chromium）+ 24（webkit），全为 Cloudflare challenge 行号漂移；已为 107 条 challenge 条目加 lineMatch: any（第十二轮）。
- 第十三轮收紧 lineMatch: any：跳过行号比较时仍要求 signature.samples 至少一项以台账 sample 为前缀；无 sample 不放行，不同前缀仍计 newViolation。脚本确认 107 条均带同一个 40 字 Cloudflare challenge 前缀，台账未改。
