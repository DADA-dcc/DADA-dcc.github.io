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

## 8. 改 required check 前核对清单

required context 是**精确字符串匹配**：workflow `name:`、job id、job `name:`、矩阵后缀任一变动，context 就变 → protection 里的旧名永远等不到 → PR 永久 pending。

改前：
1. `gh api repos/<owner>/<repo>/branches/main/protection/required_status_checks` 回读当前 `contexts` 存档。
2. 在改名 PR 上先跑一遍，从 Checks 页 / `gh pr checks` 抄新 context 全名（矩阵 job 形如 `build (ubuntu-latest, 16)`）。
3. 备好合并后立即执行的 `gh api -X PUT .../required_status_checks -f contexts[]=...`（含全部 required 名，不只新名）。

改后验（顺序坑：enforce_admins=true 下，改名 PR 自己也会被旧 required context 卡死——旧名永远等不到）：
1. **改名前先 break-glass**：合并前用第 6 节 API 临时调整 contexts（旧名+新名都认，或临时移除旧 context）→ 让改名 PR 能合并。不能「先合并再 PUT」。
2. 合并后立即 PUT 最终 contexts = 新 context 全名；窗口期内冻结合并其它 PR（它们的 CI 只产出新 context，同样卡旧名），并知会协作方。
3. 再开测试 PR：3 个 required check 都出现且绿、`mergeStateStatus` 非 BLOCKED 才算完成。
4. 禁止只改 workflow 不同步 protection；带 paths 过滤 / 仅 schedule 触发的 check 不得入 contexts（见第 4 节）——要常驻 context 应改 job 级 if 条件，不要用 workflow 级 paths 过滤。

## 9. 回滚 SOP 补盲区（SW / CF / 旧标签页）

- **SW**：页面导航 network-first，成功即写 `PAGES_CACHE`，失败才回缓存；`viewer.html` 不在 `PRECACHE` → 回滚只涉及非 PRECACHE 文件时**不需要** bump `CACHE_VERSION`。**边界**：若回滚涉及任何 `PRECACHE` 内文件（index.html / app 三件套 / sw.js 等）仍需 bump。回滚前已访问新版的客户端，离线时可能仍见缓存新版，属预期；在线刷新即被旧版覆盖。
- **若回滚涉及 sw.js 本身**：已打开标签页仍被旧 SW 控制，直到 `skipWaiting` 生效并导航、或全部关闭 → SOP 加一步「确认 SW 更新策略，必要时请用户关旧标签页」。
- **CF 缓存**：响应头 `CF-Cache-Status: DYNAMIC`（HTML 未走 CF 边缘缓存）→ 部署后即时生效，无需 purge；`Cache-Control: max-age=600` 是浏览器本地缓存 → 回滚后最长 ~10 分钟内普通刷新可能仍用本地副本，验证带 `?nonce` 或 Ctrl+F5。
- **旧标签页不可控**：回滚前已打开的页面继续跑旧 JS 直到刷新/重开；对外公告 + 等自然收敛，不追求即时一致。

## 10. 取舍记录（2026-12-18）

- **strict=false 暂不开**（赵默 18:53 建议）：不要求 PR 分支与 main 同步最新，省排队；代价是合并前未对最新 main 重跑三检，语义冲突靠合并后 main 上的 build / check-meta 兜底。多人协作或冲突增多时再评估。
- **approvals=0 + enforce_admins=true**：单人维护仓库，不强制他人批准，但管理员同样必须走 PR + 三检；以 CI 覆盖替代人工复核，break-glass 仅限第 6 节 API 临时调整并留痕。
- **workflow_dispatch 仍可部署**：`deploy needs [build, e2e-gate]`，build 内含 SEO/sitemap/budget gate → 手动触发不绕内容门禁，可用于线上异常时对 main HEAD 重部署。
