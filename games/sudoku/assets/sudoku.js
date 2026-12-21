/* 数独 Sudoku · 交互与渲染（依赖同目录 generator.js 提供的 generateSudoku） */
(function () {
  'use strict';

  var LEVEL_NAMES = { easy: '简单', medium: '中等', hard: '困难' };
  var LEVELS = ['easy', 'medium', 'hard'];
  var BEST_PREFIX = 'xs-sudoku-best-';

  var boardEl = document.getElementById('board');
  var padEl = document.getElementById('pad');
  var timerEl = document.getElementById('timer');
  var mistakesEl = document.getElementById('mistakes');
  var hintsEl = document.getElementById('hints');
  var remainingEl = document.getElementById('remaining');
  var bestEl = document.getElementById('best');
  var statusEl = document.getElementById('status');
  var noteBtn = document.getElementById('note');

  var state = {
    level: 'easy',
    seed: 0,
    puzzle: [],
    solution: [],
    board: [],
    notes: [],
    hinted: [],
    history: [],
    selected: 0,
    noteMode: false,
    errors: 0,
    hintsUsed: 0,
    elapsed: 0,
    startedAt: 0,
    running: false,
    finished: false
  };
  var cells = [];

  /* ---------- 构建 DOM ---------- */

  function buildBoard() {
    var frag = document.createDocumentFragment();
    for (var r = 0; r < 9; r++) {
      var row = document.createElement('div');
      row.className = 'row';
      row.setAttribute('role', 'row');
      for (var c = 0; c < 9; c++) {
        var i = r * 9 + c;
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cell';
        btn.dataset.i = String(i);
        btn.setAttribute('role', 'gridcell');
        btn.setAttribute('aria-label', '第' + (r + 1) + '行第' + (c + 1) + '列，空格');
        var v = document.createElement('span');
        v.className = 'v';
        var n = document.createElement('span');
        n.className = 'n';
        n.setAttribute('aria-hidden', 'true');
        btn.appendChild(v);
        btn.appendChild(n);
        row.appendChild(btn);
        cells.push(btn);
      }
      frag.appendChild(row);
    }
    boardEl.appendChild(frag);
  }

  function buildPad() {
    for (var d = 1; d <= 9; d++) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.digit = String(d);
      btn.textContent = String(d);
      btn.setAttribute('aria-label', '填入 ' + d);
      padEl.appendChild(btn);
    }
  }

  /* ---------- 工具函数 ---------- */

  function fmtTime(sec) {
    var m = Math.floor(sec / 60);
    var s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  function notesDigits(mask) {
    var out = [];
    for (var d = 1; d <= 9; d++) if (mask & (1 << d)) out.push(d);
    return out;
  }

  function readBest(level) {
    try {
      var n = Number(window.localStorage.getItem(BEST_PREFIX + level));
      return n > 0 ? n : 0;
    } catch (err) {
      return 0;
    }
  }

  function writeBest(level, sec) {
    try { window.localStorage.setItem(BEST_PREFIX + level, String(sec)); } catch (err) { /* 隐私模式忽略 */ }
  }

  function makeSeed() {
    return Math.floor(Math.random() * 900000000) + 100000000;
  }

  function announce(text, tone) {
    statusEl.textContent = text;
    statusEl.className = 'status' + (tone ? ' ' + tone : '');
  }

  /* ---------- 渲染 ---------- */

  function cellLabel(i) {
    var r = Math.floor(i / 9) + 1;
    var c = (i % 9) + 1;
    var value = state.board[i] || state.puzzle[i] || 0;
    var text = '第' + r + '行第' + c + '列';
    if (!value) {
      var nd = notesDigits(state.notes[i]);
      text += nd.length ? '，候选 ' + nd.join(' ') : '，空格';
    } else if (state.puzzle[i]) {
      text += '，题目 ' + value;
    } else if (value !== state.solution[i]) {
      text += '，已填 ' + value + '，有误';
    } else {
      text += '，已填 ' + value;
    }
    return text;
  }

  function updateStats() {
    mistakesEl.textContent = String(state.errors);
    hintsEl.textContent = String(state.hintsUsed);
    var empty = 0;
    for (var i = 0; i < 81; i++) if (!state.board[i] && !state.puzzle[i]) empty++;
    remainingEl.textContent = String(empty);
    var b = readBest(state.level);
    bestEl.textContent = b ? fmtTime(b) : '—';
    timerEl.textContent = fmtTime(state.elapsed);
  }

  function paint() {
    var selected = state.selected;
    var sr = Math.floor(selected / 9);
    var sc = selected % 9;
    var sb = Math.floor(sr / 3) * 3 + Math.floor(sc / 3);
    var sv = state.board[selected] || state.puzzle[selected] || 0;

    for (var i = 0; i < 81; i++) {
      var el = cells[i];
      var given = state.puzzle[i] !== 0;
      var value = state.board[i] || state.puzzle[i] || 0;
      var wrong = !given && state.board[i] !== 0 && state.board[i] !== state.solution[i];
      var row = Math.floor(i / 9);
      var col = i % 9;
      var box = Math.floor(row / 3) * 3 + Math.floor(col / 3);

      el.classList.toggle('given', given);
      el.classList.toggle('user', !given && state.board[i] !== 0);
      el.classList.toggle('wrong', wrong);
      el.classList.toggle('hinted', !!state.hinted[i]);
      el.classList.toggle('selected', i === selected);
      el.classList.toggle('peer', i !== selected && (row === sr || col === sc || box === sb));
      el.classList.toggle('same', i !== selected && sv !== 0 && value === sv);

      el.tabIndex = i === selected ? 0 : -1;
      el.setAttribute('aria-selected', i === selected ? 'true' : 'false');
      el.setAttribute('aria-label', cellLabel(i));

      var vEl = el.firstChild;
      var nEl = el.lastChild;
      vEl.textContent = value ? String(value) : '';
      nEl.textContent = !value && state.notes[i] ? notesDigits(state.notes[i]).join(' ') : '';
    }
    updateStats();
  }

  /* ---------- 状态变更 ---------- */

  function snapshot(i) {
    state.history.push({
      i: i, v: state.board[i], n: state.notes[i], e: state.errors,
      h: state.hinted[i], u: state.hintsUsed
    });
    if (state.history.length > 400) state.history.shift();
  }

  function selectCell(i, shouldFocus) {
    if (i < 0 || i > 80) return;
    if (state.selected !== i) {
      state.selected = i;
      paint();
    }
    if (shouldFocus) cells[i].focus();
  }

  function moveSelection(dr, dc) {
    var r = Math.floor(state.selected / 9) + dr;
    var c = (state.selected % 9) + dc;
    if (r < 0) r = 0;
    if (r > 8) r = 8;
    if (c < 0) c = 0;
    if (c > 8) c = 8;
    selectCell(r * 9 + c, true);
  }

  function placeDigit(digit) {
    if (state.finished) return;
    var i = state.selected;
    var r = Math.floor(i / 9) + 1;
    var c = (i % 9) + 1;

    if (state.puzzle[i] !== 0) {
      announce('第' + r + '行第' + c + '列是题目给定的数字，不能修改。');
      return;
    }

    if (state.noteMode) {
      if (state.board[i] !== 0) return;
      snapshot(i);
      state.notes[i] ^= 1 << digit;
      paint();
      announce('第' + r + '行第' + c + '列候选数字已更新。');
      return;
    }

    if (state.board[i] === digit) {
      snapshot(i);
      state.board[i] = 0;
      state.notes[i] = 0;
      paint();
      announce('已清除第' + r + '行第' + c + '列。');
      return;
    }

    snapshot(i);
    state.board[i] = digit;
    state.notes[i] = 0;
    if (digit !== state.solution[i]) {
      state.errors += 1;
      paint();
      announce('第' + r + '行第' + c + '列填 ' + digit + ' 有误。', 'bad');
      return;
    }
    paint();
    announce('第' + r + '行第' + c + '列已填 ' + digit + '。');
    checkWin();
  }

  function eraseSelected() {
    if (state.finished) return;
    var i = state.selected;
    if (state.puzzle[i] !== 0) return;
    if (state.board[i] === 0 && state.notes[i] === 0) return;
    snapshot(i);
    state.board[i] = 0;
    state.notes[i] = 0;
    paint();
    announce('已擦除第' + (Math.floor(i / 9) + 1) + '行第' + (i % 9 + 1) + '列。');
  }

  function undo() {
    if (state.finished) { announce('本局已完成，请开新题。'); return; }
    var h = state.history.pop();
    if (!h) { announce('没有可撤销的操作。'); return; }
    state.board[h.i] = h.v;
    state.notes[h.i] = h.n;
    state.errors = h.e;
    state.hinted[h.i] = h.h;
    state.hintsUsed = h.u;
    state.selected = h.i;
    paint();
    announce('已撤销。');
  }

  function toggleNoteMode() {
    state.noteMode = !state.noteMode;
    noteBtn.setAttribute('aria-pressed', state.noteMode ? 'true' : 'false');
    announce(state.noteMode ? '笔记模式已开启：数字会记为候选数。' : '笔记模式已关闭。');
  }

  function hint() {
    if (state.finished) return;
    var i = state.selected;
    var good = state.board[i] === state.solution[i];
    if (state.puzzle[i] !== 0 || good) {
      i = -1;
      for (var j = 0; j < 81; j++) {
        if (state.puzzle[j] === 0 && state.board[j] !== state.solution[j]) { i = j; break; }
      }
    }
    if (i < 0) { announce('没有可提示的格子了。'); return; }
    snapshot(i);
    state.board[i] = state.solution[i];
    state.notes[i] = 0;
    state.hinted[i] = true;
    state.hintsUsed += 1;
    state.selected = i;
    paint();
    announce('提示：第' + (Math.floor(i / 9) + 1) + '行第' + (i % 9 + 1) + '列 = ' + state.solution[i] + '。');
    checkWin();
  }

  function checkWin() {
    if (state.finished) return;
    for (var i = 0; i < 81; i++) {
      if ((state.board[i] || state.puzzle[i]) !== state.solution[i]) return;
    }
    state.elapsed = Math.floor((Date.now() - state.startedAt) / 1000);
    state.running = false;
    state.finished = true;
    document.body.classList.add('is-won');
    var prev = readBest(state.level);
    var record = !prev || state.elapsed < prev;
    if (record) writeBest(state.level, state.elapsed);
    paint();
    announce('完成！' + LEVEL_NAMES[state.level] + ' 难度，用时 ' + fmtTime(state.elapsed)
      + '，错误 ' + state.errors + ' 次，提示 ' + state.hintsUsed + ' 次。' + (record ? '新纪录！' : ''), 'good');
  }

  function tick() {
    if (!state.running || state.finished) return;
    var s = Math.floor((Date.now() - state.startedAt) / 1000);
    if (s !== state.elapsed) {
      state.elapsed = s;
      timerEl.textContent = fmtTime(s);
    }
  }

  function startGame(level, seed) {
    if (!LEVEL_NAMES[level]) level = 'easy';
    var generated = generateSudoku(seed, level);
    state.level = level;
    state.seed = seed;
    state.puzzle = generated.puzzle;
    state.solution = generated.solution;
    state.board = new Array(81).fill(0);
    state.notes = new Array(81).fill(0);
    state.hinted = new Array(81).fill(false);
    state.history = [];
    state.errors = 0;
    state.hintsUsed = 0;
    state.elapsed = 0;
    state.startedAt = Date.now();
    state.running = true;
    state.finished = false;
    state.noteMode = false;
    state.selected = 0;
    for (var i = 0; i < 81; i++) {
      if (!state.puzzle[i]) { state.selected = i; break; }
    }
    for (var j = 0; j < LEVELS.length; j++) {
      var btn = document.querySelector('#levels button[data-level="' + LEVELS[j] + '"]');
      if (btn) btn.setAttribute('aria-pressed', btn.dataset.level === level ? 'true' : 'false');
    }
    noteBtn.setAttribute('aria-pressed', 'false');
    document.body.classList.remove('is-won');
    paint();
    announce('新题目：' + LEVEL_NAMES[level] + ' 难度 · 第 ' + seed + ' 题。方向键移动，1–9 填入，H 提示，Z 撤销，N 笔记。');
  }

  /* ---------- 事件 ---------- */

  function onKeyDown(e) {
    if (e.defaultPrevented) return;
    if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); undo(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var key = e.key;

    if (key >= '1' && key <= '9' && key.length === 1) {
      e.preventDefault();
      placeDigit(Number(key));
      return;
    }
    if (key === 'Backspace' || key === 'Delete') {
      e.preventDefault();
      eraseSelected();
      return;
    }
    if (key === 'h' || key === 'H') { e.preventDefault(); hint(); return; }
    if (key === 'z' || key === 'Z') { e.preventDefault(); undo(); return; }
    if (key === 'n' || key === 'N') { e.preventDefault(); toggleNoteMode(); return; }

    if (boardEl.contains(document.activeElement)) {
      if (key === 'ArrowLeft') { e.preventDefault(); moveSelection(0, -1); }
      else if (key === 'ArrowRight') { e.preventDefault(); moveSelection(0, 1); }
      else if (key === 'ArrowUp') { e.preventDefault(); moveSelection(-1, 0); }
      else if (key === 'ArrowDown') { e.preventDefault(); moveSelection(1, 0); }
    }
  }

  function bind() {
    boardEl.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.cell') : null;
      if (!btn) return;
      selectCell(Number(btn.dataset.i), false);
    });
    boardEl.addEventListener('focusin', function (e) {
      var btn = e.target.closest ? e.target.closest('.cell') : null;
      if (!btn) return;
      var i = Number(btn.dataset.i);
      if (state.selected !== i) { state.selected = i; paint(); }
    });
    padEl.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('button[data-digit]') : null;
      if (btn) placeDigit(Number(btn.dataset.digit));
    });
    document.getElementById('levels').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('button[data-level]') : null;
      if (btn) startGame(btn.dataset.level, makeSeed());
    });
    document.getElementById('new').addEventListener('click', function () { startGame(state.level, makeSeed()); });
    document.getElementById('hint').addEventListener('click', hint);
    document.getElementById('undo').addEventListener('click', undo);
    document.getElementById('erase').addEventListener('click', eraseSelected);
    noteBtn.addEventListener('click', toggleNoteMode);
    document.addEventListener('keydown', onKeyDown);
  }

  buildBoard();
  buildPad();
  bind();

  var params = new URLSearchParams(window.location.search);
  var initial = params.get('level');
  if (!LEVEL_NAMES[initial]) initial = 'easy';
  startGame(initial, makeSeed());

  setInterval(tick, 250);

  /* 只读调试口：自动化测试用，不参与游戏逻辑 */
  window.__sudoku = {
    state: state,
    startGame: startGame,
    paint: paint
  };
})();
