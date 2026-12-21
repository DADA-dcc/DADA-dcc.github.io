(() => {
  'use strict';

  const game = document.querySelector('#game');
  const board = document.querySelector('#board');
  const levels = document.querySelectorAll('#levels button');
  const modes = document.querySelectorAll('#modes button');
  const status = document.querySelector('#status');
  const mines = document.querySelector('#mines');
  const time = document.querySelector('#time');
  const sound = document.querySelector('#sound');
  const dialog = document.querySelector('dialog');
  const sizes = [
    { size: 9, count: 10 },
    { size: 11, count: 20 },
    { size: 13, count: 35 }
  ];
  let level = 0;
  let size, count, cells, cursor, remaining, flags;
  let start, timer, hold, heldCell, audio;

  function beep(note) {
    if (sound.getAttribute('aria-pressed') !== 'true' || !window.AudioContext) return;
    audio ??= new AudioContext();
    if (audio.state === 'suspended') audio.resume();
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    tone.frequency.value = note;
    tone.type = 'triangle';
    gain.gain.setValueAtTime(0.16, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.2);
    tone.connect(gain).connect(audio.destination);
    tone.start();
    tone.stop(audio.currentTime + 0.2);
  }

  function tick() {
    const elapsed = Math.floor((performance.now() - start) / 1000);
    time.textContent = [Math.floor(elapsed / 60), elapsed % 60]
      .map(n => String(n).padStart(2, '0')).join(':');
  }

  function neighbors(index) {
    const row = Math.floor(index / size);
    const col = index % size;
    const result = [];
    for (let y = Math.max(0, row - 1); y <= Math.min(size - 1, row + 1); y++) {
      for (let x = Math.max(0, col - 1); x <= Math.min(size - 1, col + 1); x++) {
        const i = y * size + x;
        if (i !== index) result.push(i);
      }
    }
    return result;
  }

  // Delay placement until the first reveal, excluding its entire neighborhood.
  function begin(first) {
    const safe = new Set([first, ...neighbors(first)]);
    const candidates = cells.map((_, i) => i).filter(i => !safe.has(i));
    for (let n = 0; n < count; n++) {
      const pos = Math.floor(Math.random() * candidates.length);
      const [i] = candidates.splice(pos, 1);
      cells[i].mine = true;
      for (const j of neighbors(i)) cells[j].near++;
    }
    game.dataset.state = 'playing';
    start = performance.now();
    timer = setInterval(tick, 1000);
  }

  function render(cell) {
    const { button, open, near, flagged, mine } = cell;
    const lost = game.dataset.state === 'lost';
    let label = '未翻开';
    button.className = 'cell';
    button.replaceChildren();
    if (flagged || (lost && mine)) {
      button.classList.toggle('flagged', flagged);
      button.classList.toggle('mine', lost && mine);
      button.classList.toggle('wrong', lost && !mine);
      button.classList.toggle('hit', open);
      button.innerHTML = flagged
        ? '<svg aria-hidden="true"><use href="#flag"/></svg>'
        : '<svg aria-hidden="true"><use href="#mine"/></svg>';
      label = flagged ? '已插旗' : '地雷';
      if (lost && flagged) label = mine ? '标记正确' : '标记错误';
      if (open) label = '踩到地雷';
    } else if (open) {
      button.classList.add('open', 'n' + near);
      button.textContent = near || '';
      label = near ? '周围有 ' + near + ' 颗雷' : '空白';
    }
    button.setAttribute('aria-label', cell.position + '，' + label);
  }

  function finish(won) {
    clearInterval(timer);
    tick();
    game.dataset.state = won ? 'won' : 'lost';
    for (const cell of cells) {
      if (won && cell.mine) cell.flagged = true;
      if (cell.mine || cell.flagged) render(cell);
    }
    if (won) mines.textContent = '00';
    status.textContent = (won ? '扫雷成功！' : '踩到地雷！') + '用时 ' + time.textContent + '，点笑脸再来一局';
    beep(won ? 988 : 110);
  }

  function reveal(i) {
    const cell = cells[i];
    if (cell.flagged) return;
    if (game.dataset.state === 'ready') begin(i);
    const queue = [i];
    if (cell.open) {
      if (!cell.near) return;
      const around = neighbors(i);
      if (around.filter(j => cells[j].flagged).length !== cell.near) {
        status.textContent = '周围旗数与数字不符，无法连开';
        return;
      }
      queue.push(...around);
    }
    // Expand empty areas iteratively. A flag always protects its own cell.
    for (const index of queue) {
      const next = cells[index];
      if (next.open || next.flagged) continue;
      next.open = true;
      if (next.mine) return finish(false);
      render(next);
      remaining--;
      if (!next.near) queue.push(...neighbors(index));
    }
    if (!remaining) return finish(true);
    status.textContent = '还有 ' + remaining + ' 个安全格';
    beep(523);
  }

  function toggleFlag(cell) {
    if (cell.open) return;
    if (!cell.flagged && flags === count) {
      status.textContent = '旗子已用完，请先拔旗';
      return;
    }
    cell.flagged = !cell.flagged;
    flags += cell.flagged ? 1 : -1;
    mines.textContent = String(count - flags).padStart(2, '0');
    render(cell);
    status.textContent = (cell.flagged ? '已插旗' : '已拔旗') + '，剩余 ' + (count - flags) + ' 面旗';
    beep(cell.flagged ? 784 : 392);
  }

  function move(i, focus) {
    cells[cursor].button.tabIndex = -1;
    cursor = i;
    cells[i].button.tabIndex = 0;
    if (focus) cells[i].button.focus();
  }

  function play(button, flag) {
    const i = Number(button.dataset.index);
    move(i, false);
    if (game.dataset.state === 'lost' || game.dataset.state === 'won') return;
    if (flag) toggleFlag(cells[i]);
    else reveal(i);
  }

  function select(buttons, index) {
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
  }

  function reset() {
    clearInterval(timer);
    clearTimeout(hold);
    heldCell = null;
    game.dataset.state = 'ready';
    ({ size, count } = sizes[level]);
    remaining = size * size - count;
    flags = 0;
    cursor = 0;
    select(levels, level);
    select(modes, 0);
    time.textContent = '00:00';
    mines.textContent = count;
    status.textContent = levels[level].textContent + '，' + size + ' 行 ' + size + ' 列，' + count + ' 颗雷。首翻安全。';
    board.setAttribute('aria-label', '雷区，' + status.textContent);
    game.style.setProperty('--size', size);
    cells = Array.from({ length: size * size }, (_, i) => {
      const button = document.createElement('button');
      button.dataset.index = i;
      button.tabIndex = i ? -1 : 0;
      const position = '第 ' + (Math.floor(i / size) + 1) + ' 行第 ' + (i % size + 1) + ' 列';
      const cell = { button, position, near: 0, mine: false, flagged: false, open: false };
      render(cell);
      return cell;
    });
    board.replaceChildren(...cells.map(cell => cell.button));
  }

  // Ignore the synthetic click/context menu that can follow a long touch.
  board.addEventListener('pointerdown', event => {
    clearTimeout(hold);
    heldCell = null;
    const button = event.target.closest('.cell');
    if (!button || !event.isPrimary || event.pointerType !== 'touch') return;
    hold = setTimeout(() => {
      heldCell = button;
      play(button, true);
    }, 450);
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) {
    board.addEventListener(type, () => clearTimeout(hold));
  }
  board.addEventListener('contextmenu', event => {
    event.preventDefault();
    const button = event.target.closest('.cell');
    if (button && button !== heldCell && event.pointerType !== 'touch') play(button, true);
  });
  board.addEventListener('click', event => {
    const button = event.target.closest('.cell');
    if (!button || (button === heldCell && event.detail)) return;
    const flag = modes[1].getAttribute('aria-pressed') === 'true' && modes[1].offsetWidth > 0;
    play(button, flag);
  });
  board.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const i = Number(event.target.dataset.index);
    const key = event.key.toLowerCase();
    const moves = {
      arrowup: i >= size ? i - size : i,
      arrowdown: i < cells.length - size ? i + size : i,
      arrowleft: i % size ? i - 1 : i,
      arrowright: (i + 1) % size ? i + 1 : i
    };
    if (Object.hasOwn(moves, key)) {
      event.preventDefault();
      move(moves[key], true);
    } else if (['f', 'enter', ' '].includes(key)) {
      event.preventDefault();
      if (!event.repeat) play(event.target, key === 'f');
    }
  });
  document.addEventListener('keydown', event => {
    if (dialog.open || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    if (event.key.toLowerCase() === 'r') {
      reset();
      move(0, true);
    }
  });
  document.querySelector('#restart').addEventListener('click', reset);
  levels.forEach((button, i) => button.addEventListener('click', () => {
    if (level === i) return;
    level = i;
    reset();
  }));
  modes.forEach((button, i) => button.addEventListener('click', () => select(modes, i)));
  document.querySelector('#help').addEventListener('click', () => dialog.showModal());
  sound.addEventListener('click', () => {
    sound.setAttribute('aria-pressed', String(sound.getAttribute('aria-pressed') !== 'true'));
    beep(659);
  });
  reset();
})();
