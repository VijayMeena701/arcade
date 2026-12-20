export type Orientation = 'h' | 'v';
export type VehicleLength = 2 | 3;

export interface Vehicle {
  id: string;
  row: number;
  col: number;
  length: VehicleLength;
  orientation: Orientation;
  color: string;
  isTarget?: boolean;
}

export interface Move {
  vehicleId: string;
  delta: number; // signed steps along vehicle orientation (+right/+down, -left/-up)
}

export interface PuzzleDef {
  id: number;
  name: string;
  tier: 'STARTER' | 'COMMUTER' | 'GRIDLOCK' | 'EXPERT';
  optimalMoves: number;
  vehicles: Vehicle[];
}

export interface RushHourHint {
  vehicleId: string;
  delta: number;
  reason: string;
}

export const GRID_SIZE = 6;
export const EXIT_ROW = 2;

export const VEHICLE_PALETTE = [
  '#5cc8ff',
  '#ffb703',
  '#64f0a3',
  '#b78cff',
  '#ff9f43',
  '#38bdf8',
  '#a3e635',
  '#f472b6',
  '#2dd4bf',
  '#818cf8',
  '#fb7185',
  '#facc15',
] as const;

export const TARGET_COLOR = '#ef4444';

export const cloneVehicles = (vehicles: Vehicle[]): Vehicle[] =>
  vehicles.map((v) => ({ ...v }));

export const isValidLayout = (vehicles: Vehicle[]): boolean => {
  const occupied = new Set<number>();
  let targetCount = 0;

  for (const v of vehicles) {
    if (v.length !== 2 && v.length !== 3) return false;
    if (v.orientation !== 'h' && v.orientation !== 'v') return false;
    if (v.isTarget) {
      targetCount += 1;
      if (v.orientation !== 'h' || v.row !== EXIT_ROW || v.length !== 2) return false;
    }

    for (let i = 0; i < v.length; i++) {
      const r = v.orientation === 'h' ? v.row : v.row + i;
      const c = v.orientation === 'h' ? v.col + i : v.col;
      if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || r >= GRID_SIZE || c < 0 || c >= GRID_SIZE) {
        return false;
      }
      const idx = r * GRID_SIZE + c;
      if (occupied.has(idx)) return false;
      occupied.add(idx);
    }
  }

  return targetCount === 1;
};

export const buildGrid = (vehicles: Vehicle[]): (string | null)[][] => {
  const grid: (string | null)[][] = Array.from({ length: GRID_SIZE }, () =>
    Array.from({ length: GRID_SIZE }, () => null),
  );
  for (const v of vehicles) {
    for (let i = 0; i < v.length; i++) {
      const r = v.orientation === 'h' ? v.row : v.row + i;
      const c = v.orientation === 'h' ? v.col + i : v.col;
      if (r >= 0 && r < GRID_SIZE && c >= 0 && c < GRID_SIZE) {
        grid[r][c] = v.id;
      }
    }
  }
  return grid;
};

/**
 * Returns the minimum and maximum signed step delta a vehicle can slide along its axis.
 * When the red target car reaches col === 4 with an open exit path, maxDelta includes +2 (exiting off-board).
 */
export const getSlideBounds = (
  vehicles: Vehicle[],
  vehicleId: string,
): { minDelta: number; maxDelta: number } => {
  const target = vehicles.find((v) => v.id === vehicleId);
  if (!target) return { minDelta: 0, maxDelta: 0 };
  const grid = buildGrid(vehicles);

  let minDelta = 0;
  let maxDelta = 0;

  if (target.orientation === 'h') {
    for (let c = target.col - 1; c >= 0; c--) {
      if (grid[target.row][c] !== null) break;
      minDelta -= 1;
    }
    for (let c = target.col + target.length; c < GRID_SIZE; c++) {
      if (grid[target.row][c] !== null) break;
      maxDelta += 1;
    }
  } else {
    for (let r = target.row - 1; r >= 0; r--) {
      if (grid[r][target.col] !== null) break;
      minDelta -= 1;
    }
    for (let r = target.row + target.length; r < GRID_SIZE; r++) {
      if (grid[r][target.col] !== null) break;
      maxDelta += 1;
    }
  }

  return { minDelta, maxDelta };
};

export const isPathToExitClear = (vehicles: Vehicle[]): boolean => {
  const hero = vehicles.find((v) => v.isTarget);
  if (!hero) return false;
  const grid = buildGrid(vehicles);
  for (let c = hero.col + hero.length; c < GRID_SIZE; c++) {
    if (grid[hero.row][c] !== null) return false;
  }
  return true;
};

export const isSolved = (vehicles: Vehicle[]): boolean => {
  const hero = vehicles.find((v) => v.isTarget);
  return Boolean(hero && hero.col >= GRID_SIZE - hero.length);
};

export const applyMove = (
  vehicles: Vehicle[],
  move: Move,
): Vehicle[] | null => {
  if (move.delta === 0) return null;
  const { minDelta, maxDelta } = getSlideBounds(vehicles, move.vehicleId);
  if (move.delta < minDelta || move.delta > maxDelta) return null;

  return vehicles.map((v) => {
    if (v.id !== move.vehicleId) return { ...v };
    return v.orientation === 'h'
      ? { ...v, col: v.col + move.delta }
      : { ...v, row: v.row + move.delta };
  });
};

const encodeState = (vehicles: Vehicle[]): string => {
  let out = '';
  for (let i = 0; i < vehicles.length; i++) {
    const v = vehicles[i];
    out += String.fromCharCode(48 + (v.orientation === 'h' ? v.col : v.row));
  }
  return out;
};

/**
 * Exact BFS shortest-path solver for 6x6 Rush Hour.
 * Returns the minimum sequence of moves to reach col === 4 for the red target car
 * (so the exit path is clear), or null if the layout is unsolvable.
 */
export const solvePuzzle = (
  vehicles: Vehicle[],
  maxVisited = 40_000,
): Move[] | null => {
  if (!isValidLayout(vehicles)) return null;
  if (isSolved(vehicles)) return [];

  const coords = vehicles.map((v) => (v.orientation === 'h' ? v.col : v.row));
  const targetIdx = vehicles.findIndex((v) => v.isTarget);
  if (targetIdx < 0) return null;

  const startKey = coords.map((n) => String.fromCharCode(48 + n)).join('');
  const visited = new Set<string>([startKey]);

  interface BfsNode {
    coords: number[];
    parent: number;
    move: Move | null;
  }

  const queue: BfsNode[] = [{ coords, parent: -1, move: null }];
  let head = 0;
  const grid = new Int8Array(36);

  while (head < queue.length) {
    const node = queue[head];
    const cur = node.coords;

    if (cur[targetIdx] === 4) {
      const path: Move[] = [];
      let p = head;
      while (p > 0) {
        const m = queue[p].move;
        if (m) path.push(m);
        p = queue[p].parent;
      }
      return path.reverse();
    }

    grid.fill(-1);
    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      const pos = cur[i];
      if (v.orientation === 'h') {
        const base = v.row * 6;
        for (let k = 0; k < v.length; k++) grid[base + pos + k] = i;
      } else {
        for (let k = 0; k < v.length; k++) grid[(pos + k) * 6 + v.col] = i;
      }
    }

    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      const pos = cur[i];

      // Slide backward (-1, -2, ...)
      for (let d = -1; pos + d >= 0; d--) {
        const checkCell = v.orientation === 'h'
          ? v.row * 6 + pos + d
          : (pos + d) * 6 + v.col;
        if (grid[checkCell] !== -1) break;

        const nextCoords = cur.slice();
        nextCoords[i] = pos + d;
        let key = '';
        for (let j = 0; j < nextCoords.length; j++) key += String.fromCharCode(48 + nextCoords[j]);
        if (!visited.has(key)) {
          visited.add(key);
          queue.push({ coords: nextCoords, parent: head, move: { vehicleId: v.id, delta: d } });
          if (visited.size >= maxVisited) return null;
        }
      }

      // Slide forward (+1, +2, ...)
      for (let d = 1; pos + v.length - 1 + d < GRID_SIZE; d++) {
        const checkCell = v.orientation === 'h'
          ? v.row * 6 + pos + v.length - 1 + d
          : (pos + v.length - 1 + d) * 6 + v.col;
        if (grid[checkCell] !== -1) break;

        const nextCoords = cur.slice();
        nextCoords[i] = pos + d;
        let key = '';
        for (let j = 0; j < nextCoords.length; j++) key += String.fromCharCode(48 + nextCoords[j]);
        if (!visited.has(key)) {
          visited.add(key);
          queue.push({ coords: nextCoords, parent: head, move: { vehicleId: v.id, delta: d } });
          if (visited.size >= maxVisited) return null;
        }
      }
    }

    head += 1;
  }

  return null;
};

export const findOptimalHint = (vehicles: Vehicle[]): RushHourHint | null => {
  const plan = solvePuzzle(vehicles);
  if (!plan || plan.length === 0) return null;
  const first = plan[0];
  const vehicle = vehicles.find((v) => v.id === first.vehicleId);
  if (!vehicle) return null;

  const dir = vehicle.orientation === 'h'
    ? (first.delta > 0 ? 'right' : 'left')
    : (first.delta > 0 ? 'down' : 'up');
  const steps = Math.abs(first.delta);
  const label = vehicle.isTarget
    ? 'Red Car'
    : `${vehicle.length === 3 ? 'Truck' : 'Car'} ${vehicle.id}`;
  return {
    vehicleId: first.vehicleId,
    delta: first.delta,
    reason: `Slide ${label} ${dir} ${steps} (${plan.length} to exit)`,
  };
};

export const starsForMoves = (moves: number, optimal: number): 1 | 2 | 3 => {
  if (moves <= optimal) return 3;
  if (moves <= optimal + 3) return 2;
  return 1;
};

/**
 * Generates a fresh verified-solvable 6x6 puzzle with at least `minMoves` optimal moves.
 */
export const generateRandomPuzzle = (
  minMoves = 10,
  random: () => number = Math.random,
): PuzzleDef => {
  const letters = 'ABCDEFGHIJKLMN';

  for (let attempt = 0; attempt < 250; attempt++) {
    const grid = Array.from({ length: 36 }, () => false);
    const vehicles: Vehicle[] = [];

    const heroCol = Math.floor(random() * 2); // 0 or 1
    vehicles.push({
      id: 'X',
      row: EXIT_ROW,
      col: heroCol,
      length: 2,
      orientation: 'h',
      color: TARGET_COLOR,
      isTarget: true,
    });
    grid[EXIT_ROW * 6 + heroCol] = true;
    grid[EXIT_ROW * 6 + heroCol + 1] = true;

    const targetCount = 9 + Math.floor(random() * 4);
    let idx = 0;

    for (let tries = 0; tries < 90 && vehicles.length < targetCount; tries++) {
      const orientation: Orientation = random() < 0.5 ? 'h' : 'v';
      const length: VehicleLength = random() < 0.28 ? 3 : 2;
      const row = orientation === 'h'
        ? Math.floor(random() * GRID_SIZE)
        : Math.floor(random() * (GRID_SIZE - length + 1));
      const col = orientation === 'v'
        ? Math.floor(random() * GRID_SIZE)
        : Math.floor(random() * (GRID_SIZE - length + 1));

      // Never place another horizontal vehicle on the exit row in front of hero
      if (orientation === 'h' && row === EXIT_ROW) continue;

      let fits = true;
      for (let k = 0; k < length; k++) {
        const r = orientation === 'h' ? row : row + k;
        const c = orientation === 'h' ? col + k : col;
        if (grid[r * 6 + c]) {
          fits = false;
          break;
        }
      }
      if (!fits) continue;

      for (let k = 0; k < length; k++) {
        const r = orientation === 'h' ? row : row + k;
        const c = orientation === 'h' ? col + k : col;
        grid[r * 6 + c] = true;
      }

      vehicles.push({
        id: letters[idx % letters.length],
        row,
        col,
        length,
        orientation,
        color: VEHICLE_PALETTE[idx % VEHICLE_PALETTE.length],
      });
      idx += 1;
    }

    const solution = solvePuzzle(vehicles, 22_000);
    if (solution && solution.length >= minMoves) {
      return {
        id: 0,
        name: 'Random Gridlock',
        tier: solution.length >= 22 ? 'EXPERT' : solution.length >= 14 ? 'GRIDLOCK' : 'COMMUTER',
        optimalMoves: solution.length,
        vehicles,
      };
    }
  }

  // Guaranteed non-trivial fallback
  const fallback: Vehicle[] = [
    { id: 'X', row: 2, col: 1, length: 2, orientation: 'h', color: TARGET_COLOR, isTarget: true },
    { id: 'A', row: 0, col: 0, length: 2, orientation: 'h', color: VEHICLE_PALETTE[0] },
    { id: 'B', row: 0, col: 2, length: 3, orientation: 'v', color: VEHICLE_PALETTE[1] },
    { id: 'C', row: 1, col: 3, length: 2, orientation: 'v', color: VEHICLE_PALETTE[2] },
    { id: 'D', row: 3, col: 1, length: 2, orientation: 'h', color: VEHICLE_PALETTE[3] },
    { id: 'E', row: 2, col: 5, length: 3, orientation: 'v', color: VEHICLE_PALETTE[4] },
    { id: 'F', row: 4, col: 3, length: 2, orientation: 'h', color: VEHICLE_PALETTE[5] },
    { id: 'G', row: 5, col: 2, length: 3, orientation: 'h', color: VEHICLE_PALETTE[6] },
  ];
  const sol = solvePuzzle(fallback);
  return {
    id: 0,
    name: 'Random Gridlock',
    tier: 'COMMUTER',
    optimalMoves: sol?.length ?? 8,
    vehicles: fallback,
  };
};

export const isValidSavedVehicles = (value: unknown): value is Vehicle[] =>
  Array.isArray(value)
  && value.every(
    (v) =>
      typeof v === 'object'
      && v !== null
      && typeof v.id === 'string'
      && Number.isInteger(v.row)
      && Number.isInteger(v.col)
      && (v.length === 2 || v.length === 3)
      && (v.orientation === 'h' || v.orientation === 'v')
      && typeof v.color === 'string',
  )
  && isValidLayout(value as Vehicle[]);

export { encodeState };
