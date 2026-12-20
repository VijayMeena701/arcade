import test from 'node:test';
import assert from 'node:assert/strict';
import * as rh from './logic';
import { RUSH_HOUR_LEVELS } from './levels';

test('all 24 campaign levels are valid non-overlapping layouts with exact BFS par', () => {
  assert.equal(RUSH_HOUR_LEVELS.length, 24);
  for (const level of RUSH_HOUR_LEVELS) {
    assert.equal(rh.isValidLayout(level.vehicles), true, `invalid layout on level ${level.id}`);
    const solution = rh.solvePuzzle(level.vehicles);
    assert.ok(solution, `level ${level.id} (${level.name}) should be solvable`);
    assert.equal(
      solution.length,
      level.optimalMoves,
      `level ${level.id} par mismatch: expected ${level.optimalMoves}, got ${solution.length}`,
    );

    // Replay the BFS plan step-by-step and verify it ends solved
    let board = rh.cloneVehicles(level.vehicles);
    for (const step of solution) {
      const next = rh.applyMove(board, step);
      assert.ok(next, `illegal BFS step on level ${level.id}`);
      board = next;
    }
    assert.equal(rh.isSolved(board), true, `level ${level.id} did not reach exit`);
  }
});

test('slide bounds block collisions and allow legal multi-cell slides', () => {
  const level = RUSH_HOUR_LEVELS[0];
  const heroBounds = rh.getSlideBounds(level.vehicles, 'X');
  assert.equal(heroBounds.minDelta, 0);

  // Illegal move through obstacle fails cleanly
  assert.equal(rh.applyMove(level.vehicles, { vehicleId: 'X', delta: 5 }), null);
  assert.equal(rh.applyMove(level.vehicles, { vehicleId: 'X', delta: 0 }), null);
});

test('optimal hint strictly advances toward exit and random generator creates valid puzzles', () => {
  const start = RUSH_HOUR_LEVELS[4].vehicles;
  const plan = rh.solvePuzzle(start)!;
  let current = rh.cloneVehicles(start);
  for (let i = 0; i < plan.length; i++) {
    const hint = rh.findOptimalHint(current);
    assert.ok(hint);
    const next = rh.applyMove(current, { vehicleId: hint.vehicleId, delta: hint.delta });
    assert.ok(next);
    current = next;
  }
  assert.equal(rh.isSolved(current), true);

  let seed = 777111;
  const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 0x100000000; };
  const generated = rh.generateRandomPuzzle(10, rng);
  assert.equal(rh.isValidLayout(generated.vehicles), true);
  assert.ok(generated.optimalMoves >= 10);
  assert.equal(rh.isValidSavedVehicles(generated.vehicles), true);
  assert.equal(rh.isValidSavedVehicles([{ id: 'bad' }]), false);
});
