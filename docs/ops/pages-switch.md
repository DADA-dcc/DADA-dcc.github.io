# GitHub Pages Source 切换记录

> 本文件是 D4 低峰切换的填写模板。D2–D3 空跑期只保留模板，不代表已经修改 GitHub 或 Cloudflare 设置。

## 1. 本次变更

| 项目 | 记录 |
| --- | --- |
| 变更编号 | 待填写 |
| 计划时间（含时区） | 待填写 |
| 实际开始、结束时间 | 待填写 |
| 执行人、复核人 | 待填写 |
| 切换前 commit SHA | 待填写 |
| 目标 commit SHA | 待填写 |
| deploy-pages 运行链接 | 待填写 |
| 低峰选择依据 | 待填写 |

## 2. 切换前设置与证据

- [ ] main 的 HEAD 与目标 SHA 一致，切换期间冻结内容推送。
- [ ] 现有 SEO、SW E2E、Pages 检查，以及 deploy-pages 的 build、e2e-gate 全绿。
- [ ] main 空跑连续绿 2 次的运行链接已记录。
- [ ] will-disappear.txt 已复核：没有 space/ 文件，也没有任何根目录页面。
- [ ] sitemap 的全部 URL 均能在 _site 找到对应文件；当前基线为 56 条，后续以实际 sitemap 为准。
- [ ] WAF 止血规则仍然有效，暴露路径探测结果符合预期。
- [ ] before.txt、t0.txt、probes.txt 已保存。
- [ ] Cloudflare 缓存刷新方式及所需 Secrets 已准备，但未在本模板记录任何密钥值。

| 设置截图或核对项 | 切换前状态 | 证据位置 |
| --- | --- | --- |
| Pages Source | Deploy from a branch：main / (root) | 待填写 |
| Custom domain | xs06.is-a.dev | 待填写 |
| Enforce HTTPS | 待填写 | 待填写 |
| github-pages 环境保护分支 | main | 待填写 |
| PAGES_DEPLOY_ENABLED | 未设置或 false | 待填写 |

## 3. 空跑审查摘要

| 项目 | 结果或链接 |
| --- | --- |
| 第一次 main 空跑 | 待填写 |
| 第二次 main 空跑 | 待填写 |
| _site 文件数与总大小 | 待填写 |
| site-files artifact | 待填写 |
| forbidden 的 FAIL、WARN | 待填写 |
| check-refs 结果 | 待填写 |
| will-disappear 分类摘要 | 待填写 |
| WARN 项人工结论 | 待填写 |

## 4. 切换执行日志

| 相对时间 | 操作 | 实际结果 | 证据 |
| --- | --- | --- | --- |
| T+0 | 冻结推送，保存 t0.txt | 待填写 | 待填写 |
| T+2 | 将 PAGES_DEPLOY_ENABLED 设为 true | 待填写 | 待填写 |
| T+3 | Source 改为 GitHub Actions，不改 Custom domain | 待填写 | 待填写 |
| T+4 | 在 main 手动运行 deploy-pages | 待填写 | 待填写 |
| T+10 | 核对域名、HTTPS 与站点状态 | 待填写 | 待填写 |
| T+11 | 核对 __version.txt 的 SHA，暴露路径在源站为 404 | 待填写 | 待填写 |
| T+13 | 源站确认后刷新 Cloudflare 缓存 | 待填写 | 待填写 |
| T+15 | 执行状态码、引用、响应头和线上用例检查 | 待填写 | 待填写 |
| T+20 | 无痕检查首页、notes、mecha、3d-park、404 与 SW | 待填写 | 待填写 |
| T+25 | 保存 after.txt，解除冻结 | 待填写 | 待填写 |

## 5. 切换后结果

- 源站版本 SHA：待填写。
- sitemap URL 非 200 数量：待填写，目标为 0。
- 应公开文件检查结果：待填写。
- 暴露路径结果：待填写。
- before、after 差异说明：待填写。
- 控制台、SW、人工页面检查：待填写。
- 遗留问题与负责人：待填写。
- D5–D7 每日观察记录：待填写。

## 6. 回退记录（未发生则填写未触发）

- 是否触发 P0：待填写。
- 触发时间与现象：待填写。
- 回退开始、恢复时间：待填写。
- Source 已恢复为 main / (root)：待填写。
- Custom domain 与 Enforce HTTPS 复核：待填写。
- PAGES_DEPLOY_ENABLED 已设为 false：待填写。
- 分支模式部署运行链接：待填写。
- 回退后的源站、WAF 与缓存验证：待填写。
- 原因与后续修复：待填写。

> 回退顺序：先把 Source 改回分支模式并验证恢复，再处理白名单工作流相关提交。不得用 reset 或强推代替内容 revert；已暴露密钥只能轮换，不能靠回滚补救。

---

## 7. 实际执行记录（2026-12-17 21:34–22:10 CST，用户 21:33 拍板 G9-02=A）

| 项 | 值 |
| --- | --- |
| 执行人 | Lead（用户 ask_user_question 拍板后执行） |
| 切换前 HEAD | 14b2964 |
| PAGES_DEPLOY_ENABLED | true（21:34 设） |
| Pages build_type | legacy → **workflow**（21:35） |
| Custom domain | xs06.is-a.dev（未动） |
| https_enforced | false（切换前后一致） |
| github-pages 环境保护分支 | main |
| 触发 | `gh workflow run deploy-pages.yml --ref main` → run **50065345851** |

**run 50065345851（main=14b2964）结果**：build ✓ → e2e-gate ✓ → deploy ✓ → **post-deploy ✗**
- 失败原因：`curl: (60) SSL: no alternative certificate subject name matches target host name 'xs06.is-a.dev'`
- 根因：GitHub Pages 源站 IP（185.199.108.153）的 TLS 证书不含 xs06.is-a.dev（DNS 经 CF 代理，GitHub 未签该自定义域证书；https_enforced=false）。`--resolve ... https://` 的检查假设从未真跑过（deploy job 此前一直 skipped）。
- 21:58 `gh run rerun --failed` 重跑 post-deploy → 同样 SSL 失败（14:08Z 结束）。
- 修复：`deploy-pages.yml` post-deploy curl 加 **http:80 回落**（`--resolve xs06.is-a.dev:80:185.199.108.153 http://…`）→ 下个 push 的 workflow 验证。

**切换后实测（via CF，22:10）**：`/` 200、`/space/` 200、`/space/mecha/viewer.html` 200、`/space/__version.txt` 200 且 `sha=14b296402fb91ddda433d59686d5dbeb8f2d8aa1`、`/tests/e2e/mecha-p02.spec.mjs` **404**（白名单生效）。
- 直连源站 http:80（Host xs06.is-a.dev）→ 200，可读版本标记；https 直连 → 证书名不匹配。
- `https://dada-dcc.github.io/...` → 301。

---

## 8. §3.4 核验结果（23:47–23:52，部署 1310905 成功之后）

- 部署 run **50088540529**（main=1310905）：build ✓ → e2e-gate ✓ → deploy ✓ → **post-deploy ✓**（http:80 回落生效）
- ① 源站版本（http:80 --resolve 185.199.108.153）：`sha=13109052f12e861173b8fdb05639d0e791432248` ✓ 与 HEAD 一致
- ② 暴露路径 12 条（.github/workflows/deploy-pages.yml、package.json、tests/…、scripts/…、README.md、deploy/manifest.txt、ops/three-lock.json、.git/config 等）：源站 **全 404**；via CF 404/403（无 200）✓
- ③ via CF 版本：`__version.txt?_deploy=1310905…` → 200 `sha=1310905…` ✓
- ④ sitemap 56/56 → 200 ✓（1 条偶发 000 重试 3 次均 200）
- ⑤ 应公开：/robots.txt 200、/sitemap.xml 200、/favicon.ico|svg 200、/CNAME 200、/space/sw.js 200、新 GLB 200、viewer 200、/、/space/ 200 ✓
- ⑥ http://xs06.is-a.dev/space/ → 301；不存在路径 → 404；sw.js `CF-Cache-Status: HIT`（改前已有缓存的头）；space/ 有 Strict-Transport-Security ✓（无 CSP — 已知，Report-Only 体系）
- ⑦ 白名单 diff：git ls-files 2209 vs _site 2142 → 未进 _site 68 条 = tests 37 + .github 11 + ops 7 + scripts 5 + deploy 4 + root 2(.gitignore/playwright.perf.config.js) + docs 1 + perf 1；**space/ 0 条被丢** ✓
- 回读 `gh api pages`：build_type=workflow, cname=xs06.is-a.dev, https_enforced=false, status=built ✓

**回滚预案（未触发）**：`gh api -X PUT repos/DADA-dcc/DADA-dcc.github.io/pages -f build_type=legacy -f "source[branch]=main" -f "source[path]=/"`，再 `gh api -X PATCH …/actions/variables/PAGES_DEPLOY_ENABLED -f value=false`（或 DELETE）；验证 `gh api pages` 回 legacy；分支模式重新上线后看源站/CF。
结论：D4 完成（无 P0）。遗留：CF 缓存部分旧 200 需 purge（无 CF token 时靠 TTL 600s 自然过期）；D5–D7 事项照 T202 清单。

---

## 9. 复盘注意（双 Quick 复命后补，23:55）

- **⚠️ P1：源站没有 xs06.is-a.dev 的 TLS 证书，https_enforced=false。** 若把 Cloudflare SSL 模式切成 Full / Full(strict)，CF→源站会走 https，源站证书名不匹配 → 全站 525。**切 SSL 模式前必须先让 GitHub 签出证书**（或保持当前模式）。这是旧状态，D4 只是把它暴露出来。
- **⚠️ 回滚副作用：** 回滚到 legacy（main /）会把 tests、.github、ops、scripts、docs 等全部重新公开（本轮已验 12 条暴露路径 404 → 会变回 200）。**回滚后必须立即重跑暴露路径检查**；回滚预案尚未演练（低峰可演练）。
- ⑦ 数字对账：git ls-files 2209 − _site 2142 = 67；但 _site 有 1 个生成文件 `space/__version.txt`（74 B，git 不追踪）→ 2142 = 2141 + 1 → 未进 _site = 2209 − 2141 = **68** = 分类合计 68 ✓。
- post-deploy 的判定是对 `sha=$DEPLOY_SHA` 的**整行严格比对**（`sed -n '1p'`），不是"读到就算"；空结果走 exit 1。
- sw.js 线上 sha 与 _site 一致（520642fc…，VERSION=v1-20261217b），CF-Cache-Status HIT（Age 184s）但内容已对。
- 域名注：本页 cname=xs06.is-a.dev（XS 空间站）；xs06.de5.net 是另一个项目（法考 PWA），勿混。
