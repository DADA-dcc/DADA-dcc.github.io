# main 分支保护与 required checks（2026-12-18 生效）

> 目的：把部署前门禁前移到合并前；今天 12-18 之前 12 次提交全部直推 main，无强制 CI 门禁。
> 变更来源：PR #1（workflow 适配，commit `ebb01ba`）+ 2026-12-18 16:49 的 branch protection 设置。

## 1. 现状（已生效，回读自 GitHub API）

| 项 | 值 |
| --- | --- |
| Require a pull request before merging | 开（required_approving_review_count = 0，不强制他人批准） |
| Require status checks to pass | `build`、`e2e-gate`、`check-meta`（strict = false，不要求分支最新） |
| Include administrators（enforce_admins） | true（管理员也不能绕过） |
| Allow force pushes / deletions | false / false |

## 2. workflow 适配（PR #1）

- `.github/workflows/deploy-pages.yml`
  - `on:` 加 `pull_request: { branches: [main] }`（不设 paths → `build` / `e2e-gate` 常跑）
  - `deploy` / `post-deploy` 的 `if:` 加 `github.event_name != 'pull_request' && github.ref == 'refs/heads/main'` → **PR 绝不部署**
  - `concurrency.group`：`pages` → `pages-${{ github.ref }}`（PR 预检不占 main 部署的队列）
- `.github/workflows/ci-alert.yml`
  - `alert` job 的 `if:` 加 `github.event.workflow_run.head_branch == 'main'` → PR 失败不建 issue

## 3. required check 的准确 context 名

| context | 来自 | 覆盖内容 |
| --- | --- | --- |
| `build` | `deploy-pages.yml` job `build` | assemble + forbidden + manifest-drift + check-refs + three-lock + mecha-gate + SEO/sitemap/budget gate |
| `e2e-gate` | `deploy-pages.yml` job `e2e-gate` | 全量 artifact e2e + Service Worker e2e + CSP report-only sweep |
| `check-meta` | workflow「静态页 SEO 闸门」job `check-meta` | check-meta.cjs + check-sitemap.cjs + `build-sitemap.mjs --check` + check-budget.cjs |

## 4. 不能设成 required 的 check

- `sw-e2e` / `e2e-pr`（`sw-e2e.yml`，有 paths 过滤：只有 `space/**`、`tests/e2e/**`、该 workflow 变更才出现 → 不出现时会永久等待）
- `deploy` / `post-deploy`（PR 上 skipped）
- `e2e-nightly` / `perf-nightly` / `csp-observe` 等（schedule / workflow_run 触发，PR 上不出现）

## 5. 日常流程

1. 从 main 建分支 → commit → push → `gh pr create`
2. 等 3 个 required check 绿 → `gh pr merge <n> --merge --delete-branch`
3. merge 后 main push 触发 deploy-pages：`build` → `e2e-gate` → `deploy` → `post-deploy`（线上 `__version.txt` 的 sha 必须等于 merge 的 `github.sha`）
4. 紧急回滚同样走 PR（`git revert` 分支），3 个 check 绿后合并；禁止 `git reset`/强推

## 6. 例外 / 管理员 / 故障恢复

- `enforce_admins=true`：管理员也不能直推 main。
- break-glass：必须用 API 临时调整 protection（`gh api -X PUT repos/.../branches/main/protection`），记录原因与时间，事后恢复。
- `workflow_dispatch` 在 main 上手动触发仍会部署（event_name=workflow_dispatch，ref=refs/heads/main）。
- 若 required check 名写错（永远 pending）：用同一 PUT 接口修正 `contexts`，或 `DELETE .../protection` 后按本文重建。
- 若 PR 触发误部署（不应发生）：检查 deploy-pages 的 `if` 条件是否被改坏，立即 revert 该 PR。

## 7. 验证记录（2026-12-18）

- 直推 main：被拒（`Changes must be made through a pull request` + `3 of 3 required status checks are expected`）✓
- 红 PR（#2，改坏 sitemap hash）：`check-meta` FAILURE → `mergeStateStatus=BLOCKED` ✓（已关闭）
- 绿 PR（#1）：build ✓ check-meta ✓ e2e-gate ✓，deploy/post-deploy=skipping → merge ✓
- 上线回滚演练（授权后）：PR #3 回退 `6c83c9d`+`c877cf7` → 17:28 部署 → 线上 `forceFallback=0` → PR #4 恢复 → 17:47 部署 → 线上 `forceFallback=9` ✓（演练记录：`patrol/rollback_drill_20261218.md`）
