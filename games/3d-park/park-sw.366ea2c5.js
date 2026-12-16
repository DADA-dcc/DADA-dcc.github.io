
/* Service Worker 注册（浏览器端缓存层）。首次访问后即可离线秒开；检测到新版本
   接管时自动刷新一次，避免长时间停在旧页面。sw.js 里的 VERSION 需随部署递增。 */
(function () {
  if (!('serviceWorker' in navigator)) return;
  var hadController = !!navigator.serviceWorker.controller;
  var reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', function () {
    if (!hadController || reloaded) return;
    reloaded = true;
    location.reload();
  });
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('./sw.js').then(function (reg) {
      try { reg.update(); } catch (e) {}
    }).catch(function () {});
  });
})();
