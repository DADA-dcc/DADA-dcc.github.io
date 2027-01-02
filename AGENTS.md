# AGENTS.md — XS 空间站

## 上线验收（强制）

本站是 GitHub Pages 静态站，`main` 的 `.github/workflows/deploy-pages.yml` 成功后才更新。任何涉及 `/space/` 或本站其他页面的改动，在对外说“完成 / 已上线 / 已生效”之前，必须同时满足以下三条：

1. 改动已经合并进 `main`；仍在分支、PR 或草稿中都不算上线。
2. 该 `main` 提交对应的 `deploy-pages` workflow run 完整成功（`build`、`e2e-gate`、`deploy`、`post-deploy` 都通过）。若 `e2e-gate` 失败，`deploy` 会被跳过，线上仍停留在旧版本。
3. 核对线上版本：
   ```bash
   curl -fsS "https://xs06.is-a.dev/space/__version.txt?nonce=$(date +%s)"
   ```
   第一行 `sha=` 必须等于当前 `main` 的完整 commit SHA（`git rev-parse main`）。

补充说明：

- 页面响应有约 10 分钟 CDN 缓存（`Cache-Control: max-age=600`），站内还有 Service Worker；验收时请带随机 query 或强制刷新，不能只看浏览器普通刷新后的首页。
- CI 失败时应修复测试或重跑失败任务，不要通过买服务器、手改线上产物或关闭部署开关来绕过。
- 排查部署问题时先看对应 `deploy-pages` run 的失败 job 和 step；`post-deploy` 校验失败也会发 GitHub issue。
