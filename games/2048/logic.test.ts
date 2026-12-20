import test from 'node:test';
import assert from 'node:assert/strict';
import * as g2048 from './logic';

test('initial deal spawns two tiles on empty cells with valid values', () => {
  const game = g2048.createInitialGame(4, () => 0.3);
  assert.equal(game.size, 4);
  assert.equal(game.tiles.length, 2);
  assert.ok(game.tiles.every((t) => t.value === 2 || t.value === 4));
  assert.equal(new Set(game.tiles.map((t) => `${t.row},${t.col}`)).size, 2);
  assert.equal(g2048.isValidSavedState(game), true);
});

test('sliding merges once per pair, tracks score, and rejects no-op moves', () => {
  // [2, 2, 4, 0] -> left -> [4, 4, 0, 0] (NOT [8, 0, 0, 0]), gain = +4
  const state = g2048.fromMatrix([
    [2, 2, 4, 0],
    [2, 2, 2, 2],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ]);

  const res = g2048.applyMove(state, 'left', () => 0.5);
  assert.equal(res.moved, true);
  assert.equal(res.mergedCount, 3);
  assert.equal(res.game.score, 12); // +4 on row 0, +4 +4 on row 1
  const matrix = g2048.toMatrix(res.game);
  assert.equal(matrix[0][0], 4);
  assert.equal(matrix[0][1], 4);
  assert.equal(matrix[1][0], 4);
  assert.equal(matrix[1][1], 4);

  // No-op slide left when already packed with no merges
  const packed = g2048.fromMatrix([
    [2, 4, 8, 16],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ]);
  const noop = g2048.applyMove(packed, 'left', () => 0.5);
  assert.equal(noop.moved, false);
  assert.equal(noop.game.moves, 0);
});

test('winning at 2048 and detecting game over when no merges remain', () => {
  const preWin = g2048.fromMatrix([
    [1024, 1024, 0, 0],
    [2, 4, 8, 16],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ]);
  const wonRes = g2048.applyMove(preWin, 'left', () => 0.1);
  assert.equal(wonRes.game.won, true);
  assert.equal(wonRes.game.maxTile, 2048);
  assert.equal(wonRes.game.over, false);

  const stuck = g2048.fromMatrix([
    [2, 4, 2, 4],
    [4, 2, 4, 2],
    [2, 4, 2, 4],
    [4, 2, 4, 2],
  ]);
  assert.equal(stuck.over, true);
  assert.equal(g2048.hasAnyLegalMove(stuck), false);
});

test('expectimax hint picks merging direction and supports 3x3 and 5x5 grids', () => {
  const nearMerge = g2048.fromMatrix([
    [1024, 1024, 128, 64],
    [32, 16, 8, 4],
    [2, 0, 0, 0],
    [0, 0, 0, 0],
  ]);
  const hint = g2048.findBestMove(nearMerge);
  assert.ok(hint);
  assert.equal(hint.direction, 'left');

  const small = g2048.createInitialGame(3, () => 0.25);
  assert.equal(small.size, 3);
  assert.equal(g2048.isValidSavedState(small), true);

  const large = g2048.createInitialGame(5, () => 0.75);
  assert.equal(large.size, 5);
  assert.equal(g2048.isValidSavedState(large), true);
  assert.equal(g2048.isValidSavedState({ ...large, size: 6 }), false);
});
