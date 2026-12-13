/* frame-guard.js — 防点击劫持（clickjacking）兜底
 *
 * 背景：站点部署在 GitHub Pages，xs06 的 Cloudflare 区域归 is-a.dev 所有，
 * 两者都无法下发 `Content-Security-Policy: frame-ancestors` 响应头。
 * 因此用 JS 兜底：
 *   1) 检测到自身被 iframe 嵌套时，尝试把顶层窗口导航到本页（跳出）；
 *   2) 若跨域导致无法修改 top.location，则直接隐藏页面内容，避免被诱导点击。
 * 本脚本必须在 <head> 中尽早同步加载，赶在页面渲染之前生效。
 */
(function () {
  'use strict';
  try {
    if (window.top !== window.self) {
      try {
        window.top.location = window.self.location.href;
      } catch (err) {
        var d = document.documentElement;
        if (d) d.style.display = 'none';
      }
    }
  } catch (e) {
    /* 静默失败：绝不因为这段防护影响正常访问 */
  }
})();
