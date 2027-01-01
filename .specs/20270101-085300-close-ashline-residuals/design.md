# 20270101-085300-close-ashline-residuals：技术决策

## 决策 1：CSP 只允许当前游戏依赖

在 ASHLINE 入口和离线单文件 HTML 的 head 中加入 enforced CSP meta。`script-src` 只保留 `'self'`、`wasm-unsafe-eval` 和页面实际内联脚本的精确 SHA-256 hash，不加入 `static.cloudflareinsights.com`、`unsafe-inline` 或无效的 `frame-ancestors`。线上页面的外置 `./rift-088.js` 属于 self。页面内联样式、WebGL 纹理、既有 API/WebSocket 端点沿用 `policy-webgl.txt` 的允许范围。线上 wrapper 和离线单文件的内联脚本集合不同，因此各自携带匹配的 hash。

验收重点是第三方脚本没有成功执行，且游戏三图仍进入交互态。CSP 不声称删除 Cloudflare 控制面注入本身，控制面不在仓库权限范围内。

## 决策 2：体积例外是显式规则

扩展 `check_forbidden.py` 读取 `[size:ALLOW]` section。只有规则文件列出的路径跳过 10MB WARN。现有 FAIL、path WARN、content FAIL 和内容例外行为保持不变。仅加入 ASHLINE 08.8 的脚本和 ZIP 两条规则。

## 决策 3：固定受门禁影响的 Web 静态资产换行

新增 `.gitattributes`，将哈希命名的 `space/assets/*.css`、`space/assets/*.js`、`games/3d-park/vendor/three/**/*.js` 和预算敏感的 `space/index.html` 固定为 `text eol=lf`。不批量重写整个仓库，也不改变资源文件名 hash。用临时 `core.autocrlf=true` checkout 复现并验证。
