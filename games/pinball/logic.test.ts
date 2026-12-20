import test from 'node:test';
import assert from 'node:assert/strict';
import * as pb from './physics';

const idleInput: pb.PinballInput = {
  leftFlipper: false,
  rightFlipper: false,
  plungerHeld: false,
  nudgeQueued: false,
};

test('plunger launch sends ball out of shooter lane onto the playfield without re-entry', () => {
  const state = pb.createPinballState();
  // Charge plunger for ~0.7s
  for (let i = 0; i < 42; i++) {
    pb.stepPinball(state, { ...idleInput, plungerHeld: true }, 1 / 60, () => 0.5);
  }
  assert.ok(state.plunger.pull > 0.8);

  // Release plunger and simulate ~2 seconds
  let leftShooter = false;
  for (let i = 0; i < 120; i++) {
    pb.stepPinball(state, idleInput, 1 / 60, () => 0.5);
    if (state.balls[0] && !state.balls[0].inShooter) leftShooter = true;
  }
  assert.equal(leftShooter, true, 'ball should clear shooter gate onto main playfield');
  assert.ok(state.balls[0].x >= 14 && state.balls[0].x <= pb.TABLE_W - 14);
});

test('high-speed ball never tunnels through outer walls or closed flippers', () => {
  const state = pb.createPinballState();
  state.balls[0] = {
    id: 1,
    x: 200,
    y: 200,
    vx: -1100,
    vy: -900,
    inShooter: false,
    trail: [],
  };
  for (let i = 0; i < 90; i++) {
    pb.stepPinball(state, idleInput, 1 / 60, () => 0.5);
    for (const ball of state.balls) {
      assert.ok(ball.x >= 10 && ball.x <= pb.TABLE_W - 10, `ball escaped horizontally: ${ball.x}`);
      assert.ok(ball.y >= 10, `ball escaped through top arch: ${ball.y}`);
    }
  }
});

test('flipper swing strikes ball upward with strong impulse', () => {
  const state = pb.createPinballState();
  // Place ball falling onto left flipper blade
  state.balls[0] = {
    id: 1,
    x: 162,
    y: 662,
    vx: 0,
    vy: 120,
    inShooter: false,
    trail: [],
  };
  for (let i = 0; i < 6; i++) {
    pb.stepPinball(state, { ...idleInput, leftFlipper: true }, 1 / 60, () => 0.5);
  }
  assert.ok(state.balls[0].vy < -200, `expected upward flipper hit, got vy=${state.balls[0].vy}`);
});

test('bumpers, rollover lanes, drop targets, and multiball award score and advance rules', () => {
  const state = pb.createPinballState();
  // Hit pop bumper 1 directly
  state.balls[0] = { id: 1, x: 152, y: 266, vx: 0, vy: -300, inShooter: false, trail: [] };
  for (let i = 0; i < 5; i++) pb.stepPinball(state, idleInput, 1 / 60, () => 0.5);
  assert.ok(state.score >= 250);

  // Light all 3 rollover lanes -> raises multiplier to 2x
  state.lanes[0].lit = true;
  state.lanes[1].lit = true;
  state.balls[0] = { id: 1, x: 258, y: 118, vx: 0, vy: 50, inShooter: false, trail: [] };
  pb.stepPinball(state, idleInput, 1 / 60, () => 0.5);
  assert.equal(state.multiplier, 2);

  // Complete left drop-target bank -> triggers 2-ball Multiball
  state.targets[0].down = true;
  state.targets[1].down = true;
  state.balls[0] = { id: 1, x: 52, y: 330, vx: -400, vy: 0, inShooter: false, trail: [] };
  for (let i = 0; i < 5; i++) pb.stepPinball(state, idleInput, 1 / 60, () => 0.5);
  assert.equal(state.balls.length, 2, 'completing left bank should launch multiball');
});

test('ball save relaunches early drain and excess nudging tilts flippers', () => {
  const state = pb.createPinballState();
  state.ballSaveTimer = 6;
  state.balls[0] = { id: 1, x: 210, y: pb.TABLE_H + 30, vx: 0, vy: 300, inShooter: false, trail: [] };
  pb.stepPinball(state, idleInput, 1 / 60, () => 0.5);
  assert.equal(state.ballNumber, 1);
  assert.equal(state.balls.length, 1);
  assert.equal(state.balls[0].inShooter, true);

  // 3 rapid nudges trigger TILT
  pb.stepPinball(state, { ...idleInput, nudgeQueued: true }, 1 / 60, () => 0.5);
  pb.stepPinball(state, { ...idleInput, nudgeQueued: true }, 1 / 60, () => 0.5);
  pb.stepPinball(state, { ...idleInput, nudgeQueued: true }, 1 / 60, () => 0.5);
  assert.equal(state.tilted, true);

  // Drain after ballSaveTimer === 0 advances ball 1 -> 2 -> 3 -> over
  state.ballSaveTimer = 0;
  for (let b = 1; b <= 3; b++) {
    state.balls[0] = { id: b, x: 210, y: pb.TABLE_H + 30, vx: 0, vy: 300, inShooter: false, trail: [] };
    pb.stepPinball(state, idleInput, 1 / 60, () => 0.5);
  }
  assert.equal(state.over, true);
});
