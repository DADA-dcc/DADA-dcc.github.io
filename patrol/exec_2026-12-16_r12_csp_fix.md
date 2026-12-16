# 第十二轮：CSP 第三刀执行记录

- 日期：2026-12-16。
- 基线 HEAD：458a534。
- 范围：仅修改 csp-aggregate 台账匹配、known-violations 台账、对应单元测试、stocktake，以及本执行记录。
- 外部边界：未修改 Cloudflare、GitHub 或 Pages 设置，未复跑线上 csp-observe，未 push。

## 背景

依据 Lead 对 csp-observe run 49747871823 的复扫结果：ledger.known 为 128，但 newViolations 出现 27 条 chromium 与 24 条 webkit 记录，同时出现相应 missingViolations。复核确认这些差异均为同一 Cloudflare challenge 注入脚本在两次扫描间发生行号 ±1 漂移，样本同为 `(function(){function c(){var b=a.content`，并非页面新增违规。

## 改动

1. `tests/e2e/tools/csp-aggregate.mjs` 的 `ledgerMatches` 支持可选字段 `lineMatch === 'any'`：命中时只比较 pageType、directive、blocked、source，跳过 line；其他条目仍按原逻辑精确比较 line，path 与 browser 收窄规则不变。
2. `ops/csp/known-violations.json`：
   - 107 条 blocked 为 inline 的 cloudflare-injected challenge 条目新增 `lineMatch: any`。
   - 3 条 Cloudflare beacon 与其余 18 条非目标条目未改。
   - fields 与 matching 补充行号漂移匹配说明。
   - updatedAt 刷新为 `2026-12-16T08:05:00Z`。
3. `tests/e2e/tools/csp-aggregate.test.mjs` 新增一个聚合回归测试：同一 challenge 签名的实际行号为台账行号 +1 时，未设置 lineMatch 的 strict 台账仍进入 newViolations；设置 `lineMatch: any` 后不进入 newViolations，也不进入 missingViolations。
4. `ops/csp/stocktake.md` 记录 run 49747871823 的 27+24 条行号漂移结论与本轮 107 条台账处置。

## 验证

- 执行 `node --test tests/e2e/tools/*.test.mjs`：tests 19，pass 19，fail 0，skipped 0。
- 执行台账结构校验：总条目 128；challenge 的 lineMatch=any 共 107；3 条 beacon 无 lineMatch；其余 18 条未改；逐条与 HEAD 对比确认除目标条目新增 lineMatch 外没有违规字段变化。
- 校验 updatedAt、fields.lineMatch 与 matching 说明均符合要求。
- 执行 `git diff --check`：通过，无空白错误。

## 提交

本地提交信息：`fix(csp): csp-aggregate 支持 lineMatch=any，107 条 CF challenge 容忍行号漂移`。按授权只提交，不 push。
