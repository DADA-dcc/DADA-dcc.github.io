# perf 三晚判定规则（post-R5 窗口，2026-12-19 冻结）

> 适用：`perf-nightly`（schedule，`30 18 * * *` UTC → 02:30 CST，实际常延迟到 06:00–07:00 出 run）。
> 数据：每次 run 的 artifact `perf-<sha>/perf-nightly.json`（4 页 × 10 run）+ `raw/` 40 个；归档案在运维台账 `patrol/perf-samples/`。
> 计算器：`patrol/perf_verdict.py`（零依赖，读归档 JSON 复算；`--all` 逐夜、默认窗口、`--json`）。

## 1. 主窗口

- **post-R5 三夜：2026-12-19、2026-12-20、2026-12-21**（M3 = 三夜中位数）。
- 12-18 为 pre-R5 对照（R5 于 12-18 17:28 恢复上线），**不进 M3**；12-17 baseline `d77ab55` 只作阈值分母；12-17 R4 手动夜（环境比 1.527）不进。
- 少于 3 个有效夜 → 只能写「过程快照（pending）」，**不得**用双夜均值/单夜替代、不得提前下判定。
- 若 12-21 时仍 <3 个有效夜：窗口**顺延**到「新版本起第 3 个有效夜」（缺夜顺延，不补 manual、不拼样），pending 持续；不另起口径。
- 时间口径（CST）：perf-nightly 计划 02:30（cron `30 18 * * *` UTC），实际出 run 在 06:14–06:20（GitHub schedule 延迟 ~3h45m）；R5 恢复部署于 **12-18 17:28 CST**（晚于 12-18 夜 run，故 12-18 夜=pre-R5、12-19 起=post-R5）。

## 2. 有效夜（全部满足）

1. `main` 上 `schedule` 触发的 perf-nightly run，`success`；
2. 4 页（home/notes/mecha/park）× 10 run；
3. `timeout=0`、无 `error` 字段；
4. `mecha` 6 个 marks 齐全：`xs:mecha:boot` / `probe` / `glb-start` / `glb-done` / `parse-done` / `first-frame`；
5. 该夜 `gitSha` 与前一有效夜**同代码**（见 §5）；`raw` 须 40 个。
- 缺夜顺延（manual `workflow_dispatch` 只留档，不进 M3）。

## 3. 阈值（按夜中位 → 三夜中位 M3）

| 指标 | 字段（锁死） | 阈值 | 12-19 已知（参考） |
|---|---|---|---|
| GLB 传输量 | `res.glb.transferKB` | M3 ≤ 600 KB | 564.8 |
| GLB 解码 | `res.glb.ms` | M3 ≤ 90.8 ms | 55.7 |
| 解码→解析 | `parse-done − glb-done`（逐 run 差再中位） | M3 ≤ 308.1 ms（基线 208.1 + 100） | 146.1 |
| 启动→首帧 | `first-frame − boot`（逐 run 差再中位） | M3 ≤ 2601.9 ms（基线 2168.25 × 1.2 = 2601.9） | 1750.0 |
| 环境校正 LCP | `Q = (mecha ÷ ((home+park)/2)) ÷ 1.003` | M3 ≤ 1.20；**Q < 1 才称「相对改善」** | 0.996 |

**Q 判定文案**：`M3(Q) ≤ 1.20` 为过阈（12-19 精确 Q=0.99633，三位小数为 0.996，此前 0.997 系进位错误，已更正）；若 `M3(Q) ∈ [1, 1.20]` 写「过阈、**不构成相对改善**（仅不劣于环境）」；若 `M3(Q) < 1` 才可写「过阈且相对改善」。

## 4. 中位数与 null 规则

- 口径：**全 10 次 run 中位数**（5 cold + 5 warm 混合；不改冷热口径；cold-only 仅备注）。
- `paint.lcp = null` 的 run 剔除后再取中位（home 在 12-18、12-19 各有 1 个 warm null → 9 个非空值中位；12-18 的数据只作对照，不进 M3；12-19 起的判定夜同样适用该规则）。
- 派生差：任一 mark 缺失或差 < 0 → 该 run 记 `null`，剔除后再中位；偶数取中间两值平均。
- **字段名锁死**：90.8 阈值只对应 `res.glb.ms`，不是 `measures["xs:mecha:glb"]`；`res.glb.transferKB` 是网络传输量，不是文件字节（旧 GLB 667,960 B）。

## 5. 版本窗口规则（长期有效）

- 夜间若 `space/mecha/viewer.html`、`space/shared/viewer-boot.js`、app bundle（`app.<hash>.js`）或 `tests/perf/*` 有改动 → **该夜为新版本首夜，M3 窗口重开**（取新版本起 3 个有效夜）。
- `deployedAssetHash` 只是 `app.<hash>.js` 指纹，**不覆盖 viewer.html / viewer-boot.js**，不能证明同代码。
- 判定前先 `git diff --stat <前一有效夜 sha> <当夜 sha>` 核对是否触及上述路径，并留档。
- 环境字段（`env`：ubuntu-24.04 / chromium 141.0.7390.37 / Pixel 5 / cpuThrottle 4 / network none / webgl swiftshader）须逐夜核对一致。

## 6. 冻结约束（至 12-21 终判）

- 不改 `space/mecha/*`、`space/shared/viewer-boot.js`、`tests/perf/*`、perf-nightly 工作流与采样口径。
- 不改本规则（阈值/公式/字段/null/窗口）；中途改 = 作废重开。
- 不影响 perf 语义的改动（docs、CI 告警、tests/e2e）可正常进行。

## 7. 历史

- 2026-12-19：v1（M3=12-18/19/20，码道 r7）→ v2（post-R5 窗口 12-19/20/21）；触发：`53db3c2→fd379b1` 动了 `viewer.html`(+78)/`viewer-boot.js`(+7)（R5）；复核：赵默 17 轮认可重启。
