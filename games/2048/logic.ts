export type Direction = 'up' | 'down' | 'left' | 'right';
export type GridSize = 3 | 4 | 5;

export interface Tile {
  id: number;
  value: number;
  row: number;
  col: number;
  isNew?: boolean;
  mergedFrom?: [Tile, Tile];
}

export interface GameState {
  size: GridSize;
  tiles: Tile[];
  nextId: number;
  score: number;
  lastGain: number;
  moves: number;
  maxTile: number;
  won: boolean;
  wonAcknowledged: boolean;
  over: boolean;
}

export interface MoveResult {
  game: GameState;
  moved: boolean;
  mergedCount: number;
  highestMerge: number;
}

export interface HintSuggestion {
  direction: Direction;
  reason: string;
}

export const DIRECTIONS: Direction[] = ['up', 'left', 'right', 'down'];

const VECTOR: Record<Direction, { dr: number; dc: number }> = {
  up: { dr: -1, dc: 0 },
  down: { dr: 1, dc: 0 },
  left: { dr: 0, dc: -1 },
  right: { dr: 0, dc: 1 },
};

export const cloneTiles = (tiles: Tile[]): Tile[] =>
  tiles.map((tile) => ({
    id: tile.id,
    value: tile.value,
    row: tile.row,
    col: tile.col,
  }));

export const cloneGame = (game: GameState): GameState => ({
  ...game,
  tiles: cloneTiles(game.tiles),
});

export const buildGrid = (size: GridSize, tiles: Tile[]): (Tile | null)[][] => {
  const grid: (Tile | null)[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => null),
  );
  for (const tile of tiles) {
    if (tile.row >= 0 && tile.row < size && tile.col >= 0 && tile.col < size) {
      grid[tile.row][tile.col] = tile;
    }
  }
  return grid;
};

export const emptyCells = (size: GridSize, tiles: Tile[]): { row: number; col: number }[] => {
  const grid = buildGrid(size, tiles);
  const cells: { row: number; col: number }[] = [];
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (!grid[row][col]) cells.push({ row, col });
    }
  }
  return cells;
};

export const spawnTile = (
  game: GameState,
  random: () => number = Math.random,
): GameState => {
  const open = emptyCells(game.size, game.tiles);
  if (open.length === 0) return game;
  const pick = open[Math.floor(random() * open.length)];
  const value = random() < 0.9 ? 2 : 4;
  const tile: Tile = {
    id: game.nextId,
    value,
    row: pick.row,
    col: pick.col,
    isNew: true,
  };
  return {
    ...game,
    tiles: [...game.tiles, tile],
    nextId: game.nextId + 1,
    maxTile: Math.max(game.maxTile, value),
  };
};

export const createInitialGame = (
  size: GridSize = 4,
  random: () => number = Math.random,
): GameState => {
  let state: GameState = {
    size,
    tiles: [],
    nextId: 1,
    score: 0,
    lastGain: 0,
    moves: 0,
    maxTile: 0,
    won: false,
    wonAcknowledged: false,
    over: false,
  };
  state = spawnTile(state, random);
  state = spawnTile(state, random);
  return state;
};

export const fromMatrix = (matrix: number[][], score = 0, moves = 0): GameState => {
  const size = matrix.length as GridSize;
  const tiles: Tile[] = [];
  let nextId = 1;
  let maxTile = 0;
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const value = matrix[row][col];
      if (value > 0) {
        tiles.push({ id: nextId++, value, row, col });
        if (value > maxTile) maxTile = value;
      }
    }
  }
  const state: GameState = {
    size,
    tiles,
    nextId,
    score,
    lastGain: 0,
    moves,
    maxTile,
    won: maxTile >= 2048,
    wonAcknowledged: false,
    over: false,
  };
  state.over = !hasAnyLegalMove(state);
  return state;
};

export const toMatrix = (game: GameState): number[][] => {
  const matrix = Array.from({ length: game.size }, () => Array.from({ length: game.size }, () => 0));
  for (const tile of game.tiles) {
    matrix[tile.row][tile.col] = tile.value;
  }
  return matrix;
};

export const hasAnyLegalMove = (game: GameState): boolean => {
  const grid = buildGrid(game.size, game.tiles);
  for (let row = 0; row < game.size; row++) {
    for (let col = 0; col < game.size; col++) {
      const tile = grid[row][col];
      if (!tile) return true;
      if (row + 1 < game.size && grid[row + 1][col]?.value === tile.value) return true;
      if (col + 1 < game.size && grid[row][col + 1]?.value === tile.value) return true;
    }
  }
  return false;
};

const slideOnly = (
  game: GameState,
  direction: Direction,
): { nextState: GameState; moved: boolean; mergedCount: number; highestMerge: number } => {
  const size = game.size;
  const grid = buildGrid(size, game.tiles);
  const { dr, dc } = VECTOR[direction];

  const rows = Array.from({ length: size }, (_, i) => i);
  const cols = Array.from({ length: size }, (_, i) => i);
  if (dr === 1) rows.reverse();
  if (dc === 1) cols.reverse();

  const mergedFlags: boolean[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => false),
  );

  let nextId = game.nextId;
  let moved = false;
  let gain = 0;
  let mergedCount = 0;
  let highestMerge = 0;
  let maxTile = game.maxTile;

  for (const row of rows) {
    for (const col of cols) {
      const tile = grid[row][col];
      if (!tile) continue;

      let r = row;
      let c = col;
      let nr = r + dr;
      let nc = c + dc;
      while (nr >= 0 && nr < size && nc >= 0 && nc < size && !grid[nr][nc]) {
        r = nr;
        c = nc;
        nr += dr;
        nc += dc;
      }

      const target =
        nr >= 0 && nr < size && nc >= 0 && nc < size ? grid[nr][nc] : null;

      if (target && target.value === tile.value && !mergedFlags[nr][nc]) {
        const mergedValue = tile.value * 2;
        const mergedTile: Tile = {
          id: nextId++,
          value: mergedValue,
          row: nr,
          col: nc,
          mergedFrom: [
            { id: target.id, value: target.value, row: nr, col: nc },
            { id: tile.id, value: tile.value, row: nr, col: nc },
          ],
        };
        grid[row][col] = null;
        grid[nr][nc] = mergedTile;
        mergedFlags[nr][nc] = true;
        moved = true;
        gain += mergedValue;
        mergedCount += 1;
        if (mergedValue > highestMerge) highestMerge = mergedValue;
        if (mergedValue > maxTile) maxTile = mergedValue;
      } else if (r !== row || c !== col) {
        grid[row][col] = null;
        grid[r][c] = { id: tile.id, value: tile.value, row: r, col: c };
        moved = true;
      } else {
        grid[row][col] = { id: tile.id, value: tile.value, row, col };
      }
    }
  }

  const nextTiles: Tile[] = [];
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const tile = grid[row][col];
      if (tile) nextTiles.push(tile);
    }
  }

  const nextState: GameState = {
    size,
    tiles: nextTiles,
    nextId,
    score: game.score + gain,
    lastGain: gain,
    moves: moved ? game.moves + 1 : game.moves,
    maxTile,
    won: game.won || maxTile >= 2048,
    wonAcknowledged: game.wonAcknowledged,
    over: game.over,
  };

  return { nextState, moved, mergedCount, highestMerge };
};

export const applyMove = (
  game: GameState,
  direction: Direction,
  random: () => number = Math.random,
): MoveResult => {
  if (game.over) {
    return { game, moved: false, mergedCount: 0, highestMerge: 0 };
  }
  const { nextState, moved, mergedCount, highestMerge } = slideOnly(game, direction);
  if (!moved) {
    return { game, moved: false, mergedCount: 0, highestMerge: 0 };
  }

  const withSpawn = spawnTile(nextState, random);
  withSpawn.over = !hasAnyLegalMove(withSpawn);
  return {
    game: withSpawn,
    moved: true,
    mergedCount,
    highestMerge,
  };
};

// Heuristic evaluation for expectimax hint advisor
const evaluateGrid = (game: GameState): number => {
  const size = game.size;
  const grid = buildGrid(size, game.tiles);

  let empty = 0;
  let smoothness = 0;
  let maxVal = 0;
  let maxCornerBonus = 0;

  // Check monotonicity along rows and columns + snake corner gradient
  const corners = [
    [0, 0],
    [0, size - 1],
    [size - 1, 0],
    [size - 1, size - 1],
  ];

  const logGrid: number[][] = Array.from({ length: size }, (_, r) =>
    Array.from({ length: size }, (_, c) => {
      const t = grid[r][c];
      if (!t) {
        empty += 1;
        return 0;
      }
      if (t.value > maxVal) maxVal = t.value;
      return Math.log2(t.value);
    }),
  );

  for (const [cr, cc] of corners) {
    if (grid[cr][cc]?.value === maxVal && maxVal > 0) {
      maxCornerBonus = Math.log2(maxVal) * 1.4;
      break;
    }
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const val = logGrid[r][c];
      if (val === 0) continue;
      if (c + 1 < size && logGrid[r][c + 1] > 0) {
        smoothness -= Math.abs(val - logGrid[r][c + 1]);
      }
      if (r + 1 < size && logGrid[r + 1][c] > 0) {
        smoothness -= Math.abs(val - logGrid[r + 1][c]);
      }
    }
  }

  // Row and column monotonicity (pick stronger direction on each axis)
  let monoLeft = 0;
  let monoRight = 0;
  let monoUp = 0;
  let monoDown = 0;

  for (let r = 0; r < size; r++) {
    for (let c = 0; c + 1 < size; c++) {
      const cur = logGrid[r][c];
      const nxt = logGrid[r][c + 1];
      if (cur > nxt) monoLeft += nxt - cur;
      else monoRight += cur - nxt;
    }
  }
  for (let c = 0; c < size; c++) {
    for (let r = 0; r + 1 < size; r++) {
      const cur = logGrid[r][c];
      const nxt = logGrid[r + 1][c];
      if (cur > nxt) monoUp += nxt - cur;
      else monoDown += cur - nxt;
    }
  }

  const monotonicity = Math.max(monoLeft, monoRight) + Math.max(monoUp, monoDown);
  return empty * 2.7 + monotonicity * 1.15 + smoothness * 0.25 + maxCornerBonus + game.score * 0.002;
};

const expectimax = (game: GameState, depth: number, playerTurn: boolean): number => {
  if (depth <= 0) return evaluateGrid(game);

  if (playerTurn) {
    let best = -Infinity;
    let movedAny = false;
    for (const dir of DIRECTIONS) {
      const { nextState, moved } = slideOnly(game, dir);
      if (!moved) continue;
      movedAny = true;
      const val = expectimax(nextState, depth - 1, false);
      if (val > best) best = val;
    }
    return movedAny ? best : -10_000;
  }

  const open = emptyCells(game.size, game.tiles);
  if (open.length === 0) return evaluateGrid(game);

  // Sample up to 6 open cells when board is spacious to keep hint calculation < 8ms
  const step = open.length > 6 ? Math.ceil(open.length / 6) : 1;
  let total = 0;
  let weightSum = 0;

  for (let idx = 0; idx < open.length; idx += step) {
    const cell = open[idx];
    const withTwo: GameState = {
      ...game,
      tiles: [...game.tiles, { id: game.nextId, value: 2, row: cell.row, col: cell.col }],
      nextId: game.nextId + 1,
    };
    total += 0.9 * expectimax(withTwo, depth - 1, true);
    weightSum += 0.9;

    if (open.length <= 4) {
      const withFour: GameState = {
        ...game,
        tiles: [...game.tiles, { id: game.nextId, value: 4, row: cell.row, col: cell.col }],
        nextId: game.nextId + 1,
      };
      total += 0.1 * expectimax(withFour, depth - 1, true);
      weightSum += 0.1;
    }
  }

  return weightSum > 0 ? total / weightSum : evaluateGrid(game);
};

export const findBestMove = (game: GameState): HintSuggestion | null => {
  if (game.over) return null;

  let bestDir: Direction | null = null;
  let bestScore = -Infinity;
  let bestMerged = 0;
  let bestHighest = 0;

  for (const direction of DIRECTIONS) {
    const { nextState, moved, mergedCount, highestMerge } = slideOnly(game, direction);
    if (!moved) continue;
    const score = expectimax(nextState, 3, false);
    if (score > bestScore) {
      bestScore = score;
      bestDir = direction;
      bestMerged = mergedCount;
      bestHighest = highestMerge;
    }
  }

  if (!bestDir) return null;

  const dirLabel = bestDir.toUpperCase();
  if (bestMerged > 0) {
    const plural = bestMerged === 1 ? 'merge' : `${bestMerged} merges`;
    return {
      direction: bestDir,
      reason: `Slide ${dirLabel} (${plural}, builds ${bestHighest})`,
    };
  }
  return {
    direction: bestDir,
    reason: `Slide ${dirLabel} to keep tiles organized`,
  };
};

export const isValidSavedState = (value: unknown): value is GameState => {
  if (typeof value !== 'object' || value === null) return false;
  const game = value as Partial<GameState>;
  if (game.size !== 3 && game.size !== 4 && game.size !== 5) return false;
  if (!Array.isArray(game.tiles)) return false;
  if (!Number.isInteger(game.nextId) || (game.nextId ?? 0) < 1) return false;
  if (typeof game.score !== 'number' || !Number.isFinite(game.score) || game.score < 0) return false;
  if (!Number.isInteger(game.moves) || (game.moves ?? -1) < 0) return false;

  const occupied = new Set<string>();
  for (const tile of game.tiles) {
    if (typeof tile !== 'object' || tile === null) return false;
    if (!Number.isInteger(tile.id) || !Number.isInteger(tile.value) || tile.value < 2) return false;
    if (!Number.isInteger(tile.row) || tile.row < 0 || tile.row >= game.size) return false;
    if (!Number.isInteger(tile.col) || tile.col < 0 || tile.col >= game.size) return false;
    const key = `${tile.row},${tile.col}`;
    if (occupied.has(key)) return false;
    occupied.add(key);
  }
  return true;
};
