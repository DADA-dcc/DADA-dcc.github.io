// Keep horizontal code blocks keyboard-scrollable without adding stops for short snippets.
(() => {
  const blocks = [...document.querySelectorAll('article pre')];
  function update(block) {
    if (block.scrollWidth > block.clientWidth || block.scrollHeight > block.clientHeight) {
      block.tabIndex = 0;
    } else {
      block.removeAttribute('tabindex');
    }
  }
  if (!('ResizeObserver' in window)) return;
  const observer = new ResizeObserver(entries => {
    for (const { target } of entries) update(target);
  });
  blocks.forEach(block => observer.observe(block));
  document.fonts?.ready.then(() => blocks.forEach(update));
})();
