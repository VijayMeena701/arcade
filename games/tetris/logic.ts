/**
 * Pure Tetris mechanics shared by the game UI and the hint engine.
 * The hint engine uses Dellacherie board evaluation — the classic
 * feature-weighted heuristic for one-piece lookahead placement.
 */

export const COLS = 10;
export const ROWS = 20;

export const SHAPES: Record<string, number[][]> = {
  I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
  O: [[1, 1], [1, 1]],
  T: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
  S: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
  Z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
  J: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
  L: [[0, 0, 1], [1, 1, 1], [0, 0, 0]],
};

export const rotateCW = (m: number[][]): number[][] =>
  m[0].map((_, i) => m.map((row) => row[i]).reverse());

export const matOf = (t: string, rot: number): number[][] => {
  let m = SHAPES[t];
  for (let i = 0; i < ((rot % 4) + 4) % 4; i++) m = rotateCW(m);
  return m;
};

/** True when the matrix at (px, py) collides with walls, floor, or settled cells. */
export const collides = (
  grid: Uint8Array,
  mat: number[][],
  px: number,
  py: number,
): boolean => {
  for (let r = 0; r < mat.length; r++) {
    for (let c = 0; c < mat[r].length; c++) {
      if (!mat[r][c]) continue;
      const nx = px + c;
      const ny = py + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && grid[ny * COLS + nx]) return true;
    }
  }
  return false;
};

/** Occupied cells of a matrix placed at (px, py), skipping cells above the board. */
export const pieceCells = (
  mat: number[][],
  px: number,
  py: number,
): { x: number; y: number }[] => {
  const cells: { x: number; y: number }[] = [];
  for (let r = 0; r < mat.length; r++) {
    for (let c = 0; c < mat[r].length; c++) {
      if (mat[r][c]) cells.push({ x: px + c, y: py + r });
    }
  }
  return cells;
};

export interface TetrisHint {
  /** Absolute rotation index 0-3. */
  rot: number;
  /** Matrix x origin of the placement. */
  x: number;
  /** Matrix y origin where the piece comes to rest. */
  y: number;
  /** Occupied cells at rest (within the board). */
  cells: { x: number; y: number }[];
  /** Lines this placement clears. */
  linesCleared: number;
  /** Evaluation score (higher is better). */
  score: number;
}

interface EvalFeatures {
  landingHeight: number;
  erodedCells: number;
  rowTransitions: number;
  colTransitions: number;
  holes: number;
  wellDepth: number;
}

/** Dellacherie weights — tuned for long survival on a 10-wide board. */
const W = {
  landingHeight: -4.500158825082766,
  erodedCells: 3.4181268101392694,
  rowTransitions: -3.2178882868487753,
  colTransitions: -9.348695305445199,
  holes: -7.899265427351535,
  wellDepth: -3.3855972247263626,
};

const columnHeights = (grid: Uint8Array): number[] => {
  const heights = Array(COLS).fill(0);
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r < ROWS; r++) {
      if (grid[r * COLS + c]) {
        heights[c] = ROWS - r;
        break;
      }
    }
  }
  return heights;
};

const countHoles = (grid: Uint8Array): number => {
  let holes = 0;
  for (let c = 0; c < COLS; c++) {
    let seenFilled = false;
    for (let r = 0; r < ROWS; r++) {
      const filled = grid[r * COLS + c] !== 0;
      if (filled) seenFilled = true;
      else if (seenFilled) holes++;
    }
  }
  return holes;
};

const countRowTransitions = (grid: Uint8Array): number => {
  let transitions = 0;
  for (let r = 0; r < ROWS; r++) {
    let prev = 1; // left wall counts as filled
    for (let c = 0; c < COLS; c++) {
      const filled = grid[r * COLS + c] ? 1 : 0;
      if (filled !== prev) transitions++;
      prev = filled;
    }
    if (prev === 0) transitions++; // right wall
  }
  return transitions;
};

const countColTransitions = (grid: Uint8Array): number => {
  let transitions = 0;
  for (let c = 0; c < COLS; c++) {
    let prev = 1; // ceiling counts as filled
    for (let r = 0; r < ROWS; r++) {
      const filled = grid[r * COLS + c] ? 1 : 0;
      if (filled !== prev) transitions++;
      prev = filled;
    }
    if (prev === 0) transitions++; // floor
  }
  return transitions;
};

/** Sum of triangular well depths — deep single-cell wells are superlinearly bad. */
const measureWells = (heights: number[]): number => {
  let sum = 0;
  for (let c = 0; c < COLS; c++) {
    const left = c === 0 ? ROWS + 1 : heights[c - 1];
    const right = c === COLS - 1 ? ROWS + 1 : heights[c + 1];
    const depth = Math.max(0, Math.min(left, right) - heights[c]);
    sum += (depth * (depth + 1)) / 2;
  }
  return sum;
};

const evaluate = (grid: Uint8Array, features: EvalFeatures): number =>
  W.landingHeight * features.landingHeight +
  W.erodedCells * features.erodedCells +
  W.rowTransitions * features.rowTransitions +
  W.colTransitions * features.colTransitions +
  W.holes * features.holes +
  W.wellDepth * features.wellDepth;

/**
 * Lock a matrix into a copy of the grid and clear full rows,
 * mirroring the game's merge + compaction exactly.
 */
export const lockAndClear = (
  grid: Uint8Array,
  cells: { x: number; y: number }[],
): { grid: Uint8Array; linesCleared: number; pieceCellsCleared: number } => {
  const next = new Uint8Array(grid);
  const cellKeys = new Set<string>();
  for (const { x, y } of cells) {
    if (y >= 0 && y < ROWS && x >= 0 && x < COLS) {
      next[y * COLS + x] = 1;
      cellKeys.add(`${x},${y}`);
    }
  }

  let linesCleared = 0;
  let pieceCellsCleared = 0;
  const clearedRows: number[] = [];
  for (let r = 0; r < ROWS; r++) {
    let full = true;
    for (let c = 0; c < COLS; c++) {
      if (!next[r * COLS + c]) {
        full = false;
        break;
      }
    }
    if (full) {
      linesCleared++;
      clearedRows.push(r);
    }
  }

  if (linesCleared > 0) {
    for (const r of clearedRows) {
      for (let c = 0; c < COLS; c++) {
        if (cellKeys.has(`${c},${r}`)) pieceCellsCleared++;
      }
    }
    let write = ROWS - 1;
    for (let r = ROWS - 1; r >= 0; r--) {
      if (clearedRows.includes(r)) continue;
      if (write !== r) {
        next.copyWithin(write * COLS, r * COLS, r * COLS + COLS);
      }
      write--;
    }
    for (let r = 0; r <= write; r++) {
      next.fill(0, r * COLS, r * COLS + COLS);
    }
  }

  return { grid: next, linesCleared, pieceCellsCleared };
};

/**
 * Evaluate every reachable hard-drop placement of the given piece type
 * (all rotations × columns) and return the highest-scoring one.
 * Returns null when no placement fits (board topped out).
 */
export const findBestTetrisPlacement = (
  grid: Uint8Array,
  type: string,
): TetrisHint | null => {
  if (!SHAPES[type]) return null;
  let best: TetrisHint | null = null;

  for (let rot = 0; rot < 4; rot++) {
    const mat = matOf(type, rot);
    const minX = -mat[0].length + 1;
    for (let x = minX; x < COLS; x++) {
      // Drop from fully above the board (always collision-free) until grounded.
      let y = -mat.length;
      let guard = 0;
      while (!collides(grid, mat, x, y + 1)) {
        y++;
        if (++guard > ROWS + mat.length + 2) break;
      }

      const cells = pieceCells(mat, x, y);
      const visibleCells = cells.filter((cell) => cell.y >= 0);
      if (visibleCells.length === 0) continue; // rests entirely above the board — impossible lock

      const locked = lockAndClear(grid, visibleCells);
      const meanY = visibleCells.reduce((sum, cell) => sum + cell.y, 0) / Math.max(1, visibleCells.length);
      const features: EvalFeatures = {
        landingHeight: ROWS - meanY,
        erodedCells: locked.linesCleared * locked.pieceCellsCleared,
        rowTransitions: countRowTransitions(locked.grid),
        colTransitions: countColTransitions(locked.grid),
        holes: countHoles(locked.grid),
        wellDepth: measureWells(columnHeights(locked.grid)),
      };
      let score = evaluate(locked.grid, features);
      // Strongly prefer placements that stay inside the visible board.
      score -= (cells.length - visibleCells.length) * 80;

      if (!best || score > best.score) {
        best = { rot, x, y, cells: visibleCells, linesCleared: locked.linesCleared, score };
      }
    }
  }

  return best;
};

/**
 * Human-readable directive for reaching the hinted placement from the
 * piece's current rotation/x — approximate because wall kicks can shift x.
 */
export const describeTetrisHint = (
  hint: TetrisHint,
  currentRot: number,
  currentX: number,
): string => {
  const cwTurns = ((hint.rot - currentRot) % 4 + 4) % 4;
  const parts: string[] = [];
  if (cwTurns === 1) parts.push('ROTATE ×1');
  else if (cwTurns === 2) parts.push('ROTATE ×2');
  else if (cwTurns === 3) parts.push('ROTATE ×3');
  const dx = hint.x - currentX;
  if (dx < 0) parts.push(`LEFT ×${-dx}`);
  else if (dx > 0) parts.push(`RIGHT ×${dx}`);
  if (parts.length === 0) return 'DROP HERE';
  return `${parts.join(' · ')} · DROP`;
};
