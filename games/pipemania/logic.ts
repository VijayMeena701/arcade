export type Dir = 'N' | 'E' | 'S' | 'W';
export type PipeKind = 'horiz' | 'vert' | 'ne' | 'nw' | 'sw' | 'se' | 'cross';
export type CellKind = 'empty' | 'start' | 'end' | 'wall' | 'pipe';

export interface Cell {
  kind: CellKind;
  pipe?: PipeKind;
  startDir?: Dir;
  endDir?: Dir;
  /** Which axes already have ooze (straight/elbow uses 'main'; cross uses 'h' and 'v'). */
  filledMain?: boolean;
  filledH?: boolean;
  filledV?: boolean;
  /** Entry & exit directions for rendering active fill smoothly. */
  entryDir?: Dir;
  exitDir?: Dir;
  /** Second axis entry/exit for a crossed '+' pipe. */
  entryDir2?: Dir;
  exitDir2?: Dir;
  blastFlash?: number;
}

export interface FlowHead {
  row: number;
  col: number;
  entryDir: Dir;
  exitDir: Dir;
  progress: number; // 0..1
  axis: 'main' | 'h' | 'v';
}

export type PipeEventKind = 'place' | 'replace' | 'flow' | 'cross' | 'bonus' | 'clear' | 'spill';

export interface PipeManiaState {
  rows: number;
  cols: number;
  grid: Cell[][];
  queue: PipeKind[];
  level: number;
  score: number;
  flowCount: number;
  targetLength: number;
  graceTimer: number;
  graceTotal: number;
  flowSpeed: number; // cells per second
  fastForward: boolean;
  activeFlow: FlowHead | null;
  levelCleared: boolean;
  over: boolean;
  spillAt: { row: number; col: number } | null;
  cursor: { row: number; col: number };
  banner: string;
  events: PipeEventKind[];
}

export const GRID_ROWS = 7;
export const GRID_COLS = 9;
export const QUEUE_SIZE = 5;

export const DIR_OFFSET: Record<Dir, { dr: number; dc: number }> = {
  N: { dr: -1, dc: 0 },
  E: { dr: 0, dc: 1 },
  S: { dr: 1, dc: 0 },
  W: { dr: 0, dc: -1 },
};

export const OPPOSITE_DIR: Record<Dir, Dir> = {
  N: 'S',
  S: 'N',
  E: 'W',
  W: 'E',
};

const PIPE_PORTS: Record<PipeKind, Dir[]> = {
  horiz: ['W', 'E'],
  vert: ['N', 'S'],
  ne: ['N', 'E'],
  nw: ['N', 'W'],
  sw: ['S', 'W'],
  se: ['S', 'E'],
  cross: ['N', 'E', 'S', 'W'],
};

// Weighted bag so straight/corner pieces appear naturally and cross pieces stay tactical
const PIPE_WEIGHTED_POOL: PipeKind[] = [
  'horiz', 'horiz', 'horiz',
  'vert', 'vert', 'vert',
  'ne', 'ne', 'nw', 'nw', 'sw', 'sw', 'se', 'se',
  'cross', 'cross',
];

export const randomPipe = (random: () => number = Math.random): PipeKind =>
  PIPE_WEIGHTED_POOL[Math.floor(random() * PIPE_WEIGHTED_POOL.length)];

export const getExitDir = (pipe: PipeKind, entryDir: Dir): Dir | null => {
  if (pipe === 'cross') {
    if (entryDir === 'W') return 'E';
    if (entryDir === 'E') return 'W';
    if (entryDir === 'N') return 'S';
    if (entryDir === 'S') return 'N';
    return null;
  }
  const ports = PIPE_PORTS[pipe];
  if (ports[0] === entryDir) return ports[1];
  if (ports[1] === entryDir) return ports[0];
  return null;
};

export const isCellFilled = (cell: Cell): boolean =>
  Boolean(cell.filledMain || cell.filledH || cell.filledV);

export const canPlaceAt = (state: PipeManiaState, row: number, col: number): boolean => {
  if (row < 0 || row >= state.rows || col < 0 || col >= state.cols) return false;
  const cell = state.grid[row][col];
  if (cell.kind === 'empty') return true;
  if (cell.kind === 'pipe' && !isCellFilled(cell)) return true;
  return false;
};

export const placePipe = (
  state: PipeManiaState,
  row: number,
  col: number,
  random: () => number = Math.random,
): boolean => {
  if (state.over || state.levelCleared) return false;
  if (!canPlaceAt(state, row, col)) return false;

  const nextPipe = state.queue[0];
  if (!nextPipe) return false;

  const cell = state.grid[row][col];
  const wasReplaced = cell.kind === 'pipe';

  state.grid[row][col] = {
    kind: 'pipe',
    pipe: nextPipe,
    blastFlash: wasReplaced ? 1 : 0,
  };
  if (wasReplaced) {
    state.score = Math.max(0, state.score - 50);
    state.events.push('replace');
  } else {
    state.events.push('place');
  }

  state.queue = [...state.queue.slice(1), randomPipe(random)];
  state.cursor = { row, col };
  return true;
};

export const createLevelState = (
  level: number,
  carryScore = 0,
  random: () => number = Math.random,
): PipeManiaState => {
  const rows = GRID_ROWS;
  const cols = GRID_COLS;
  const grid: Cell[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => ({ kind: 'empty' })),
  );

  // Choose start valve away from borders so player always has clean room ahead
  const startRow = 1 + Math.floor(random() * (rows - 2));
  const startCol = 1 + Math.floor(random() * (cols - 3));
  const startDirs: Dir[] = ['N', 'E', 'S', 'W'];
  const validStartDirs = startDirs.filter((d) => {
    const { dr, dc } = DIR_OFFSET[d];
    const r1 = startRow + dr;
    const c1 = startCol + dc;
    const r2 = startRow + dr * 2;
    const c2 = startCol + dc * 2;
    return r1 >= 0 && r1 < rows && c1 >= 0 && c1 < cols && r2 >= 0 && r2 < rows && c2 >= 0 && c2 < cols;
  });
  const startDir = validStartDirs[Math.floor(random() * validStartDirs.length)] ?? 'E';
  grid[startRow][startCol] = { kind: 'start', startDir };

  // Place optional Bonus End Reservoir away from the start valve
  const firstStep = DIR_OFFSET[startDir];
  const protectedKey = new Set<string>([
    `${startRow},${startCol}`,
    `${startRow + firstStep.dr},${startCol + firstStep.dc}`,
    `${startRow + firstStep.dr * 2},${startCol + firstStep.dc * 2}`,
  ]);

  let endRow = rows - 2;
  let endCol = cols - 2;
  for (let tries = 0; tries < 40; tries++) {
    const r = 1 + Math.floor(random() * (rows - 2));
    const c = 1 + Math.floor(random() * (cols - 2));
    const dist = Math.abs(r - startRow) + Math.abs(c - startCol);
    if (!protectedKey.has(`${r},${c}`) && dist >= 4) {
      endRow = r;
      endCol = c;
      break;
    }
  }
  const endDirs: Dir[] = ['N', 'E', 'S', 'W'];
  const endDir = endDirs[Math.floor(random() * endDirs.length)];
  grid[endRow][endCol] = { kind: 'end', endDir };
  protectedKey.add(`${endRow},${endCol}`);
  const endIn = DIR_OFFSET[endDir];
  protectedKey.add(`${endRow + endIn.dr},${endCol + endIn.dc}`);

  // Add obstacle pillars on Level 2+
  const wallCount = level === 1 ? 0 : Math.min(6, level);
  for (let w = 0, tries = 0; w < wallCount && tries < 60; tries++) {
    const r = Math.floor(random() * rows);
    const c = Math.floor(random() * cols);
    const key = `${r},${c}`;
    if (protectedKey.has(key) || grid[r][c].kind !== 'empty') continue;
    grid[r][c] = { kind: 'wall' };
    protectedKey.add(key);
    w += 1;
  }

  const queue: PipeKind[] = Array.from({ length: QUEUE_SIZE }, () => randomPipe(random));
  const targetLength = Math.min(26, 8 + level * 2);
  const graceTotal = Math.max(7, 14 - Math.floor((level - 1) * 0.7));
  const flowSpeed = Math.min(1.25, 0.42 + (level - 1) * 0.065);

  return {
    rows,
    cols,
    grid,
    queue,
    level,
    score: carryScore,
    flowCount: 0,
    targetLength,
    graceTimer: graceTotal,
    graceTotal,
    flowSpeed,
    fastForward: false,
    activeFlow: {
      row: startRow,
      col: startCol,
      entryDir: OPPOSITE_DIR[startDir],
      exitDir: startDir,
      progress: 0,
      axis: 'main',
    },
    levelCleared: false,
    over: false,
    spillAt: null,
    cursor: { row: startRow + firstStep.dr, col: startCol + firstStep.dc },
    banner: `LEVEL ${level} · BUILD AT LEAST ${targetLength} PIPES`,
    events: [],
  };
};

const finishPipeline = (state: PipeManiaState, row: number, col: number, reachedBonusEnd: boolean) => {
  state.activeFlow = null;

  if (reachedBonusEnd && state.flowCount >= state.targetLength) {
    const extra = Math.max(0, state.flowCount - state.targetLength);
    state.score += 1500 + extra * 250;
    state.levelCleared = true;
    state.banner = `RESERVOIR REACHED! +1,500 BONUS`;
    state.events.push('bonus', 'clear');
    return;
  }

  state.spillAt = { row, col };
  if (state.flowCount >= state.targetLength) {
    const extra = state.flowCount - state.targetLength;
    state.score += 500 + extra * 250;
    state.levelCleared = true;
    state.banner = extra > 0
      ? `TARGET MET! +${500 + extra * 250} CLEAR BONUS`
      : 'TARGET MET! +500 CLEAR BONUS';
    state.events.push('clear');
  } else {
    state.over = true;
    state.banner = `OOZE SPILLED AT ${state.flowCount}/${state.targetLength} PIPES`;
    state.events.push('spill');
  }
};

export const stepPipeMania = (state: PipeManiaState, dt: number): void => {
  if (state.over || state.levelCleared) return;
  const clampedDt = Math.min(dt, 0.05);

  // Decay replacement blast flashes
  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      const cell = state.grid[r][c];
      if (cell.blastFlash && cell.blastFlash > 0) {
        cell.blastFlash = Math.max(0, cell.blastFlash - clampedDt * 5);
      }
    }
  }

  if (state.graceTimer > 0) {
    if (state.fastForward) {
      state.graceTimer = 0;
    } else {
      state.graceTimer = Math.max(0, state.graceTimer - clampedDt);
      return;
    }
  }

  const head = state.activeFlow;
  if (!head) return;

  const speed = state.fastForward ? Math.max(4.5, state.flowSpeed * 6) : state.flowSpeed;
  head.progress += speed * clampedDt;

  while (state.activeFlow && state.activeFlow.progress >= 1) {
    const overflow = state.activeFlow.progress - 1;
    const curCell = state.grid[state.activeFlow.row][state.activeFlow.col];

    // Mark current tile segment completely filled
    if (state.activeFlow.axis === 'h') curCell.filledH = true;
    else if (state.activeFlow.axis === 'v') curCell.filledV = true;
    else curCell.filledMain = true;

    const { dr, dc } = DIR_OFFSET[state.activeFlow.exitDir];
    const nr = state.activeFlow.row + dr;
    const nc = state.activeFlow.col + dc;

    if (nr < 0 || nr >= state.rows || nc < 0 || nc >= state.cols) {
      finishPipeline(state, state.activeFlow.row, state.activeFlow.col, false);
      break;
    }

    const nextCell = state.grid[nr][nc];
    const entryDir = OPPOSITE_DIR[state.activeFlow.exitDir];

    if (nextCell.kind === 'end' && nextCell.endDir === entryDir) {
      if (state.flowCount >= state.targetLength) {
        nextCell.filledMain = true;
        finishPipeline(state, nr, nc, true);
      } else {
        finishPipeline(state, nr, nc, false);
      }
      break;
    }

    if (nextCell.kind !== 'pipe' || !nextCell.pipe) {
      finishPipeline(state, nr, nc, false);
      break;
    }

    const exitDir = getExitDir(nextCell.pipe, entryDir);
    if (!exitDir) {
      finishPipeline(state, nr, nc, false);
      break;
    }

    if (nextCell.pipe === 'cross') {
      const axis: 'h' | 'v' = entryDir === 'W' || entryDir === 'E' ? 'h' : 'v';
      const alreadyAxisFilled = axis === 'h' ? nextCell.filledH : nextCell.filledV;
      if (alreadyAxisFilled) {
        finishPipeline(state, nr, nc, false);
        break;
      }
      const isSecondPass = Boolean(nextCell.filledH || nextCell.filledV);
      if (!isSecondPass) {
        nextCell.entryDir = entryDir;
        nextCell.exitDir = exitDir;
      } else {
        nextCell.entryDir2 = entryDir;
        nextCell.exitDir2 = exitDir;
      }

      state.flowCount += 1;
      const fastBonus = state.fastForward ? 50 : 0;
      if (isSecondPass) {
        state.score += 500 + fastBonus;
        state.events.push('cross');
        state.banner = 'CROSSOVER BONUS +500!';
      } else {
        state.score += 100 + fastBonus;
        state.events.push('flow');
      }

      state.activeFlow = {
        row: nr,
        col: nc,
        entryDir,
        exitDir,
        progress: overflow,
        axis,
      };
    } else {
      if (nextCell.filledMain) {
        finishPipeline(state, nr, nc, false);
        break;
      }
      nextCell.entryDir = entryDir;
      nextCell.exitDir = exitDir;
      state.flowCount += 1;
      state.score += 100 + (state.fastForward ? 50 : 0);
      state.events.push('flow');

      state.activeFlow = {
        row: nr,
        col: nc,
        entryDir,
        exitDir,
        progress: overflow,
        axis: 'main',
      };
    }
  }
};
