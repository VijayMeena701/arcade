export const TABLE_W = 460;
export const TABLE_H = 760;
export const BALL_R = 10.5;
export const GRAVITY = 680;
export const MAX_SPEED = 1280;
export const SUBSTEPS = 10;

export interface Vec2 {
  x: number;
  y: number;
}

export interface WallSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  restitution?: number;
  oneWayNormal?: Vec2; // if set, only collides when ball moves against this normal
  isSlingshot?: 'left' | 'right';
}

export interface Bumper {
  id: number;
  x: number;
  y: number;
  r: number;
  points: number;
  flash: number;
}

export interface DropTarget {
  id: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  down: boolean;
  flash: number;
  bank: 'left' | 'right';
}

export interface RolloverLane {
  id: number;
  label: string;
  x: number;
  y: number;
  r: number;
  lit: boolean;
  cooldown: number;
}

export interface Flipper {
  side: 'left' | 'right';
  px: number;
  py: number;
  length: number;
  rBase: number;
  rTip: number;
  restAngle: number;
  activeAngle: number;
  angle: number;
  prevAngle: number;
  pressed: boolean;
}

export interface Ball {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  inShooter: boolean;
  trail: Vec2[];
}

export interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

export type PinballEventKind =
  | 'bumper'
  | 'slingshot'
  | 'flipper'
  | 'target'
  | 'bank'
  | 'lane'
  | 'spinner'
  | 'launch'
  | 'multiball'
  | 'save'
  | 'drain'
  | 'tilt';

export interface PinballInput {
  leftFlipper: boolean;
  rightFlipper: boolean;
  plungerHeld: boolean;
  nudgeQueued: boolean;
}

export interface PinballState {
  balls: Ball[];
  nextBallId: number;
  flippers: [Flipper, Flipper];
  walls: WallSegment[];
  bumpers: Bumper[];
  targets: DropTarget[];
  lanes: RolloverLane[];
  spinner: {
    x: number;
    y: number;
    halfWidth: number;
    angle: number;
    spinVel: number;
    accum: number;
    cooldown: number;
  };
  plunger: {
    x: number;
    yTop: number;
    yBottom: number;
    pull: number; // 0..1
    wasHeld: boolean;
  };
  kickbackLit: boolean;
  multiballReady: boolean;
  score: number;
  ballNumber: number;
  totalBalls: number;
  multiplier: number;
  bonusPool: number;
  ballSaveTimer: number;
  shake: number;
  nudgeMeter: number;
  tilted: boolean;
  statusMessage: string;
  messageTimer: number;
  over: boolean;
  sparks: Spark[];
  popups: FloatingText[];
  events: PinballEventKind[];
}

const buildArchSegments = (
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  startDeg: number,
  endDeg: number,
  steps: number,
): WallSegment[] => {
  const segs: WallSegment[] = [];
  for (let i = 0; i < steps; i++) {
    const a0 = ((startDeg + ((endDeg - startDeg) * i) / steps) * Math.PI) / 180;
    const a1 = ((startDeg + ((endDeg - startDeg) * (i + 1)) / steps) * Math.PI) / 180;
    segs.push({
      x1: cx + Math.cos(a0) * rx,
      y1: cy + Math.sin(a0) * ry,
      x2: cx + Math.cos(a1) * rx,
      y2: cy + Math.sin(a1) * ry,
      restitution: 0.12,
    });
  }
  return segs;
};

export const createTableWalls = (): WallSegment[] => {
  const walls: WallSegment[] = [];

  // Smooth top cabinet arch from left wall (x=14, y=225) around top (y=14) to right outer wall (x=446, y=225)
  walls.push(...buildArchSegments(230, 225, 216, 211, 180, 360, 30));

  // Outer left wall + drain corner funnel
  walls.push({ x1: 14, y1: 225, x2: 14, y2: 615, restitution: 0.55 });
  walls.push({ x1: 14, y1: 615, x2: 152, y2: 738, restitution: 0.4 });

  // Outer right shooter wall + shooter floor
  walls.push({ x1: 446, y1: 225, x2: 446, y2: 730, restitution: 0.5 });
  walls.push({ x1: 412, y1: 730, x2: 446, y2: 730, restitution: 0.3 });

  // Playfield inner right wall (separating shooter lane from main field)
  walls.push({ x1: 412, y1: 196, x2: 412, y2: 615, restitution: 0.55 });
  walls.push({ x1: 412, y1: 615, x2: 268, y2: 738, restitution: 0.4 });

  // One-way gate at top of shooter lane: seals right up to the arch so playfield balls cannot re-enter
  walls.push({
    x1: 412,
    y1: 196,
    x2: 392,
    y2: 84,
    restitution: 0.6,
    oneWayNormal: { x: -0.985, y: 0.175 },
  });

  // Top rollover lane dividers (3 lanes centered around x=210)
  walls.push({ x1: 148, y1: 92, x2: 148, y2: 146, restitution: 0.5 });
  walls.push({ x1: 192, y1: 88, x2: 192, y2: 146, restitution: 0.5 });
  walls.push({ x1: 236, y1: 88, x2: 236, y2: 146, restitution: 0.5 });
  walls.push({ x1: 280, y1: 92, x2: 280, y2: 146, restitution: 0.5 });

  // Left orbit guide curve (guides fast top shots around bumpers or down spinner lane)
  walls.push({ x1: 14, y1: 350, x2: 38, y2: 386, restitution: 0.5 });
  walls.push({ x1: 374, y1: 386, x2: 412, y2: 350, restitution: 0.5 });

  // Left inlane / outlane divider + feed rail to left flipper pivot (122, 668)
  walls.push({ x1: 50, y1: 500, x2: 50, y2: 604, restitution: 0.45 });
  walls.push({ x1: 50, y1: 604, x2: 122, y2: 668, restitution: 0.35 });

  // Right inlane / outlane divider + feed rail to right flipper pivot (290, 668)
  walls.push({ x1: 362, y1: 500, x2: 362, y2: 604, restitution: 0.45 });
  walls.push({ x1: 362, y1: 604, x2: 290, y2: 668, restitution: 0.35 });

  // Left triangular slingshot: active inward hypotenuse + passive back/bottom walls
  walls.push({ x1: 76, y1: 492, x2: 120, y2: 598, restitution: 0.85, isSlingshot: 'left' });
  walls.push({ x1: 76, y1: 492, x2: 76, y2: 586, restitution: 0.5 });
  walls.push({ x1: 76, y1: 586, x2: 120, y2: 598, restitution: 0.5 });

  // Right triangular slingshot: active inward hypotenuse + passive back/bottom walls
  walls.push({ x1: 336, y1: 492, x2: 292, y2: 598, restitution: 0.85, isSlingshot: 'right' });
  walls.push({ x1: 336, y1: 492, x2: 336, y2: 586, restitution: 0.5 });
  walls.push({ x1: 336, y1: 586, x2: 292, y2: 598, restitution: 0.5 });

  return walls;
};

const createBallInShooter = (id: number): Ball => ({
  id,
  x: 429,
  y: 650,
  vx: 0,
  vy: 0,
  inShooter: true,
  trail: [],
});

export const createPinballState = (): PinballState => {
  const deg = (d: number) => (d * Math.PI) / 180;
  return {
    balls: [createBallInShooter(1)],
    nextBallId: 2,
    flippers: [
      {
        side: 'left',
        px: 122,
        py: 668,
        length: 70,
        rBase: 9.5,
        rTip: 6.5,
        restAngle: deg(28),
        activeAngle: deg(-30),
        angle: deg(28),
        prevAngle: deg(28),
        pressed: false,
      },
      {
        side: 'right',
        px: 290,
        py: 668,
        length: 70,
        rBase: 9.5,
        rTip: 6.5,
        restAngle: deg(152),
        activeAngle: deg(210),
        angle: deg(152),
        prevAngle: deg(152),
        pressed: false,
      },
    ],
    walls: createTableWalls(),
    bumpers: [
      { id: 1, x: 152, y: 234, r: 23, points: 250, flash: 0 },
      { id: 2, x: 266, y: 234, r: 23, points: 250, flash: 0 },
      { id: 3, x: 209, y: 310, r: 23, points: 350, flash: 0 },
    ],
    targets: [
      { id: 1, x1: 32, y1: 254, x2: 46, y2: 278, down: false, flash: 0, bank: 'left' },
      { id: 2, x1: 32, y1: 286, x2: 46, y2: 310, down: false, flash: 0, bank: 'left' },
      { id: 3, x1: 32, y1: 318, x2: 46, y2: 342, down: false, flash: 0, bank: 'left' },
      { id: 4, x1: 382, y1: 254, x2: 368, y2: 278, down: false, flash: 0, bank: 'right' },
      { id: 5, x1: 382, y1: 286, x2: 368, y2: 310, down: false, flash: 0, bank: 'right' },
      { id: 6, x1: 382, y1: 318, x2: 368, y2: 342, down: false, flash: 0, bank: 'right' },
    ],
    lanes: [
      { id: 1, label: 'B', x: 170, y: 118, r: 14, lit: false, cooldown: 0 },
      { id: 2, label: 'O', x: 214, y: 115, r: 14, lit: false, cooldown: 0 },
      { id: 3, label: 'N', x: 258, y: 118, r: 14, lit: false, cooldown: 0 },
    ],
    spinner: {
      x: 56,
      y: 192,
      halfWidth: 26,
      angle: 0,
      spinVel: 0,
      accum: 0,
      cooldown: 0,
    },
    plunger: {
      x: 429,
      yTop: 662,
      yBottom: 722,
      pull: 0,
      wasHeld: false,
    },
    kickbackLit: true,
    multiballReady: false,
    score: 0,
    ballNumber: 1,
    totalBalls: 3,
    multiplier: 1,
    bonusPool: 0,
    ballSaveTimer: 0,
    shake: 0,
    nudgeMeter: 0,
    tilted: false,
    statusMessage: 'HOLD SPACE OR LAUNCH TO SHOOT',
    messageTimer: 3,
    over: false,
    sparks: [],
    popups: [],
    events: [],
  };
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

const addScore = (state: PinballState, basePoints: number, x: number, y: number, color: string) => {
  const multiballFactor = state.balls.length > 1 ? 2 : 1;
  const gained = Math.round(basePoints * state.multiplier * multiballFactor);
  state.score += gained;
  state.bonusPool += Math.round(basePoints * 0.25);
  state.popups.push({
    x,
    y: y - 10,
    text: `+${gained}`,
    color,
    life: 0.75,
  });
};

const emitSparks = (state: PinballState, x: number, y: number, color: string, count: number) => {
  for (let i = 0; i < count; i++) {
    const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
    const speed = 70 + Math.random() * 170;
    state.sparks.push({
      x,
      y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      life: 0.28 + Math.random() * 0.16,
      maxLife: 0.44,
      color,
    });
  }
  if (state.sparks.length > 90) state.sparks.splice(0, state.sparks.length - 90);
};

const setMessage = (state: PinballState, text: string, duration = 2.0) => {
  state.statusMessage = text;
  state.messageTimer = duration;
};

const collideBallWithSegment = (
  state: PinballState,
  ball: Ball,
  seg: WallSegment,
): boolean => {
  const dx = seg.x2 - seg.x1;
  const dy = seg.y2 - seg.y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return false;

  const t = clamp(((ball.x - seg.x1) * dx + (ball.y - seg.y1) * dy) / lenSq, 0, 1);
  const cx = seg.x1 + dx * t;
  const cy = seg.y1 + dy * t;
  const rx = ball.x - cx;
  const ry = ball.y - cy;
  const distSq = rx * rx + ry * ry;

  if (distSq >= BALL_R * BALL_R || distSq < 1e-9) return false;

  const dist = Math.sqrt(distSq);
  const nx = rx / dist;
  const ny = ry / dist;

  // One-way gate: ignore if ball approaches from the allowed side
  if (seg.oneWayNormal) {
    const align = nx * seg.oneWayNormal.x + ny * seg.oneWayNormal.y;
    if (align < 0) return false;
  }

  // Push ball out of wall penetration
  const overlap = BALL_R - dist;
  ball.x += nx * overlap;
  ball.y += ny * overlap;

  const vn = ball.vx * nx + ball.vy * ny;
  if (vn >= 0) return false;

  const restitution = seg.restitution ?? 0.5;
  ball.vx -= (1 + restitution) * vn * nx;
  ball.vy -= (1 + restitution) * vn * ny;

  if (seg.isSlingshot && !state.tilted && Math.abs(vn) > 65) {
    // Only kick on the inward playfield normal
    const kickSide = seg.isSlingshot === 'left' ? nx > 0.25 : nx < -0.25;
    if (kickSide) {
      ball.vx += nx * 360;
      ball.vy += ny * 260 - 110;
      state.shake = Math.max(state.shake, 3.5);
      addScore(state, 150, cx, cy, '#ff9f43');
      emitSparks(state, cx, cy, '#ff9f43', 7);
      state.events.push('slingshot');
    }
  }
  return true;
};

const collideBallWithFlipper = (
  state: PinballState,
  ball: Ball,
  flipper: Flipper,
  subDt: number,
): boolean => {
  const cos = Math.cos(flipper.angle);
  const sin = Math.sin(flipper.angle);
  const ex = flipper.px + cos * flipper.length;
  const ey = flipper.py + sin * flipper.length;

  const dx = ex - flipper.px;
  const dy = ey - flipper.py;
  const lenSq = dx * dx + dy * dy;
  const t = clamp(((ball.x - flipper.px) * dx + (ball.y - flipper.py) * dy) / lenSq, 0, 1);

  const cx = flipper.px + dx * t;
  const cy = flipper.py + dy * t;
  const fRadius = flipper.rBase + (flipper.rTip - flipper.rBase) * t;
  const minDist = BALL_R + fRadius;

  const rx = ball.x - cx;
  const ry = ball.y - cy;
  const distSq = rx * rx + ry * ry;
  if (distSq >= minDist * minDist || distSq < 1e-9) return false;

  const dist = Math.sqrt(distSq);
  const nx = rx / dist;
  const ny = ry / dist;

  ball.x += nx * (minDist - dist);
  ball.y += ny * (minDist - dist);

  const omega = (flipper.angle - flipper.prevAngle) / subDt;
  const rArm = t * flipper.length;
  // Velocity of contact point on rotating flipper: (-omega * r * sin, omega * r * cos)
  const surfVx = -omega * rArm * sin;
  const surfVy = omega * rArm * cos;

  const relVx = ball.vx - surfVx;
  const relVy = ball.vy - surfVy;
  const relVn = relVx * nx + relVy * ny;
  if (relVn >= 0) return false;

  const movingUp = Math.abs(omega) > 1.5;
  const restitution = movingUp ? 0.62 : 0.34;
  ball.vx -= (1 + restitution) * relVn * nx;
  ball.vy -= (1 + restitution) * relVn * ny;

  if (movingUp && !state.tilted) {
    // Extra crisp arcade flipper transfer
    ball.vx += surfVx * 0.28;
    ball.vy += surfVy * 0.28;
    state.events.push('flipper');
  }
  return true;
};

const spawnMultiball = (state: PinballState) => {
  if (state.balls.length >= 2) return;
  state.balls.push({
    id: state.nextBallId++,
    x: 209,
    y: 165,
    vx: (Math.random() - 0.5) * 180,
    vy: 260,
    inShooter: false,
    trail: [],
  });
  state.ballSaveTimer = Math.max(state.ballSaveTimer, 8);
  setMessage(state, 'MULTIBALL! 2× SCORING ACTIVE', 2.8);
  emitSparks(state, 209, 165, '#5ce1e6', 16);
  state.events.push('multiball');
};

export const rotateLanes = (state: PinballState, dir: -1 | 1) => {
  const len = state.lanes.length;
  const prevLit = state.lanes.map((l) => l.lit);
  for (let i = 0; i < len; i++) {
    const srcIdx = (i - dir + len) % len;
    state.lanes[i].lit = prevLit[srcIdx];
  }
};

export const stepPinball = (
  state: PinballState,
  input: PinballInput,
  dt: number,
  random: () => number = Math.random,
): void => {
  if (state.over) return;
  const clampedDt = Math.min(dt, 1 / 30);
  const subDt = clampedDt / SUBSTEPS;

  // Cooldowns & decays
  state.shake = Math.max(0, state.shake - clampedDt * 18);
  state.nudgeMeter = Math.max(0, state.nudgeMeter - clampedDt * 0.65);
  if (state.messageTimer > 0) state.messageTimer = Math.max(0, state.messageTimer - clampedDt);

  for (const b of state.bumpers) b.flash = Math.max(0, b.flash - clampedDt * 4.5);
  for (const t of state.targets) t.flash = Math.max(0, t.flash - clampedDt * 4.5);
  for (const l of state.lanes) l.cooldown = Math.max(0, l.cooldown - clampedDt);
  state.spinner.cooldown = Math.max(0, state.spinner.cooldown - clampedDt);

  if (state.ballSaveTimer > 0 && state.balls.some((b) => !b.inShooter)) {
    state.ballSaveTimer = Math.max(0, state.ballSaveTimer - clampedDt);
  }

  // Flipper input & lane cycling on rising edge
  const leftPressed = !state.tilted && input.leftFlipper;
  const rightPressed = !state.tilted && input.rightFlipper;
  if (leftPressed && !state.flippers[0].pressed) rotateLanes(state, -1);
  if (rightPressed && !state.flippers[1].pressed) rotateLanes(state, 1);
  state.flippers[0].pressed = leftPressed;
  state.flippers[1].pressed = rightPressed;

  // Table nudge
  if (input.nudgeQueued && !state.tilted) {
    state.nudgeMeter += 1.0;
    state.shake = Math.max(state.shake, 5.5);
    if (state.nudgeMeter >= 2.8) {
      state.tilted = true;
      state.flippers[0].pressed = false;
      state.flippers[1].pressed = false;
      setMessage(state, 'TILT! FLIPPERS LOCKED', 2.8);
      state.events.push('tilt');
    } else {
      for (const ball of state.balls) {
        if (!ball.inShooter) {
          ball.vy -= 140;
          ball.vx += (random() - 0.5) * 160;
        }
      }
      setMessage(state, state.nudgeMeter >= 1.8 ? 'DANGER — CAREFUL!' : 'NUDGE!', 1.1);
    }
  }

  // Plunger charge & release
  const shooterBall = state.balls.find((b) => b.inShooter && b.y > 600);
  if (input.plungerHeld) {
    state.plunger.pull = clamp(state.plunger.pull + clampedDt * 1.75, 0, 1);
    state.plunger.wasHeld = true;
  } else if (state.plunger.wasHeld) {
    const power = state.plunger.pull;
    state.plunger.pull = 0;
    state.plunger.wasHeld = false;
    if (shooterBall && power > 0.08) {
      shooterBall.vy = -(840 + power * 420 + (random() - 0.5) * 20);
      shooterBall.vx = (random() - 0.5) * 10;
      if (state.ballSaveTimer <= 0) state.ballSaveTimer = 10;
      setMessage(state, 'BALL IN PLAY!', 1.4);
      state.events.push('launch');
    }
  }

  // Spinner rotation & tick scoring
  if (Math.abs(state.spinner.spinVel) > 0.3) {
    const prevTurns = Math.floor(state.spinner.accum / Math.PI);
    state.spinner.angle += state.spinner.spinVel * clampedDt;
    state.spinner.accum += Math.abs(state.spinner.spinVel) * clampedDt;
    const newTurns = Math.floor(state.spinner.accum / Math.PI);
    if (newTurns > prevTurns && !state.tilted) {
      addScore(state, 150, state.spinner.x, state.spinner.y, '#64f0a3');
      state.events.push('spinner');
    }
    state.spinner.spinVel *= Math.pow(0.24, clampedDt);
  } else {
    state.spinner.spinVel = 0;
  }

  // Sub-stepped physics integration
  for (let step = 0; step < SUBSTEPS; step++) {
    // Advance flipper angles smoothly
    for (const f of state.flippers) {
      f.prevAngle = f.angle;
      const target = f.pressed ? f.activeAngle : f.restAngle;
      const rate = f.pressed ? 24 : 15; // rad/s
      const diff = target - f.angle;
      const maxDelta = rate * subDt;
      if (Math.abs(diff) <= maxDelta) f.angle = target;
      else f.angle += Math.sign(diff) * maxDelta;
    }

    const plungerY = state.plunger.yTop + state.plunger.pull * (state.plunger.yBottom - state.plunger.yTop);

    for (const ball of state.balls) {
      ball.vy += GRAVITY * subDt;
      ball.vx *= 0.9992;
      ball.vy *= 0.9992;

      const speedSq = ball.vx * ball.vx + ball.vy * ball.vy;
      if (speedSq > MAX_SPEED * MAX_SPEED) {
        const scale = MAX_SPEED / Math.sqrt(speedSq);
        ball.vx *= scale;
        ball.vy *= scale;
      }

      ball.x += ball.vx * subDt;
      ball.y += ball.vy * subDt;

      // Track whether ball exited shooter lane
      if (ball.inShooter && ball.x < 406) {
        ball.inShooter = false;
      }

      // Shooter plunger rest floor
      if (ball.x > 410 && ball.y + BALL_R > plungerY && ball.y < 735) {
        ball.y = plungerY - BALL_R;
        if (ball.vy > 0) ball.vy = -ball.vy * 0.25;
        ball.vx *= 0.9;
      }

      // Left outlane kickback shield
      if (state.kickbackLit && !state.tilted && ball.x < 48 && ball.y > 602 && ball.y < 632 && ball.vy > 0) {
        ball.vy = -820;
        ball.vx = 140;
        state.kickbackLit = false;
        state.shake = Math.max(state.shake, 4);
        addScore(state, 500, ball.x, ball.y, '#5ce1e6');
        emitSparks(state, ball.x, ball.y, '#5ce1e6', 10);
        setMessage(state, 'KICKBACK SAVED!', 1.8);
        state.events.push('save');
      }

      // Collide with static walls
      for (const wall of state.walls) {
        collideBallWithSegment(state, ball, wall);
      }

      // Collide with flippers
      for (const flipper of state.flippers) {
        collideBallWithFlipper(state, ball, flipper, subDt);
      }

      // Collide with pop bumpers
      for (const bumper of state.bumpers) {
        const dx = ball.x - bumper.x;
        const dy = ball.y - bumper.y;
        const minDist = BALL_R + bumper.r;
        const distSq = dx * dx + dy * dy;
        if (distSq < minDist * minDist && distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const ny = dy / dist;
          ball.x += nx * (minDist - dist);
          ball.y += ny * (minDist - dist);
          if (!state.tilted) {
            const kick = 520 + random() * 60;
            ball.vx = nx * kick;
            ball.vy = ny * kick;
            bumper.flash = 1;
            state.shake = Math.max(state.shake, 4.2);
            addScore(state, bumper.points, bumper.x, bumper.y, '#ffd447');
            emitSparks(state, bumper.x + nx * bumper.r, bumper.y + ny * bumper.r, '#ffd447', 9);
            state.events.push('bumper');
          } else {
            const vn = ball.vx * nx + ball.vy * ny;
            if (vn < 0) {
              ball.vx -= 1.4 * vn * nx;
              ball.vy -= 1.4 * vn * ny;
            }
          }
        }
      }

      // Collide with drop targets
      for (const target of state.targets) {
        if (target.down) continue;
        const hit = collideBallWithSegment(state, ball, {
          x1: target.x1,
          y1: target.y1,
          x2: target.x2,
          y2: target.y2,
          restitution: 0.72,
        });
        if (hit && !state.tilted) {
          target.down = true;
          target.flash = 1;
          const mx = (target.x1 + target.x2) / 2;
          const my = (target.y1 + target.y2) / 2;
          addScore(state, 500, mx, my, '#f472b6');
          emitSparks(state, mx, my, '#f472b6', 8);
          state.events.push('target');

          const bankTargets = state.targets.filter((t) => t.bank === target.bank);
          if (bankTargets.every((t) => t.down)) {
            for (const bt of bankTargets) bt.down = false;
            addScore(state, 3000, mx, my, '#5ce1e6');
            state.events.push('bank');
            if (target.bank === 'left') {
              if (state.balls.length < 2) spawnMultiball(state);
              else setMessage(state, 'LEFT BANK +3,000!', 1.8);
            } else {
              state.kickbackLit = true;
              setMessage(state, 'RIGHT BANK +3,000 · KICKBACK LIT!', 2.0);
            }
          }
        }
      }

      // Rollover lanes
      for (const lane of state.lanes) {
        if (lane.cooldown > 0) continue;
        const dx = ball.x - lane.x;
        const dy = ball.y - lane.y;
        if (dx * dx + dy * dy < (lane.r + BALL_R * 0.4) ** 2) {
          lane.cooldown = 0.45;
          if (!state.tilted) {
            lane.lit = true;
            addScore(state, 300, lane.x, lane.y, '#64f0a3');
            state.events.push('lane');
            if (state.lanes.every((l) => l.lit)) {
              for (const l of state.lanes) l.lit = false;
              state.multiplier = Math.min(6, state.multiplier + 1);
              addScore(state, 2000, 214, 118, '#ffd447');
              setMessage(state, `BONUS ${state.multiplier}× MULTIPLIER!`, 2.2);
            }
          }
        }
      }

      // Spinner trigger
      if (
        state.spinner.cooldown <= 0
        && Math.abs(ball.x - state.spinner.x) < state.spinner.halfWidth
        && Math.abs(ball.y - state.spinner.y) < 12
      ) {
        state.spinner.cooldown = 0.22;
        state.spinner.spinVel = clamp(-ball.vy * 0.065, -42, 42);
      }
    }
  }

  // Update ball trails & check drains
  const drainedIds: number[] = [];
  for (const ball of state.balls) {
    ball.trail.push({ x: ball.x, y: ball.y });
    if (ball.trail.length > 9) ball.trail.shift();
    if (ball.y - BALL_R > TABLE_H + 14) {
      drainedIds.push(ball.id);
    }
  }

  if (drainedIds.length > 0) {
    state.balls = state.balls.filter((b) => !drainedIds.includes(b.id));
    if (state.balls.length === 0) {
      if (state.ballSaveTimer > 0 && !state.tilted) {
        state.balls.push(createBallInShooter(state.nextBallId++));
        state.ballSaveTimer = 0;
        setMessage(state, 'BALL SAVED! SHOOT AGAIN', 2.2);
        state.events.push('save');
      } else {
        // End-of-ball bonus tally
        const bonus = state.tilted ? 0 : state.bonusPool * state.multiplier;
        if (bonus > 0) state.score += bonus;
        state.bonusPool = 0;
        state.multiplier = 1;
        state.tilted = false;
        state.nudgeMeter = 0;
        state.events.push('drain');

        if (state.ballNumber < state.totalBalls) {
          state.ballNumber += 1;
          state.kickbackLit = true;
          state.balls.push(createBallInShooter(state.nextBallId++));
          setMessage(
            state,
            bonus > 0 ? `BONUS +${bonus} · BALL ${state.ballNumber}` : `BALL ${state.ballNumber} READY`,
            2.4,
          );
        } else {
          state.over = true;
          setMessage(state, 'GAME OVER', 4.0);
        }
      }
    }
  }

  // Particles & floating text
  for (const spark of state.sparks) {
    spark.life -= clampedDt;
    spark.x += spark.vx * clampedDt;
    spark.y += spark.vy * clampedDt;
    spark.vy += 260 * clampedDt;
  }
  state.sparks = state.sparks.filter((s) => s.life > 0);

  for (const p of state.popups) {
    p.life -= clampedDt;
    p.y -= 28 * clampedDt;
  }
  state.popups = state.popups.filter((p) => p.life > 0);
};
