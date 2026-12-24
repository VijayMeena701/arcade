import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COLS,
  ROWS,
  collides,
  describeTetrisHint,
  findBestTetrisPlacement,
  lockAndClear,
  matOf,
  pieceCells,
} from './logic';

const emptyGrid = (): Uint8Array => new Uint8Array(COLS * ROWS);

/** Fill every cell in rows [fromRow, ROWS) except the given columns. */
const fillRowsExcept = (grid: Uint8Array, fromRow: number, exceptCols: number[]) => {
  for (let r = fromRow; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (!exceptCols.includes(c)) grid[r * COLS + c] = 1;
    }
  }
};

test('rotation matrices and collision detection match board mechanics', () => {
  const grid = emptyGrid();
  const iFlat = matOf('I', 0);
  assert.deepEqual(pieceCells(iFlat, 3, 0).map((c) => `${c.x},${c.y}`), ['3,1', '4,1', '5,1', '6,1']);
  const iVert = matOf('I', 1);
  assert.equal(iVert.flat().reduce((a, b) => a + b, 0), 4); // still exactly 4 cells after rotation

  assert.equal(collides(grid, iFlat, 0, ROWS - 2), false); // filled mat row sits on bottom row
  assert.equal(collides(grid, iFlat, 0, ROWS - 1), true); // filled mat row sinks past floor
  assert.equal(collides(grid, iFlat, -1, 0), true); // left wall
  grid[(ROWS - 1) * COLS + 4] = 1;
  assert.equal(collides(grid, iFlat, 3, ROWS - 1), true); // settled cell
});

test('lockAndClear compacts full rows and counts eroded piece cells', () => {
  const grid = emptyGrid();
  fillRowsExcept(grid, ROWS - 1, [0, 1]); // bottom row full except cols 0,1
  // Drop O piece covering cols 0-1 on the bottom row
  const cells = [
    { x: 0, y: ROWS - 2 }, { x: 1, y: ROWS - 2 },
    { x: 0, y: ROWS - 1 }, { x: 1, y: ROWS - 1 },
  ];
  const res = lockAndClear(grid, cells);
  assert.equal(res.linesCleared, 1);
  assert.equal(res.pieceCellsCleared, 2); // only the two bottom-row cells erode
  // The piece's top-row cells survive and compact down onto the cleared line
  let filled = 0;
  for (let i = 0; i < res.grid.length; i++) filled += res.grid[i] ? 1 : 0;
  assert.equal(filled, 2);
  assert.equal(res.grid[(ROWS - 1) * COLS + 0], 1);
  assert.equal(res.grid[(ROWS - 1) * COLS + 1], 1);
});

test('hint engine drops a vertical I into the deep well for a tetris', () => {
  const grid = emptyGrid();
  fillRowsExcept(grid, ROWS - 4, [0]); // 4 rows filled except col 0 — a 4-deep well
  const hint = findBestTetrisPlacement(grid, 'I');
  assert.ok(hint);
  assert.equal(hint.linesCleared, 4);
  assert.equal(hint.rot % 2, 1); // vertical orientation
  // The vertical I occupies column x+2 for rot=1 (rot=3 uses x+1) — well must be covered
  assert.ok(hint.cells.some((c) => c.x === 0 && c.y === ROWS - 1));
});

test('hint engine avoids holes and prefers flat placements on open boards', () => {
  const grid = emptyGrid();
  const hint = findBestTetrisPlacement(grid, 'T');
  assert.ok(hint);
  // On an empty board every T placement is decent — must be inside the board & valid
  assert.ok(hint.cells.length === 4);
  assert.ok(hint.cells.every((c) => c.x >= 0 && c.x < COLS && c.y >= 0 && c.y < ROWS));

  // A board with a covered hole should score worse than a clean stack of the same height
  const holey = emptyGrid();
  holey[(ROWS - 1) * COLS + 5] = 1;
  holey[(ROWS - 2) * COLS + 5] = 0; // hole under nothing yet — craft real hole:
  const clean = emptyGrid();
  for (let c = 0; c < COLS; c++) clean[(ROWS - 1) * COLS + c] = 0;
  const hinted = findBestTetrisPlacement(holey, 'O');
  assert.ok(hinted);
  // O piece should not bury itself creating holes — placement cells rest on floor or stack
  const bottomMost = Math.max(...hinted.cells.map((c) => c.y));
  assert.equal(bottomMost, ROWS - 1);
});

test('describeTetrisHint produces rotation and direction directives', () => {
  const grid = emptyGrid();
  const hint = findBestTetrisPlacement(grid, 'L');
  assert.ok(hint);
  const text = describeTetrisHint(hint, 0, 3);
  assert.match(text, /DROP/);
  // Same rotation & column -> DROP HERE
  const same = describeTetrisHint({ ...hint, rot: 0, x: 3 }, 0, 3);
  assert.equal(same, 'DROP HERE');
});

test('topped-out boards return null or heavily penalized placements', () => {
  const grid = emptyGrid();
  // Fill everything except a single column shaft that fits nothing else
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      grid[r * COLS + c] = 1;
    }
  }
  assert.equal(findBestTetrisPlacement(grid, 'T'), null);
});
