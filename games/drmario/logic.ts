/**
 * Pure Dr. Mario mechanics shared by the game UI and the hint engine.
 * Mirrors the component's simplified rules: single-color two-cell capsules,
 * runs of 4+ clear, and full-column gravity (viruses fall too).
 */

export const COLS = 8;
export const ROWS = 12;

export type Cell = { color: number; virus: boolean } | null;

export interface CapsulePiece {
  x: number;
  y: number;
  color: number;
  rot: 0 | 1;
}

export const pieceCellsOf = (p: CapsulePiece): [number, number][] =>
  p.rot === 0 ? [[p.x, p.y], [p.x + 1, p.y]] : [[p.x, p.y], [p.x, p.y + 1]];

export const collidesPiece = (grid: Cell[][], p: CapsulePiece): boolean => {
  for (const [cx, cy] of pieceCellsOf(p)) {
    if (cx < 0 || cx >= COLS || cy >= ROWS) return true;
    if (cy >= 0 && grid[cy][cx]) return true;
  }
  return false;
};

/** Drop the piece straight down until grounded. Returns null when it cannot rest visibly. */
export const dropToRest = (grid: Cell[][], piece: CapsulePiece): CapsulePiece | null => {
  let rest: CapsulePiece = { ...piece, y: -2 };
  // Start above the board and descend while possible
  while (!collidesPiece(grid, { ...rest, y: rest.y + 1 })) {
    rest = { ...rest, y: rest.y + 1 };
    if (rest.y > ROWS) break;
  }
  return rest;
};

export interface ResolveResult {
  grid: Cell[][];
  clearedCells: number;
  virusesCleared: number;
}

/**
 * Lock the capsule into a copy of the grid, clear runs of 4+, and apply
 * column gravity — a single pass, exactly mirroring the game's resolveMatches.
 */
export const lockAndResolve = (grid: Cell[][], piece: CapsulePiece): ResolveResult => {
  const next: Cell[][] = grid.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
  for (const [cx, cy] of pieceCellsOf(piece)) {
    if (cy >= 0 && cy < ROWS && cx >= 0 && cx < COLS) {
      next[cy][cx] = { color: piece.color, virus: false };
    }
  }

  const kill = new Set<string>();
  for (let r = 0; r < ROWS; r++) {
    let runStart = 0;
    for (let c = 1; c <= COLS; c++) {
      const same = c < COLS && next[r][c] && next[r][runStart] &&
        next[r][c]!.color === next[r][runStart]!.color;
      if (!same) {
        if (c - runStart >= 4) {
          for (let k = runStart; k < c; k++) kill.add(`${r},${k}`);
        }
        runStart = c;
      }
    }
  }
  for (let c = 0; c < COLS; c++) {
    let runStart = 0;
    for (let r = 1; r <= ROWS; r++) {
      const same = r < ROWS && next[r][c] && next[runStart][c] &&
        next[r][c]!.color === next[runStart][c]!.color;
      if (!same) {
        if (r - runStart >= 4) {
          for (let k = runStart; k < r; k++) kill.add(`${k},${c}`);
        }
        runStart = r;
      }
    }
  }

  let virusesCleared = 0;
  for (const key of kill) {
    const [r, c] = key.split(',').map(Number);
    const cell = next[r][c];
    if (!cell) continue;
    if (cell.virus) virusesCleared++;
    next[r][c] = null;
  }

  if (kill.size > 0) {
    for (let c = 0; c < COLS; c++) {
      let write = ROWS - 1;
      for (let r = ROWS - 1; r >= 0; r--) {
        if (next[r][c]) {
          next[write][c] = next[r][c];
          if (write !== r) next[r][c] = null;
          write--;
        }
      }
      for (let r = write; r >= 0; r--) next[r][c] = null;
    }
  }

  return { grid: next, clearedCells: kill.size, virusesCleared };
};

export interface DrMarioHint {
  rot: 0 | 1;
  x: number;
  y: number;
  cells: [number, number][];
  virusesCleared: number;
  clearedCells: number;
  score: number;
}

const countHoles = (grid: Cell[][]): number => {
  let holes = 0;
  for (let c = 0; c < COLS; c++) {
    let seenFilled = false;
    for (let r = 0; r < ROWS; r++) {
      if (grid[r][c]) seenFilled = true;
      else if (seenFilled) holes++;
    }
  }
  return holes;
};

const aggregateHeight = (grid: Cell[][]): number => {
  let sum = 0;
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r < ROWS; r++) {
      if (grid[r][c]) {
        sum += ROWS - r;
        break;
      }
    }
  }
  return sum;
};

/** Count same-color orthogonal adjacencies involving the placed cells — they build toward matches. */
const colorAdjacency = (grid: Cell[][], cells: [number, number][], color: number): number => {
  let adj = 0;
  const owned = new Set(cells.map(([x, y]) => `${x},${y}`));
  for (const [x, y] of cells) {
    if (y < 0) continue;
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) continue;
      if (owned.has(`${nx},${ny}`)) continue; // the capsule's own other half
      const neighbor = grid[ny][nx];
      if (neighbor && neighbor.color === color) adj++;
    }
  }
  return adj;
};

/** Count exact-3 same-color runs with an open end that include a placed cell — future match setups. */
const countSetups = (grid: Cell[][], cells: [number, number][]): number => {
  const owned = new Set(cells.map(([x, y]) => `${x},${y}`));
  let setups = 0;

  const scanLine = (line: (Cell | null)[], coords: [number, number][]) => {
    let runStart = 0;
    for (let i = 1; i <= line.length; i++) {
      const same = i < line.length && line[i] && line[runStart] &&
        line[i]!.color === line[runStart]!.color;
      if (!same) {
        const len = i - runStart;
        if (len === 3) {
          const involvesPiece = coords
            .slice(runStart, i)
            .some(([x, y]) => owned.has(`${x},${y}`));
          if (involvesPiece) {
            const before = runStart - 1;
            const after = i;
            const openBefore = before >= 0 && !line[before];
            const openAfter = after < line.length && !line[after];
            if (openBefore || openAfter) setups++;
          }
        }
        runStart = i;
      }
    }
  };

  for (let r = 0; r < ROWS; r++) {
    scanLine(grid[r], Array.from({ length: COLS }, (_, c) => [c, r] as [number, number]));
  }
  for (let c = 0; c < COLS; c++) {
    scanLine(
      Array.from({ length: ROWS }, (_, r) => grid[r][c]),
      Array.from({ length: ROWS }, (_, r) => [c, r] as [number, number]),
    );
  }
  return setups;
};

/**
 * Evaluate every reachable capsule placement (2 rotations × columns) and
 * return the highest-scoring one. Virus clears dominate; otherwise prefer
 * low, hole-free, same-color-connecting placements. Null when every
 * placement tops out.
 */
export const findBestCapsulePlacement = (
  grid: Cell[][],
  piece: CapsulePiece,
): DrMarioHint | null => {
  let best: DrMarioHint | null = null;

  for (const rot of [0, 1] as const) {
    for (let x = -1; x < COLS; x++) {
      const candidate: CapsulePiece = { x, y: -2, color: piece.color, rot };
      if (collidesPiece(grid, candidate)) continue;
      const rest = dropToRest(grid, candidate);
      if (!rest) continue;
      const cells = pieceCellsOf(rest);
      // Both halves must rest inside the visible bottle, otherwise it's a topout
      if (cells.some(([, cy]) => cy < 0)) continue;

      const resolved = lockAndResolve(grid, rest);
      const adjacency = colorAdjacency(grid, cells, piece.color);
      const setups = countSetups(resolved.grid, cells);
      const nonVirusCleared = resolved.clearedCells - resolved.virusesCleared;

      const score =
        resolved.virusesCleared * 150 +
        nonVirusCleared * 18 +
        setups * 14 +
        adjacency * 3 -
        aggregateHeight(resolved.grid) * 5 -
        countHoles(resolved.grid) * 30 -
        // prefer lower resting positions slightly less than clean boards
        (ROWS - rest.y) * 1.5;

      if (!best || score > best.score) {
        best = {
          rot,
          x: rest.x,
          y: rest.y,
          cells,
          virusesCleared: resolved.virusesCleared,
          clearedCells: resolved.clearedCells,
          score,
        };
      }
    }
  }

  return best;
};

/** Human-readable directive for reaching the hinted placement. */
export const describeDrMarioHint = (
  hint: DrMarioHint,
  currentRot: 0 | 1,
  currentX: number,
): string => {
  const parts: string[] = [];
  if (hint.rot !== currentRot) parts.push('ROTATE');
  const dx = hint.x - currentX;
  if (dx < 0) parts.push(`LEFT ×${-dx}`);
  else if (dx > 0) parts.push(`RIGHT ×${dx}`);
  const suffix = hint.virusesCleared > 0
    ? ` — CLEARS ${hint.virusesCleared} VIRUS${hint.virusesCleared > 1 ? 'ES' : ''}!`
    : hint.clearedCells > 0
      ? ' — CLEARS A MATCH!'
      : '';
  if (parts.length === 0) return `DROP HERE${suffix}`;
  return `${parts.join(' · ')} · DROP${suffix}`;
};
