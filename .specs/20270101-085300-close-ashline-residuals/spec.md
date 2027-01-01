# 20270101-085300-close-ashline-residuals：闭环灰线部署遗留项

## 需求

### REQ1: ASHLINE 页面必须执行受限的脚本加载策略

Delta: added

线上入口和离线包中的 ASHLINE 页面必须只允许当前页面自身脚本、游戏所需的已知资源和既有 WebSocket/API 端点。未列入策略的第三方脚本不得执行。页面仍需支持现有 inline 离线包和外置线上脚本。

Verified by: [AC1](#ac1-页面策略与游戏功能)

#### AC1: 页面策略阻止第三方注入且三图仍可玩

- GIVEN 线上 HTML、离线 ZIP 内嵌 HTML 和系统 Chrome
- WHEN 访问线上入口或解压离线包，分别启动 harbor、urban、triad 的 70v70 QA 场景
- THEN 页面无第三方脚本执行，三图均进入 `mode=play`、单位数为 140，且 `pageErrors=0`、`requestFailures=0`

| 具体前置条件 | 具体输入/动作 | 确切预期结果 |
| --- | --- | --- |
| 线上入口 | Chrome 访问 `https://xs06.is-a.dev/resources/ashline/ASHLINE.html?map=harbor#qa` 并点击 `#go` | `mode=play`、`units=140`，Cloudflare Insights 不在成功脚本列表中 |
| 离线包 | 解压 `resources/ashline/ASHLINE-088.zip`，Chrome 访问内嵌 `ASHLINE.html?map=triad#qa` 并点击 `#go` | `mode=play`、`units=140`，无页面错误和请求失败 |

### REQ2: 部署扫描必须区分已批准的大制品和未批准的大文件

Delta: added

路径审查必须支持显式的体积例外。只有 `resources/ashline/rift-088.js` 和 `resources/ashline/ASHLINE-088.zip` 可以免除 10MB WARN，其他超过 10MB 的文件仍必须报告 WARN。

Verified by: [AC2](#ac2-体积扫描例外边界)

#### AC2: 体积扫描例外边界正确

- GIVEN 干净发布树和 `deploy/forbidden.txt`
- WHEN 运行 `python scripts/deploy/check_forbidden.py _site deploy/forbidden.txt`
- THEN 088 两个明确例外不出现在 WARN，新增一个未列入例外的 >10MB 文件时仍出现在 WARN，且脚本退出码保持为 0

| 具体前置条件 | 具体输入/动作 | 确切预期结果 |
| --- | --- | --- |
| 正常发布树 | 运行部署扫描 | `resources/ashline/rift-088.js` 与 `resources/ashline/ASHLINE-088.zip` 不在体积 WARN 中 |
| 临时大文件 | 在临时扫描树创建 `unapproved.bin`，大小大于 10MB | 输出 `超过 10MB：unapproved.bin`，无 FAIL |

### REQ3: Windows checkout 必须保持发布静态资产的 LF 内容

Delta: added

Git 属性必须固定哈希命名的 CSS/JS、T207 Three.js addon 和预算敏感首页为 LF。启用 `core.autocrlf=true` 的 Windows 模拟 checkout 后，内容 MD5、Three.js 锁定聚合字节和首页预算必须继续匹配。

Verified by: [AC3](#ac3-windows-发布资产稳定性)

#### AC3: Windows 发布资产稳定性

- GIVEN 仓库包含哈希命名的 `space/assets/*.css` 与 `space/assets/*.js`、T207 Three.js 文件和 `space/index.html`
- WHEN 使用 `core.autocrlf=true` 的干净 Git checkout 运行 meta、budget 和 three-lock gate
- THEN 哈希 drift 为 0、T207 addon 聚合字节为 40,817、首页预算不因换行膨胀，相关 checkout 文件使用 LF

| 具体前置条件 | 具体输入/动作 | 确切预期结果 |
| --- | --- | --- |
| Windows 模拟 checkout | 新建临时 worktree，设置 `core.autocrlf=true`，重新 checkout 后运行 meta、budget、three-lock gate | `hash drift=0`、`T207 addonsBytes=40817`、预算通过，相关文件 `CRLF=0` |

### REQ4: 发布回归必须保留现有游戏验收

Delta: unchanged

修复遗留项不得改变现有发布行为，必须重新通过干净发布门禁、三图满员回归、离线 ZIP 完整性和线上资源 HTTP 验收。

Verified by: [AC4](#ac4-发布闭环)

#### AC4: 发布闭环

- GIVEN 修复后的分支和生成的 `_site`
- WHEN 运行 Pages 等价门禁并访问线上资源
- THEN `build`、SEO、sitemap、budget、refs、manifest、forbidden 和 E2E 通过，HTML/JS/ZIP 返回 HTTP 200，ZIP 可解压且内嵌 HTML 自包含

| 具体前置条件 | 具体输入/动作 | 确切预期结果 |
| --- | --- | --- |
| 干净 Git checkout | 运行 assemble、meta、sitemap、budget、forbidden、manifest drift、refs | 全部退出 0 |
| 线上发布 | 读取 HTML、JS、ZIP 并用 Chrome 启动三图 | 三资源 HTTP 200，三图可玩，无页面/请求错误 |

## 假设

- Cloudflare 账号控制面不可用，因此通过页面 CSP 阻止未授权的边缘脚本执行，并用浏览器证据核对实际脚本行为。
- GitHub Pages 继续使用仓库已配置的 `main` 分支和 `xs06.is-a.dev` 自定义域。
