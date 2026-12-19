(() => {
  const search = document.querySelector('.xs-search');
  const input = document.getElementById('xs-query');
  const count = document.getElementById('xs-count');
  const normalize = text => text.normalize('NFKC').toLowerCase();
  const groups = [...document.querySelectorAll('.grid')].map(grid => ({
    grid,
    title: grid.previousElementSibling,
    cards: [...grid.querySelectorAll('.card')].map(card => {
      const file = card.querySelector('a.go').getAttribute('href');
      return { card, text: normalize(card.textContent + ' ' + file) };
    }),
  }));
  const total = groups.reduce((sum, group) => sum + group.cards.length, 0);
  function render() {
    const words = normalize(input.value).split(/\s+/).filter(Boolean);
    let found = 0;
    for (const { grid, title, cards } of groups) {
      let shown = 0;
      for (const { card, text } of cards) {
        card.hidden = !words.every(word => text.includes(word));
        if (!card.hidden) shown++;
      }
      title.hidden = grid.hidden = shown === 0;
      title.querySelector('.n').textContent = shown + ' 篇';
      found += shown;
    }
    count.textContent = found ? found + ' / ' + total + ' 篇' : '无匹配结果';
  }
  function clear() {
    input.value = '';
    render();
    input.focus();
  }
  input.addEventListener('input', render);
  input.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.isComposing) clear();
  });
  document.getElementById('xs-clear').addEventListener('click', clear);
  window.addEventListener('pageshow', render);
  render();
  search.hidden = false;
})();
