# Pelican Bicycle SVG Animation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 创建一个可直接打开的 `pelican-bicycle.html`，用内嵌 SVG + CSS 动画绘制鹈鹕骑自行车的 2D 场景。

**Architecture:** 单文件 HTML 负责页面外壳、内嵌 SVG 场景、CSS 动画和少量控制脚本。SVG 分为背景、道路、车辆、角色和控制提示层，CSS 通过 `@keyframes` 驱动连续运动，脚本只处理播放状态、重播和键盘快捷键。

**Tech Stack:** HTML5、SVG、CSS `@keyframes`、原生 JavaScript

**Spec:** `docs/superpowers/specs/2027-01-02-pelican-bicycle-design.md`

## Global Constraints

- 交付文件必须是单独可打开的 `pelican-bicycle.html`。
- 鹈鹕、车轮、脚蹬、道路、天空和背景全部使用内嵌 SVG 绘制。
- 不引用外部图片、字体、脚本、动画库或网络资源。
- 提供播放/暂停与重播控制，控件可通过键盘使用。
- `prefers-reduced-motion: reduce` 时停止或显著降级动效。
- 不修改现有空间站页面的导航和业务逻辑。

## Review Focus

- `file://` 直接打开时资源路径为空仍能完整显示，使用静态资源断言覆盖。
- 播放/暂停和重播同时作用于 CSS 动画，使用浏览器交互断言覆盖。
- 键盘 `Space` 和 `R` 可触发控制，使用浏览器键盘断言覆盖。
- 390px 宽视口不出现横向溢出，使用浏览器尺寸断言覆盖。
- reduced motion 下动画被禁用或降速，使用媒体查询和浏览器断言覆盖。

---

### Task 1: Build the standalone SVG scene

**Files:**
- Create: `pelican-bicycle.html`
- Test: inline Python structural assertions against `pelican-bicycle.html`

**Interfaces:**
- Produces: SVG groups with IDs `background`, `road`, `bicycle`, `pelican`, and `controls`.
- Produces: CSS animation names `wheel-spin`, `pedal-cycle`, `pelican-bob`, `wing-flap`, and `road-loop`.

- [x] **Step 1: Write the failing structural check**

Run a Python assertion script that opens `pelican-bicycle.html` as UTF-8 and requires the file, the `<svg>` root, the five scene IDs, two wheel circles, a pedal group, `@keyframes`, and the text `prefers-reduced-motion`.

Expected result before implementation is a missing-file or assertion failure.

- [x] **Step 2: Run the structural check and record the expected failure**

Run the inline Python check from the repository root. It must fail because `pelican-bicycle.html` does not exist yet.

- [x] **Step 3: Implement the scene in `pelican-bicycle.html`**

Create a self-contained document with a warm sky gradient, sun, clouds, distant hills, a road with looping lane markings, a bicycle with two wheels and spokes, a visible pedal crank, and a stylized pelican with body, long beak, eye, wing, tail feathers, feet, and basket. Add a small title and instruction panel without external resources.

Use SVG `viewBox="0 0 1200 700"` and keep the main scene inside a responsive wrapper. Use named CSS animations for the movement layers and set `transform-box` / `transform-origin` where rotating SVG groups need stable pivots.

- [x] **Step 4: Run the structural check and verify it passes**

Run the same inline Python check. Expected result is all assertions passing and a reported file size.

- [x] **Step 5: Commit the scene**

```bash
git add pelican-bicycle.html docs/superpowers/specs/2027-01-02-pelican-bicycle-design.md docs/superpowers/plans/2027-01-02-pelican-bicycle.md
git commit -m "feat: add pelican bicycle svg animation"
```

### Task 2: Add controls and accessibility behavior

**Files:**
- Modify: `pelican-bicycle.html`
- Test: browser interaction checks against `pelican-bicycle.html`

**Interfaces:**
- Consumes: scene animation names from Task 1.
- Produces: buttons `toggleMotion` and `replayMotion`, status node `motionStatus`, and keyboard handlers for `Space` and `R`.

- [x] **Step 1: Write the failing browser checks**

Open the file in a browser and assert that the two buttons exist, the status node reports the current state, clicking `toggleMotion` changes the root animation state, clicking `replayMotion` restarts the animation timeline, and pressing `Space` toggles the state.

- [x] **Step 2: Run the browser checks and verify the missing-control failure**

Run the checks against the Task 1 file. Expected result is failure because the control IDs and behavior are not implemented.

- [x] **Step 3: Implement controls in the same HTML file**

Add labeled buttons with visible focus styles. Use a root class such as `is-paused` to set `animation-play-state: paused` across the animation groups. The replay handler removes and reapplies a replay class with a forced layout read so all animation names restart. Add `aria-live="polite"` status text and keyboard shortcuts that ignore typing inside form fields.

Add a `prefers-reduced-motion` media query that pauses the moving layers and updates the status text to explain the reduced-motion state.

- [x] **Step 4: Run the browser checks and verify controls**

Expected result is passing button, status, keyboard, and replay assertions.

### Task 3: Verify responsive rendering and delivery integrity

**Files:**
- Modify: `pelican-bicycle.html` only if verification exposes a defect
- Test: static checks and browser checks

**Interfaces:**
- Consumes: the complete standalone document from Tasks 1 and 2.
- Produces: verified delivery evidence for direct opening, reduced motion, keyboard access, and viewport fit.

- [x] **Step 1: Run static integrity checks**

Confirm the document contains no `http://` or `https://` resource references, no external `<script src>` or `<link href>` dependencies, exactly one inline SVG root, the expected IDs, and balanced HTML/SVG tags using a parser or browser load.

- [x] **Step 2: Run browser verification at desktop and mobile sizes**

Open `pelican-bicycle.html` in Chrome at 1440×900 and 390×844. Verify the SVG is visible, the animation style changes after pause, replay restores motion, keyboard shortcuts work, and `scrollWidth - clientWidth` is zero at both sizes.

- [x] **Step 3: Run reduced-motion verification**

Emulate `prefers-reduced-motion: reduce` and verify the page remains readable, controls remain usable, and animation play states are paused or reduced according to the CSS rule.

- [x] **Step 4: Report the deliverable with evidence**

Include the linked file, measured byte size, checks run, and any remaining limitation. Do not claim completion without the actual browser output.
