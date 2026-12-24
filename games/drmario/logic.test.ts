import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COLS,
  ROWS,
  collidesPiece,
  describeDrMarioHint,
  dropToRest,
  findBestCapsulePlacement,
  lockAndResolve,
  type Cell,
} from './logic';

const emptyGrid = (): Cell[][] =>
  Array.from({ length: ROWS }, () => Array<Cell>(COLS).fill(null));

const virus = (color: number): Cell => ({ color, virus: true });
const pill = (color: number): Cell => ({ color, virus: false });

test('capsule collision respects walls, floor, and settled cells', () => {
  const grid = emptyGrid();
  grid[ROWS - 1][3] = virus(0);
  assert.equal(collidesPiece(grid, { x: 0, y: 0, color: 0, rot: 0 }), false);
  assert.equal(collidesPiece(grid, { x: -1, y: 0, color: 0, rot: 0 }), true);
  assert.equal(collidesPiece(grid, { x: COLS - 1, y: 0, color: 0, rot: 0 }), true); // right half off-grid
  assert.equal(collidesPiece(grid, { x: 3, y: ROWS - 2, color: 0, rot: 1 }), true); // bottom half hits virus
  assert.equal(collidesPiece(grid, { x: 3, y: ROWS - 3, color: 0, rot: 1 }), false);
});

test('lockAndResolve clears horizontal and vertical runs of 4 with gravity', () => {
  const grid = emptyGrid();
  // Three red viruses stacked at bottom of col 2
  grid[ROWS - 1][2] = virus(0);
  grid[ROWS - 2][2] = virus(0);
  grid[ROWS - 3][2] = virus(0);
  // Vertical red capsule completes the run of 4 in col 2
  const res = lockAndResolve(grid, { x: 2, y: ROWS - 5, color: 0, rot: 1 });
  assert.equal(res.virusesCleared, 3);
  assert.equal(res.clearedCells, 5); // 3 viruses + 2 capsule halves
  // Column 2 must now be empty
  assert.ok(res.grid.every((row) => row[2] === null));
});

test('lockAndResolve applies gravity to cells above cleared runs', () => {
  const grid = emptyGrid();
  // row of 3 red at the very bottom cols 0-2, blue pill resting on top of col 1
  grid[ROWS - 1][0] = virus(0);
  grid[ROWS - 1][1] = virus(0);
  grid[ROWS - 1][2] = virus(0);
  grid[ROWS - 2][1] = pill(1);
  // horizontal red capsule completes the bottom row at cols 3-4
  const res = lockAndResolve(grid, { x: 3, y: ROWS - 1, color: 0, rot: 0 });
  assert.equal(res.clearedCells, 5); // 3 viruses + 2 capsule halves in row
  assert.equal(res.virusesCleared, 3);
  // blue pill must have fallen to the bottom row
  assert.deepEqual(res.grid[ROWS - 1][1], { color: 1, virus: false });
  assert.equal(res.grid[ROWS - 2][1], null);
});

test('hint engine finds the virus-clearing vertical drop', () => {
  const grid = emptyGrid();
  grid[ROWS - 1][2] = virus(0);
  grid[ROWS - 2][2] = virus(0);
  grid[ROWS - 3][2] = virus(0);
  // Distractor: flat open space everywhere else
  const hint = findBestCapsulePlacement(grid, { x: 3, y: -1, color: 0, rot: 0 });
  assert.ok(hint);
  assert.equal(hint.rot, 1);
  assert.equal(hint.x, 2);
  assert.equal(hint.virusesCleared, 3);
  const text = describeDrMarioHint(hint, 0, 3);
  assert.match(text, /CLEARS 3 VIRUSES/);
});

test('hint engine avoids topping out and returns null on a full bottle', () => {
  const grid = emptyGrid();
  // Fill everything except a tiny pocket — no valid capsule rest position
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      grid[r][c] = virus(0);
    }
  }
  assert.equal(findBestCapsulePlacement(grid, { x: 3, y: -1, color: 1, rot: 0 }), null);

  // Nearly full: only col 0 open at the bottom rows — horizontal piece cannot fit anywhere high
  const hint2grid = emptyGrid();
  for (let r = 0; r < ROWS; r++) {
    for (let c = 1; c < COLS; c++) {
      hint2grid[r][c] = virus(0);
    }
  }
  const hint2 = findBestCapsulePlacement(hint2grid, { x: 3, y: -1, color: 1, rot: 0 });
  assert.ok(hint2);
  assert.equal(hint2.x, 0);
  assert.equal(hint2.rot, 1); // only vertical drops fit down the shaft
});

test('dropToRest stops capsules on the stack and not inside it', () => {
  const grid = emptyGrid();
  grid[ROWS - 1][3] = virus(0);
  grid[ROWS - 1][4] = virus(0);
  const rest = dropToRest(grid, { x: 3, y: -2, color: 2, rot: 0 });
  assert.ok(rest);
  assert.equal(rest.y, ROWS - 2); // rests on top of the bottom-row viruses
  assert.equal(collidesPiece(grid, { ...rest, y: rest.y + 1 }), true);
});
