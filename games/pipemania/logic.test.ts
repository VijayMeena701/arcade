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

/** Deterministic empty-board state with the valve at (3,1) flowing east. */
const controlledState = (): pm.PipeManiaState => {
  const state = pm.createLevelState(1, 0, () => 0.5);
  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) state.grid[r][c] = { kind: 'empty' };
  }
  state.graceTimer = 0;
  state.grid[3][1] = { kind: 'start', startDir: 'E' };
  state.activeFlow = { row: 3, col: 1, entryDir: 'W', exitDir: 'E', progress: 0, axis: 'main' };
  return state;
};

test('traceFlowPath follows connected pipes to the first empty frontier', () => {
  const state = controlledState();
  state.grid[3][2] = { kind: 'pipe', pipe: 'horiz' };
  state.grid[3][3] = { kind: 'pipe', pipe: 'sw' }; // enter W, exit S -> down col 3
  state.grid[4][3] = { kind: 'pipe', pipe: 'vert' }; // enter N, exit S
  const trace = pm.traceFlowPath(state);
  assert.ok(trace);
  assert.equal(trace.kind, 'open');
  assert.equal(trace.connectedAhead, 3);
  assert.equal(trace.frontierRow, 5);
  assert.equal(trace.frontierCol, 3);
  assert.equal(trace.needEntry, 'N');
  assert.equal(trace.travelDir, 'S');
});

test('traceFlowPath flags mismatched pipes as blocked-pipe frontiers', () => {
  const state = controlledState();
  state.grid[3][2] = { kind: 'pipe', pipe: 'vert' }; // eastward flow cannot enter a N/S pipe
  const trace = pm.traceFlowPath(state);
  assert.ok(trace);
  assert.equal(trace.kind, 'blocked-pipe');
  assert.equal(trace.frontierRow, 3);
  assert.equal(trace.frontierCol, 2);
  assert.equal(trace.needEntry, 'W');
});

test('hint engine directs placement at the frontier when the head pipe connects', () => {
  const state = controlledState();
  state.grid[3][2] = { kind: 'pipe', pipe: 'horiz' };
  state.queue = ['horiz', 'vert', 'ne', 'sw', 'cross'];
  const hint = pm.findPipeManiaHint(state);
  assert.ok(hint);
  assert.equal(hint.action, 'place');
  assert.equal(hint.row, 3);
  assert.equal(hint.col, 3);
  assert.match(hint.reason, /EXTENDS THE FLOW/);
});

test('hint engine flags blocking pipes for replacement', () => {
  const state = controlledState();
  state.grid[3][2] = { kind: 'pipe', pipe: 'vert' }; // wrong orientation, unfilled
  state.queue = ['horiz', 'vert', 'ne', 'sw', 'cross'];
  const hint = pm.findPipeManiaHint(state);
  assert.ok(hint);
  assert.equal(hint.action, 'replace');
  assert.equal(hint.row, 3);
  assert.equal(hint.col, 2);
  assert.match(hint.reason, /BLOCKS THE FLOW/);
});

test('hint engine pre-builds the perpendicular turn when head pipe cannot connect', () => {
  const state = controlledState();
  // frontier is (3,2) needing W entry; vert cannot connect straight,
  // but it CAN serve a north/south turn once a connector elbow arrives
  state.queue = ['vert', 'horiz', 'ne', 'sw', 'cross'];
  const hint = pm.findPipeManiaHint(state);
  assert.ok(hint);
  assert.equal(hint.action, 'prepare');
  assert.equal(hint.row, 4); // south neighbor of the frontier (tie-breaks south)
  assert.equal(hint.col, 2);
  assert.match(hint.reason, /PRE-BUILD THE S TURN/);
  assert.match(hint.reason, /CONNECTOR ARRIVES IN 2/);
});

test('hint engine falls back to save-the-cell when nothing fits anywhere', () => {
  const state = controlledState();
  // elbow 'ne' has no W port (frontier entry) and no perpendicular fit south/north:
  // south neighbor entry N -> 'ne' accepts N! so use a pipe with zero fits: none exist
  // among the 7 kinds for perpendiculars — instead block the perpendicular cells.
  state.grid[4][2] = { kind: 'wall' };
  state.grid[2][2] = { kind: 'wall' };
  state.queue = ['vert', 'horiz', 'ne', 'sw', 'cross'];
  const hint = pm.findPipeManiaHint(state);
  assert.ok(hint);
  assert.equal(hint.action, 'prepare');
  assert.equal(hint.row, 3);
  assert.equal(hint.col, 2);
  assert.match(hint.reason, /SAVE ROW 4 COL 3 FOR A PIPE OPEN TO W/);
});

test('elbow turns redirect the trace and hint target', () => {
  const state = controlledState();
  state.grid[3][2] = { kind: 'pipe', pipe: 'sw' }; // eastward flow turns south
  state.queue = ['vert', 'horiz', 'ne', 'sw', 'cross'];
  const hint = pm.findPipeManiaHint(state);
  assert.ok(hint);
  assert.equal(hint.action, 'place'); // vert accepts entry N at (4,2)
  assert.equal(hint.row, 4);
  assert.equal(hint.col, 2);
});

test('sealed pipelines and finished games produce info hints or null', () => {
  const state = controlledState();
  // straight east run off the grid edge
  for (let c = 2; c < state.cols; c++) state.grid[3][c] = { kind: 'pipe', pipe: 'horiz' };
  state.queue = ['horiz', 'vert', 'ne', 'sw', 'cross'];
  const hint = pm.findPipeManiaHint(state);
  assert.ok(hint);
  assert.equal(hint.action, 'info');
  assert.match(hint.reason, /PATH SEALED/);

  state.over = true;
  assert.equal(pm.findPipeManiaHint(state), null);
});
