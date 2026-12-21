(() => {
  'use strict';

  const Engine = globalThis.LinkEngine;
  if (!Engine) return;

  const ROWS = 8;
  const COLS = 8;
  const KINDS = 10;
  const TOTAL_SECONDS = 180;

  const TYPES = [
    { icon: '🍎', name: '苹果' },
    { icon: '🍊', name: '橙子' },
    { icon: '🍋', name: '柠檬' },
    { icon: '🍇', name: '葡萄' },
    { icon: '🍉', name: '西瓜' },
    { icon: '🍓', name: '草莓' },
    { icon: '🍒', name: '樱桃' },
    { icon: '🍑', name: '桃子' },
    { icon: '🥝', name: '猕猴桃' },
    { icon: '🍍', name: '菠萝' }
  ];

  const boardEl = document.getElementById('board');
  const pathLayer = document.getElementById('pathLayer');
  const timeEl = document.getElementById('time');
  const pairsEl = document.getElementById('pairs');
  const scoreEl = document.getElementById('score');
  const statusEl = document.getElementById('status');
  const hintBtn = document.getElementById('hintBtn');
  const shuffleBtn = document.getElementById('shuffleBtn');
  const restartBtn = document.getElementById('restartBtn');
  const helpBtn = document.getElementById('helpBtn');
  const helpDialog = document.getElementById('helpDialog');
  const resultDialog = document.getElementById('resultDialog');
  const resultTitle = document.getElementById('resultTitle');
  const resultText = document.getElementById('resultText');
  const againBtn = document.getElementById('againBtn');

  const cells = Array.from({ length: ROWS }, () => new Array(COLS).fill(null));
  let board = [];
  let selected = null;
  let score = 0;
  let pairsLeft = 0;
  let timeLeft = TOTAL_SECONDS;
  let deadline = 0;
  let phase = 'playing';
  let current = { r: 0, c: 0 };
  let pathTimer = 0;
  let flashTimer = 0;

  function makeCells() {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tile';
        btn.dataset.r = String(r);
        btn.dataset.c = String(c);
        btn.tabIndex = -1;
        btn.addEventListener('click', () => onTileClick(r, c));
        boardEl.appendChild(btn);
        cells[r][c] = btn;
      }
    }
  }

  function labelFor(v, r, c) {
    return TYPES[v].name + '，第 ' + (r + 1) + ' 行第 ' + (c + 1) + ' 列';
  }

  function render() {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const el = cells[r][c];
        const v = board[r][c];
        if (v === null || v === undefined) {
          el.disabled = true;
          el.className = 'tile is-empty';
          el.textContent = '';
          el.setAttribute('aria-hidden', 'true');
          el.removeAttribute('aria-label');
          el.removeAttribute('aria-pressed');
          el.tabIndex = -1;
        } else {
          el.disabled = false;
          const isSelected = !!(selected && selected.r === r && selected.c === c);
          el.className = isSelected ? 'tile is-selected' : 'tile';
          el.removeAttribute('aria-hidden');
          let face = el.firstChild;
          if (!face) {
            face = document.createElement('span');
            face.className = 'face';
            face.setAttribute('aria-hidden', 'true');
            el.appendChild(face);
          }
          face.textContent = TYPES[v].icon;
          el.setAttribute('aria-label', labelFor(v, r, c));
          el.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
        }
      }
    }
    syncTabStops();
  }

  function syncTabStops() {
    let anchor = null;
    if (board[current.r] && board[current.r][current.c] !== null && board[current.r][current.c] !== undefined) {
      anchor = { r: current.r, c: current.c };
    }
    if (!anchor) {
      for (let r = 0; r < ROWS && !anchor; r++) {
        for (let c = 0; c < COLS; c++) {
          if (board[r][c] !== null && board[r][c] !== undefined) { anchor = { r: r, c: c }; break; }
        }
      }
    }
    if (!anchor) return;
    current = anchor;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        cells[r][c].tabIndex = (r === anchor.r && c === anchor.c) ? 0 : -1;
      }
    }
  }

  function focusTile(r, c) {
    if (!board[r] || board[r][c] === null || board[r][c] === undefined) return;
    current = { r: r, c: c };
    for (let x = 0; x < ROWS; x++) {
      for (let y = 0; y < COLS; y++) {
        cells[x][y].tabIndex = (x === r && y === c) ? 0 : -1;
      }
    }
    cells[r][c].focus({ preventScroll: true });
  }

  function firstRemaining() {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (board[r][c] !== null && board[r][c] !== undefined) return { r: r, c: c };
      }
    }
    return null;
  }

  function fmtTime(seconds) {
    const s = Math.max(0, Math.floor(seconds));
    const m = Math.floor(s / 60);
    return String(m).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }

  function setStatus(text) { statusEl.textContent = text; }

  function updateHud() {
    pairsEl.textContent = String(pairsLeft);
    scoreEl.textContent = String(score);
    timeEl.textContent = fmtTime(timeLeft);
  }

  function stopPath() {
    clearTimeout(pathTimer);
    pathTimer = 0;
    while (pathLayer.firstChild) pathLayer.removeChild(pathLayer.firstChild);
  }

  function drawPath(points, ms) {
    stopPath();
    const br = boardEl.getBoundingClientRect();
    const a = cells[0][0].getBoundingClientRect();
    const bx = cells[0][1].getBoundingClientRect();
    const by = cells[1][0].getBoundingClientRect();
    const cx0 = a.left + a.width / 2 - br.left;
    const cy0 = a.top + a.height / 2 - br.top;
    const sx = bx.left + bx.width / 2 - br.left - cx0;
    const sy = by.top + by.height / 2 - br.top - cy0;
    const pts = points.map(function (p) {
      return (cx0 + p.c * sx).toFixed(1) + ',' + (cy0 + p.r * sy).toFixed(1);
    }).join(' ');
    pathLayer.setAttribute('viewBox', '0 0 ' + br.width + ' ' + br.height);
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    line.setAttribute('points', pts);
    line.setAttribute('class', 'link-line');
    pathLayer.appendChild(line);
    if (ms) pathTimer = setTimeout(stopPath, ms);
  }

  function flashTiles(list, ms) {
    clearTimeout(flashTimer);
    list.forEach(function (el) { el.classList.add('is-hint'); });
    flashTimer = setTimeout(function () {
      list.forEach(function (el) { el.classList.remove('is-hint'); });
    }, ms);
  }

  function setSelected(next) {
    selected = next;
    render();
    if (next) {
      const v = board[next.r][next.c];
      setStatus('已选中 ' + TYPES[v].name + '（第 ' + (next.r + 1) + ' 行第 ' + (next.c + 1) + ' 列）。');
    }
  }

  function onTileClick(r, c) {
    if (phase !== 'playing') return;
    if (board[r][c] === null || board[r][c] === undefined) return;
    if (!selected) { setSelected({ r: r, c: c }); return; }
    if (selected.r === r && selected.c === c) { setSelected(null); setStatus('已取消选择。'); return; }
    const a = selected;
    const b = { r: r, c: c };
    const path = Engine.findPath(board, a, b);
    if (path) {
      doMatch(a, b, path);
    } else {
      const v = board[r][c];
      setSelected(b);
      setStatus('这两块连不上，已改选 ' + TYPES[v].name + '（第 ' + (r + 1) + ' 行第 ' + (c + 1) + ' 列）。');
    }
  }

  function doMatch(a, b, path) {
    const name = TYPES[board[a.r][a.c]].name;
    const active = document.activeElement;
    const focusWasTile = !!(active && active.classList && active.classList.contains('tile'));
    board[a.r][a.c] = null;
    board[b.r][b.c] = null;
    selected = null;
    pairsLeft -= 1;
    score += 10;
    drawPath(path, 520);
    render();
    updateHud();
    if (pairsLeft === 0) { finish(true); return; }
    if (!Engine.findMove(board)) {
      board = Engine.shuffle(board);
      render();
      setStatus('没有可连的对了，已自动洗牌。');
    } else {
      setStatus('消除了 ' + name + '，还剩 ' + pairsLeft + ' 对。');
    }
    if (focusWasTile) {
      const next = firstRemaining();
      if (next) focusTile(next.r, next.c);
    }
  }

  function doHint() {
    if (phase !== 'playing') return;
    const move = Engine.findMove(board);
    if (!move) { setStatus('现在没有可连的对了，试试洗牌。'); return; }
    drawPath(move.path, 1600);
    flashTiles([cells[move.a.r][move.a.c], cells[move.b.r][move.b.c]], 1600);
    setStatus('提示：' + TYPES[board[move.a.r][move.a.c]].name + '，第 ' + (move.a.r + 1) + ' 行第 ' + (move.a.c + 1)
      + ' 列 与 第 ' + (move.b.r + 1) + ' 行第 ' + (move.b.c + 1) + ' 列 可以消除。');
  }

  function doShuffle() {
    if (phase !== 'playing' || pairsLeft === 0) return;
    board = Engine.shuffle(board);
    selected = null;
    stopPath();
    render();
    updateHud();
    setStatus('已洗牌，重新找一找。');
  }

  function finish(won) {
    phase = won ? 'won' : 'over';
    stopPath();
    if (won) {
      resultTitle.textContent = '全部消除，通关！';
      resultText.textContent = '用时 ' + (TOTAL_SECONDS - timeLeft) + ' 秒，得分 ' + score + '。';
    } else {
      resultTitle.textContent = '时间到！';
      resultText.textContent = '还剩 ' + pairsLeft + ' 对没消，得分 ' + score + '。';
    }
    if (!resultDialog.open) resultDialog.showModal();
  }

  function tick() {
    if (phase !== 'playing') return;
    const remain = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    if (remain !== timeLeft) {
      timeLeft = remain;
      timeEl.textContent = fmtTime(remain);
    }
    if (remain <= 0) finish(false);
  }

  function newGame() {
    if (resultDialog.open) resultDialog.close();
    board = Engine.createBoard(ROWS, COLS, KINDS);
    selected = null;
    score = 0;
    pairsLeft = ROWS * COLS / 2;
    timeLeft = TOTAL_SECONDS;
    deadline = Date.now() + TOTAL_SECONDS * 1000;
    phase = 'playing';
    stopPath();
    current = { r: 0, c: 0 };
    render();
    updateHud();
    setStatus('新开一局：找出两块相同的图案，最多两个折角就能连起来。');
  }

  function stepFocus(r, c, dr, dc) {
    let x = r + dr;
    let y = c + dc;
    while (x >= 0 && x < ROWS && y >= 0 && y < COLS) {
      if (board[x][y] !== null && board[x][y] !== undefined) { focusTile(x, y); return true; }
      x += dr;
      y += dc;
    }
    return false;
  }

  boardEl.addEventListener('keydown', function (event) {
    const el = event.target && event.target.closest ? event.target.closest('button.tile') : null;
    if (!el || el.disabled) return;
    const r = Number(el.dataset.r);
    const c = Number(el.dataset.c);
    let moved = false;
    if (event.key === 'ArrowUp') moved = stepFocus(r, c, -1, 0);
    else if (event.key === 'ArrowDown') moved = stepFocus(r, c, 1, 0);
    else if (event.key === 'ArrowLeft') moved = stepFocus(r, c, 0, -1);
    else if (event.key === 'ArrowRight') moved = stepFocus(r, c, 0, 1);
    else if (event.key === 'Home') { for (let i = 0; i < COLS; i++) { if (board[r][i] !== null) { focusTile(r, i); moved = true; break; } } }
    else if (event.key === 'End') { for (let i = COLS - 1; i >= 0; i--) { if (board[r][i] !== null) { focusTile(r, i); moved = true; break; } } }
    if (moved) event.preventDefault();
  });

  boardEl.addEventListener('focusin', function (event) {
    const el = event.target && event.target.closest ? event.target.closest('button.tile') : null;
    if (el && !el.disabled) {
      current = { r: Number(el.dataset.r), c: Number(el.dataset.c) };
      syncTabStops();
    }
  });

  document.addEventListener('keydown', function (event) {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (document.querySelector('dialog[open]')) return;
    const k = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (k === 'h') { event.preventDefault(); doHint(); }
    else if (k === 's') { event.preventDefault(); doShuffle(); }
    else if (k === 'r') { event.preventDefault(); newGame(); }
  });

  hintBtn.addEventListener('click', doHint);
  shuffleBtn.addEventListener('click', doShuffle);
  restartBtn.addEventListener('click', newGame);
  helpBtn.addEventListener('click', function () { helpDialog.showModal(); });
  againBtn.addEventListener('click', function () { resultDialog.close(); newGame(); });
  resultDialog.addEventListener('cancel', function (event) { event.preventDefault(); resultDialog.close(); newGame(); });

  makeCells();
  newGame();
  setInterval(tick, 250);
})();
