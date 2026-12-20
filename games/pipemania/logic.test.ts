import test from 'node:test';
import assert from 'node:assert/strict';
import * as pm from './logic';

test('createLevelState sets valid start valve with two clear cells ahead and 5-pipe queue', () => {
  const state = pm.createLevelState(1, 0, () => 0.4);
  assert.equal(state.rows, pm.GRID_ROWS);
  assert.equal(state.cols, pm.GRID_COLS);
  assert.equal(state.queue.length, pm.QUEUE_SIZE);
  assert.ok(state.activeFlow);

  const { row, col, exitDir } = state.activeFlow!;
  const off = pm.DIR_OFFSET[exitDir];
  assert.equal(state.grid[row][col].kind, 'start');
  assert.equal(state.grid[row + off.dr][col + off.dc].kind, 'empty');
});

test('placing and replacing unfilled pipes works while filled pipes are locked', () => {
  const state = pm.createLevelState(1, 200, () => 0.25);
  state.queue = ['horiz', 'vert', 'ne', 'sw', 'cross'];
  const targetRow = state.cursor.row;
  const targetCol = state.cursor.col;

  assert.equal(pm.placePipe(state, targetRow, targetCol, () => 0.5), true);
  assert.equal(state.grid[targetRow][targetCol].pipe, 'horiz');
  assert.equal(state.queue[0], 'vert');
  assert.equal(state.score, 200);

  // Replace unfilled pipe -> -50 penalty
  assert.equal(pm.placePipe(state, targetRow, targetCol, () => 0.5), true);
  assert.equal(state.grid[targetRow][targetCol].pipe, 'vert');
  assert.equal(state.score, 150);

  // Filled pipe cannot be replaced
  state.grid[targetRow][targetCol].filledMain = true;
  assert.equal(pm.canPlaceAt(state, targetRow, targetCol), false);
  assert.equal(pm.placePipe(state, targetRow, targetCol), false);
});

test('ooze flows through connected pipes, crosses + twice for bonus, and clears target', () => {
  const state = pm.createLevelState(1, 0, () => 0.5);
  // Build deterministic clean east-heading setup at (3, 1) -> cross at (3, 2) -> loop back vertically through (3, 2)!
  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) state.grid[r][c] = { kind: 'empty' };
  }
  state.targetLength = 6;
  state.graceTimer = 0;
  state.flowSpeed = 2;
  state.grid[3][1] = { kind: 'start', startDir: 'E' };
  state.activeFlow = { row: 3, col: 1, entryDir: 'W', exitDir: 'E', progress: 0, axis: 'main' };

  // Route: (3,1)->E (3,2 cross W->E) -> (3,3 sw W->S) -> (4,3 nw N->W) -> (4,2 ne E->N) -> (3,2 cross S->N) -> (2,2 vert S->N)
  state.grid[3][2] = { kind: 'pipe', pipe: 'cross' };
  state.grid[3][3] = { kind: 'pipe', pipe: 'sw' };
  state.grid[4][3] = { kind: 'pipe', pipe: 'nw' };
  state.grid[4][2] = { kind: 'pipe', pipe: 'ne' };
  state.grid[2][2] = { kind: 'pipe', pipe: 'vert' };

  for (let i = 0; i < 160; i++) {
    pm.stepPipeMania(state, 0.05);
  }

  assert.equal(state.levelCleared, true);
  assert.equal(state.over, false);
  assert.equal(state.flowCount, 6);
  assert.equal(state.grid[3][2].filledH, true);
  assert.equal(state.grid[3][2].filledV, true);
  // 5 normal pipes*100 + 1 second-pass cross*500 + 500 clear bonus = 1500
  assert.equal(state.score, 1500);
});

test('spilling before targetLength triggers game over cleanly', () => {
  const state = pm.createLevelState(1, 0, () => 0.5);
  state.graceTimer = 0;
  state.flowSpeed = 3;
  for (let i = 0; i < 40; i++) pm.stepPipeMania(state, 0.05);
  assert.equal(state.over, true);
  assert.equal(state.levelCleared, false);
  assert.ok(state.spillAt);
});
