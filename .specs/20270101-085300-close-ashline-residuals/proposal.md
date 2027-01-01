# 20270101-085300-close-ashline-residuals：闭环灰线部署遗留项

## 问题

上一次灰线发布已上线，但交付中还记录了三类遗留项。自定义域的浏览器响应出现 Cloudflare Insights 运行时脚本。路径审查对 ASHLINE 08.8 的大脚本和离线包给出预期的大文件 WARN。Windows 工作树在启用全局 CRLF 转换时，哈希命名的静态 CSS/JS 被转换后出现本地 hash 漂移，干净 Linux checkout 与 CI 没有该问题。

## 目标

- ASHLINE 页面在浏览器中阻止未列入页面策略的第三方脚本执行，同时保留线上和离线游戏功能。
- 只对白名单中明确声明的 ASHLINE 08.8 大制品关闭体积 WARN，继续报告其他未声明的大文件。
- 让哈希命名的静态 CSS/JS、T207 Three.js 依赖和预算敏感首页在 Windows checkout 中保持 LF，避免本地内容 hash、锁文件和字节预算漂移。
- 用干净 checkout、三图浏览器、Pages CI 和线上响应证据完成闭环。

## 范围（做什么）

- `resources/ashline/ASHLINE.html` 和离线 ZIP 内嵌 HTML 的页面策略。
- `scripts/deploy/check_forbidden.py` 与 `deploy/forbidden.txt` 的显式大制品例外。
- 新增 `.gitattributes`，固定 Web 静态资产的换行策略。
- 相关 spec、门禁和线上回归证据。

## 不做什么（排除项）

- 不修改 Cloudflare 账号、DNS、GitHub Pages 平台设置或域名所有权配置。
- 不把所有大文件静默加入例外，只允许明确列出的 ASHLINE 08.8 制品。
- 不改变 harbor、urban、triad 地图、70v70 玩法、双浏览器同步或离线包结构。
- 不记录评分、不发送 PUA 遥测。

## 成功判据（宏观，一句话）

线上与离线 ASHLINE 继续可玩，第三方注入脚本被页面策略阻止，ASHLINE 08.8 大文件不再产生未说明的 WARN，Windows CRLF checkout 不再造成哈希资产漂移，所有证据可复核。
