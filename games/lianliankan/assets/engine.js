(() => {
  'use strict';

  // 只检查水平或竖直线段的内部。越出棋盘一格的外圈也可通行。
  function clear(board, a, b) {
    const dr = Math.sign(b.r - a.r);
    const dc = Math.sign(b.c - a.c);
    for (let r = a.r + dr, c = a.c + dc; r !== b.r || c !== b.c; r += dr, c += dc) {
      if (board[r]?.[c] != null) return false;
    }
    return true;
  }

  function route(board, a, b) {
    const empty = p => board[p.r]?.[p.c] == null;
    if ((a.r === b.r || a.c === b.c) && clear(board, a, b)) return [a, b];
    for (const p of [{ r: a.r, c: b.c }, { r: b.r, c: a.c }]) {
      if (empty(p) && clear(board, a, p) && clear(board, p, b)) return [a, p, b];
    }

    // 两折时，中间线段必在某一行或某一列。取可行路线中最短的一条。
    let best = null;
    let distance = Infinity;
    function consider(p, q) {
      if (!empty(p) || !empty(q)) return;
      const length = Math.abs(a.r - p.r) + Math.abs(a.c - p.c)
        + Math.abs(p.r - q.r) + Math.abs(p.c - q.c)
        + Math.abs(q.r - b.r) + Math.abs(q.c - b.c);
      if (length < distance && clear(board, a, p) && clear(board, p, q) && clear(board, q, b)) {
        best = [a, p, q, b];
        distance = length;
      }
    }
    if (a.c !== b.c) {
      for (let r = -1; r <= board.length; r++) consider({ r, c: a.c }, { r, c: b.c });
    }
    if (a.r !== b.r) {
      for (let c = -1; c <= board[0].length; c++) consider({ r: a.r, c }, { r: b.r, c });
    }
    return best;
  }

  function findPath(board, a, b) {
    const tile = board[a.r]?.[a.c];
    if (tile == null || tile !== board[b.r]?.[b.c] || (a.r === b.r && a.c === b.c)) return null;
    return route(board, a, b);
  }

  function findMove(board) {
    const seen = new Map();
    for (let r = 0; r < board.length; r++) {
      for (let c = 0; c < board[r].length; c++) {
        const id = board[r][c];
        if (id === null) continue;
        const b = { r, c };
        if (!seen.has(id)) seen.set(id, []);
        for (const a of seen.get(id)) {
          const path = route(board, a, b);
          if (path) return { a, b, path };
        }
        seen.get(id).push(b);
      }
    }
    return null;
  }

  function randomize(list) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
  }

  function shuffle(board) {
    const slots = [];
    const pairs = [];
    const pending = new Set();
    board.forEach((row, r) => row.forEach((id, c) => {
      if (id === null) return;
      slots.push({ r, c });
      if (pending.delete(id)) pairs.push(id);
      else pending.add(id);
    }));
    if (pending.size) throw new Error('每种图案必须成对出现');

    // 先模拟逐对清空，再将同一图案放回这对位置，保留一条完整解法。
    const remaining = board.map(row => row.slice());
    const result = board.map(row => row.slice());
    randomize(pairs);
    for (const id of pairs) {
      randomize(slots);
      const a = slots.pop();
      // 至少曼哈顿距离最近的一格与 a 直连或一折可达。
      const index = slots.findIndex(p => route(remaining, a, p));
      const [b] = slots.splice(index, 1);
      remaining[a.r][a.c] = remaining[b.r][b.c] = null;
      result[a.r][a.c] = result[b.r][b.c] = id;
    }
    return result;
  }

  function createBoard(rows, cols, kinds) {
    if (![rows, cols, kinds].every(n => Number.isInteger(n) && n > 0) || (rows * cols) % 2) {
      throw new RangeError('棋盘格数须为偶数，行数、列数与图案数须为正整数');
    }
    return shuffle(Array.from({ length: rows }, (_, r) =>
      Array.from({ length: cols }, (_, c) => Math.floor((r * cols + c) / 2) % kinds)));
  }

  const engine = { createBoard, findPath, findMove, shuffle };
  if (typeof module !== 'undefined' && module.exports) module.exports = engine;
  else globalThis.LinkEngine = engine;
})();
