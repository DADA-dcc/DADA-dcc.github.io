// 相同题号使用相同的洗牌顺序。所有搜索状态都只属于本局。
function generateSudoku(seed, difficulty) {
  function shuffle(items) {
    for (let i = items.length - 1; i > 0; i--) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const j = Math.floor(seed / 4294967296 * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  }

  const puzzle = Array(81).fill(0);
  const cells = puzzle.map((_, i) => i);
  const rows = cells.map(i => Math.floor(i / 9));
  const cols = cells.map(i => i % 9);
  const boxes = cells.map(i => Math.floor(i / 27) * 3 + Math.floor(cols[i] / 3));
  const rowMask = Array(9).fill(0);
  const colMask = Array(9).fill(0);
  const boxMask = Array(9).fill(0);

  function setCell(i, digit) {
    // 只在空格与合法数字之间切换，对应的占用位也随之翻转。
    const bit = 1 << (digit || puzzle[i]);
    rowMask[rows[i]] ^= bit;
    colMask[cols[i]] ^= bit;
    boxMask[boxes[i]] ^= bit;
    puzzle[i] = digit;
  }

  // 优先搜索候选数最少的格子。生成终盘时保留首解，挖空时找到两解即回溯。
  function search(building) {
    let index = -1;
    let candidates;
    let min = 10;
    for (const i of cells) {
      if (puzzle[i]) continue;
      const mask = 0x3fe & ~(rowMask[rows[i]] | colMask[cols[i]] | boxMask[boxes[i]]);
      if (!mask) return 0;
      let count = 0;
      for (let bits = mask; bits; bits &= bits - 1) count++;
      if (count < min) {
        index = i;
        candidates = mask;
        min = count;
        if (min === 1) break;
      }
    }
    if (index === -1) return 1;
    // 简单题要求每一步都能找到只有一个候选数的格子。
    if (!building && difficulty === 'easy' && min > 1) return 0;
    const digits = [];
    for (let d = 1; d <= 9; d++) {
      if (candidates & (1 << d)) digits.push(d);
    }
    if (building) shuffle(digits);
    let solutions = 0;
    for (const digit of digits) {
      setCell(index, digit);
      solutions += search(building);
      if (building && solutions) return 1;
      setCell(index, 0);
      if (solutions >= 2) break;
    }
    return solutions;
  }

  search(true);
  const solution = puzzle.slice();
  const target = { easy: 44, medium: 34, hard: 27 }[difficulty];
  let clues = 81;
  for (const i of shuffle(cells.slice())) {
    setCell(i, 0);
    if (search(false) !== 1) setCell(i, solution[i]);
    else if (--clues === target) break;
  }
  return { puzzle, solution };
}
