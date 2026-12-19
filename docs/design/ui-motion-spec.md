# XS 空间站 · UI 动效规范（数值化）

> 方法来源：@VaneAILab《怎么让 Gemini 4 Neon 做出苹果风的 UI 动效》(2026-12-08)
> https://x.com/VaneAILab/status/2130304868057505944
> 摘要见 `patrol/learn_vane_ui_motion_20261219.md`

## 0. 原则
1. **删比加重要**：先问「这个装饰能不能删」，不加网格线 / 准星 / 技术读数 / 霓虹光晕。
2. **给参考，不给形容词**：不写「高级」「有苹果感」，写色值、像素、弹簧参数。
3. **一个组件只配一个动词**：按钮=按下去；卡片=抬起来；链接=滑过去；标签=轻弹。
4. **所有感觉写成数字**（本文件）。
5. **先截图自查，短反馈迭代**；改动前先看 `prefers-reduced-motion`。

## 1. 弹簧参数（阻尼谐振子）
位移 x(t) = 1 − e^(−ζω₀t)·(cos ω_d t + (ζω₀/ω_d)·sin ω_d t)，ω_d = ω₀√(1−ζ²)

| 场景 | ω₀ | ζ | 说明 |
|---|---:|---:|---|
| 按压（press） | 16 | 0.6 | 回弹一次即收，不晃 |
| 悬停 X 轴 | 17 | 0.42 | 频率高、幅度小 |
| 悬停 Y 轴 | 12 | 0.34 | 频率低、拖尾长；**与 X 轴不同频 → 液体感** |
| 卡片抬起（Y） | 12 | 0.34 | 与悬停 Y 轴同源 |
| 收起 / 复位 | 17 | 0.42 | 快速回位 |

实现：`Element.animate()` 以 120fps 采样弹簧曲线（`easing: 'linear'`, `fill: 'forwards'`）；不用 CSS 固定 `transition` 时长。
`prefers-reduced-motion: reduce` → 不注册任何 JS 动效。

## 2. 尺寸 / 间距 / 颜色（沿用站点现有 token）
- 触控目标高度三档：**32 / 40 / 48 px**；相邻可点元素间距 ≥ **8 px**。
- 主色 `--cyan: #49e6ff`、次色 `--violet: #a06bff`、正文 `--txt: #dbe4f3`、弱化 `--muted: #8496b0`、面板 `--panel: #0e1420`、边线 `--line: #1e2a3d`。
- 圆角：卡片 14px；按钮/链接 9px；标签 5–8px。

## 3. 组件 → 动词表（根页 index.html）
| 组件 | 动词 | 位移/缩放 | 弹簧 |
|---|---|---|---|
| `.proj` 项目卡片 | 抬起来 | hover Y −4px；press scale 0.985 | Y: 12/0.34；press: 16/0.6 |
| `.links a` 顶部导航 | 轻晃 | hover X +2px, Y −1px | X: 17/0.42, Y: 12/0.34 |
| `.acts a` 操作链接（线上地址→） | 滑过去 | hover X +3px | X: 17/0.42 |
| `.skills span` 技术栈标签 | 轻弹 | hover Y −2px | Y: 12/0.34 |

## 4. 负面清单（不要）
- 不要网格线、装饰线条、技术读数、霓虹光晕、多余文字
- 不要给同一组件叠加多个动作（如 hover 同时变色+旋转+发光）
- 不要用 `transition: .18s` 这类硬时长代替弹簧（手感是「硬切」）
- 不要在没有 `prefers-reduced-motion` 兜底的情况下加动效
- 不要动 perf 冻结区：`/space/` 首页与 app bundle、notes.html、`space/mecha/*`、`space/shared/viewer-boot.js`、`/games/3d-park/`、`tests/perf/*`、`perf-nightly.yml`

## 5. 验收
- Playwright：hover/按压后 `getComputedStyle(el).transform` 呈现弹簧过冲（非单调）
- `prefers-reduced-motion: reduce` 下无 `Element.animate` 调用
- 无 console error；Lighthouse a11y 不回退
