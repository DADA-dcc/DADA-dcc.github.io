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
