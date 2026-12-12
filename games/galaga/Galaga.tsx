import React, { useEffect, useRef, useState } from 'react';
import styles from './Galaga.module.css';

type Status = 'ready' | 'playing' | 'paused' | 'over';
type EType = 0 | 1 | 2; // 0 boss, 1 bee, 2 butterfly
type EState = 'form' | 'dive' | 'return' | 'beamApproach' | 'beamActive' | 'challenger';

const BEST_KEY = 'arcade-best-galaga';
const COLS = 8;

// formation rows top→bottom: [type, count centered, score]
const FORMATION: { type: EType; score: number; diveScore: number }[] = [
  { type: 0, score: 150, diveScore: 400 },
  { type: 1, score: 80, diveScore: 160 },
  { type: 1, score: 80, diveScore: 160 },
  { type: 2, score: 50, diveScore: 100 },
];

// Bitmap sprites — two animation frames per type
const FRAMES: Record<EType, [string[], string[]]> = {
  0: [
    [
      'X...XXXX...X',
      'XX..XXXX..XX',
      'XXXXXXXXXXXX',
      'XXX.XXXX.XXX',
      'XXXXXXXXXXXX',
      '..XX.XX.XX..',
      '.X..X..X..X.',
      '....X..X....',
    ],
    [
      'X...XXXX...X',
      'XX..XXXX..XX',
      'XXXXXXXXXXXX',
      'XXX.XXXX.XXX',
      'XXXXXXXXXXXX',
      '..XXX..XXX..',
      '.X..X..X..X.',
      '....X..X....',
    ],
  ],
  1: [
    [
      '.XX....XX.',
      'XXXXXXXXXX',
      'XXX.XX.XXX',
      'XXXXXXXXXX',
      '..XXXXXX..',
      '...X..X...',
      '..X.XX.X..',
    ],
    [
      '.XX....XX.',
      'XXXXXXXXXX',
      'XXX.XX.XXX',
      'XXXXXXXXXX',
      '..XXXXXX..',
      '....XX....',
      '...X..X...',
    ],
  ],
  2: [
    [
      'X..XXXX..X',
      'XX.XXXX.XX',
      'XXXXXXXXXX',
      '.XXXXXXXX.',
      '..X.XX.X..',
      '.X..XX..X.',
      'X........X',
    ],
    [
      'X..XXXX..X',
      'XX.XXXX.XX',
      'XXXXXXXXXX',
      '.XXXXXXXX.',
      '..X.XX.X..',
      '..X.XX.X..',
      '.X......X.',
    ],
  ],
};

const SPRITE_SHIP = [
  '000110000',
  '001110000',
  '011111000',
  '111111100',
  '111111110',
  '111111110',
  '111111110',
];
const ENEMY_COLORS = ['#ff6b6b', '#5cc8ff', '#ffb454'];

interface Enemy {
  type: EType;
  score: number;
  diveScore: number;
  col: number;
  row: number;
  homeX: number;
  homeY: number;
  x: number;
  y: number;
  state: EState;
  t: number;          // generic timer / return progress
  fireT: number;
  challengeT: number; // challenger lifetime
  runs: number;
  alive: boolean;
}

interface Bullet { x: number; y: number; vy: number; }
interface EBullet { x: number; y: number; vx: number; vy: number; }
interface Particle { x: number; y: number; vx: number; vy: number; life: number; color: string; }
interface Popup { x: number; y: number; text: string; life: number; color: string; }

interface G {
  W: number; H: number; u: number;
  enemies: Enemy[];
  swayT: number;
  formOX: number;
  cellW: number; cellH: number;
  shipX: number; shipY: number; shipW: number; shipH: number;
  ships: number;          // 1 or 2 (dual fighter)
  captured: boolean;      // player fighter captured by boss beam
  challenger: Enemy | null;
  pb: Bullet[];
  eb: EBullet[];
  fireCd: number;
  diveTimer: number;
  beamTimer: number;
  beamEnemy: Enemy | null;
  score: number;
  lives: number;
  stage: number;
  invincibleUntil: number;
  keys: { left: boolean; right: boolean };
  pointerX: number;
  firing: boolean;
  particles: Particle[];
  popups: Popup[];
}

type Api = {
  start: () => void;
  pause: () => void;
  mute: () => void;
  setPointer: (x: number) => void;
  key: (which: 'left' | 'right', down: boolean) => void;
  fire: (down: boolean) => void;
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const Galaga = () => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [stage, setStage] = useState(1);
  const [best, setBest] = useState(() => {
    try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; }
  });
  const [status, setStatus] = useState<Status>('ready');
  const [muted, setMuted] = useState(false);

  const statusRef = useRef<Status>('ready');
  const mutedRef = useRef(false);
  const bestRef = useRef(best);
  const audioRef = useRef<AudioContext | null>(null);
  const apiRef = useRef<Partial<Api>>({});

  const g = useRef<G>({
    W: 0, H: 0, u: 1,
    enemies: [],
    swayT: 0, formOX: 0,
    cellW: 0, cellH: 0,
    shipX: 0, shipY: 0, shipW: 0, shipH: 0,
    ships: 1, captured: false, challenger: null,
    pb: [], eb: [], fireCd: 0,
    diveTimer: 2, beamTimer: 16,
    beamEnemy: null,
    score: 0, lives: 3, stage: 1,
    invincibleUntil: 0,
    keys: { left: false, right: false },
    pointerX: -1, firing: false,
    particles: [], popups: [],
  });

  // ---------- audio ----------
  const ensureAudio = () => {
    if (!audioRef.current) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioRef.current = new Ctx();
    }
    if (audioRef.current.state === 'suspended') void audioRef.current.resume();
  };

  const playTone = (freqA: number, freqB: number, duration: number, type: OscillatorType = 'square', volume = 0.04) => {
    const ctx = audioRef.current;
    if (!ctx || mutedRef.current) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqA, ctx.currentTime);
    if (freqB !== freqA) osc.frequency.exponentialRampToValueAtTime(freqB, ctx.currentTime + duration);
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  };

  // ---------- engine ----------
  useEffect(() => {
    const G = g.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d') ?? null;

    const metrics = () => {
      G.shipW = G.u * 0.075;
      G.shipH = G.u * 0.055;
      G.shipY = G.H - G.u * 0.08;
      G.cellW = Math.min(G.u * 0.075, (G.W * 0.85) / COLS);
      G.cellH = G.cellW * 0.95;
    };

    const buildStage = () => {
      const enemies: Enemy[] = [];
      const gridW = COLS * G.cellW;
      const startX = (G.W - gridW) / 2;
      const baseY = G.u * 0.09 + Math.min(G.stage - 1, 6) * G.u * 0.025;
      const rowGap = G.cellH * 1.15;

      FORMATION.forEach((rowDef, r) => {
        const count = r === 0 ? 4 : COLS;
        const offset = (COLS - count) / 2;
        for (let i = 0; i < count; i++) {
          const col = Math.round(offset + i);
          const diving = Math.random() < 0.5;
          enemies.push({
            type: rowDef.type,
            score: diving ? rowDef.diveScore : rowDef.score,
            diveScore: rowDef.diveScore,
            col, row: r,
            homeX: startX + col * G.cellW,
            homeY: baseY + r * rowGap,
            x: 0, y: 0,
            state: 'form', t: 0, fireT: Math.random() * 2,
            challengeT: 0, runs: 0, alive: true,
          });
        }
      });
      // place at home
      for (const e of enemies) { e.x = e.homeX; e.y = e.homeY; }
      G.enemies = enemies;
      G.pb = [];
      G.eb = [];
      G.challenger = null;
      G.captured = false;
      G.ships = 1;
      G.beamEnemy = null;
      G.diveTimer = 1.5;
      G.beamTimer = 14 + Math.random() * 8;
    };

    const formationOffset = () => Math.sin(G.swayT * 0.9) * G.u * 0.05;

    const homePos = (e: Enemy) => ({ x: e.homeX + formationOffset(), y: e.homeY });

    const burst = (x: number, y: number, color: string, n = 12) => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = G.u * (0.08 + Math.random() * 0.3);
        G.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.4 + Math.random() * 0.4, color });
      }
    };

    const popup = (x: number, y: number, text: string, color: string) => {
      G.popups.push({ x, y, text, life: 0.9, color });
    };

    const gameOver = () => {
      if (statusRef.current === 'over') return;
      statusRef.current = 'over';
      setStatus('over');
      if (G.score > bestRef.current) {
        bestRef.current = G.score;
        setBest(G.score);
        try { localStorage.setItem(BEST_KEY, String(G.score)); } catch { /* ignore */ }
      }
      playTone(300, 50, 0.7, 'sawtooth', 0.06);
    };

    const killPlayer = () => {
      if (performance.now() < G.invincibleUntil) return;
      burst(G.shipX, G.shipY, '#4ade80', 18);
      playTone(250, 60, 0.4, 'sawtooth', 0.06);
      if (G.ships === 2) {
        // dual fighter loses one ship, keeps flying
        G.ships = 1;
        G.invincibleUntil = performance.now() + 1400;
        return;
      }
      G.lives -= 1;
      setLives(G.lives);
      G.invincibleUntil = performance.now() + 1400;
      if (G.lives <= 0) { gameOver(); return; }
      if (G.captured) {
        // captured fighter lost — challenger escapes
        G.captured = false;
        if (G.challenger) {
          G.challenger.state = 'return';
          G.challenger.t = 0;
          G.challenger = null;
        }
      }
    };

    const startGame = () => {
      ensureAudio();
      G.score = 0;
      G.lives = 3;
      G.stage = 1;
      setScore(0);
      setLives(3);
      setStage(1);
      metrics();
      buildStage();
      G.shipX = G.W / 2;
      G.invincibleUntil = 0;
      statusRef.current = 'playing';
      setStatus('playing');
      playTone(400, 900, 0.2, 'square', 0.05);
    };

    const togglePause = () => {
      if (statusRef.current === 'playing') {
        statusRef.current = 'paused';
        setStatus('paused');
        playTone(300, 200, 0.1, 'sine', 0.05);
      } else if (statusRef.current === 'paused') {
        statusRef.current = 'playing';
        setStatus('playing');
        playTone(300, 500, 0.1, 'sine', 0.05);
      }
    };

    const toggleMute = () => {
      mutedRef.current = !mutedRef.current;
      setMuted(mutedRef.current);
    };

    const shipXs = () => G.ships === 2
      ? [G.shipX - G.shipW * 0.95, G.shipX + G.shipW * 0.95]
      : [G.shipX];

    const fire = () => {
      if (statusRef.current !== 'playing' || G.captured || G.fireCd > 0) return;
      G.fireCd = 0.22;
      for (const sx of shipXs()) {
        if (G.pb.length >= 4) break;
        G.pb.push({ x: sx, y: G.shipY - G.shipH / 2 - 4, vy: -G.u * 1.0 });
      }
      playTone(900, 500, 0.07, 'square', 0.035);
    };

    const enemyFire = (e: Enemy, aimed = false) => {
      if (G.eb.length >= 6) return;
      const targets = G.captured ? [] : shipXs();
      const tx = aimed && targets.length ? targets[0] : e.x + (Math.random() - 0.5) * G.u * 0.15;
      const ty = G.captured ? G.H * 0.5 : G.shipY;
      const dx = tx - e.x, dy = ty - e.y;
      const len = Math.hypot(dx, dy) || 1;
      const sp = G.u * (0.3 + G.stage * 0.012);
      G.eb.push({
        x: e.x, y: e.y + G.cellH * 0.4,
        vx: (dx / len) * sp,
        vy: (dy / len) * sp,
      });
    };

    const startDive = (e: Enemy) => {
      e.state = 'dive';
      e.t = 0;
      e.fireT = 0;
    };

    apiRef.current = {
      start: startGame,
      pause: togglePause,
      mute: toggleMute,
      setPointer: (x: number) => { G.pointerX = x; },
      key: (which, down) => { G.keys[which] = down; },
      fire: (down: boolean) => { G.firing = down; if (down) fire(); },
    };

    // ---------- update ----------
    const update = (dt: number) => {
      metrics();
      const now = performance.now();
      G.swayT += dt;

      // Ship movement (hidden while captured)
      const keySpeed = G.H * 1.0;
      if (!G.captured) {
        if (G.keys.left) G.shipX -= keySpeed * dt;
        if (G.keys.right) G.shipX += keySpeed * dt;
        if (G.pointerX >= 0) G.shipX = G.pointerX;
      }
      G.shipX = clamp(G.shipX, G.shipW / 2 + 4, G.W - G.shipW / 2 - 4);

      G.fireCd -= dt;
      if (G.firing) fire();

      const stageSpeed = 1 + (G.stage - 1) * 0.12;

      // Enemy state machines
      for (const e of G.enemies) {
        if (!e.alive) continue;
        const home = homePos(e);

        if (e.state === 'form') {
          e.x = home.x; e.y = home.y;
        } else if (e.state === 'dive') {
          e.t += dt;
          // dive toward player's x while descending, slight weave
          const targetX = G.captured ? G.W / 2 : G.shipX;
          e.x += (targetX - e.x) * Math.min(1, dt * 1.6);
          e.x += Math.sin(e.t * 6) * G.u * 0.02 * dt * 60 * 0.016;
          e.y += G.u * 0.34 * stageSpeed * dt;
          e.fireT -= dt;
          if (e.fireT <= 0) {
            e.fireT = 0.5 + Math.random() * 0.5;
            enemyFire(e, Math.random() < 0.5);
          }
          if (e.y > G.H * 0.92) {
            e.state = 'return';
            e.t = 0;
          }
        } else if (e.state === 'return') {
          e.t += dt / 1.4;
          const k = Math.min(1, e.t);
          e.x += (home.x - e.x) * Math.min(1, dt * 3);
          e.y += (home.y - e.y) * Math.min(1, dt * 3);
          if (k >= 1 || (Math.abs(home.x - e.x) < 2 && Math.abs(home.y - e.y) < 2)) {
            e.state = 'form';
            e.x = home.x; e.y = home.y;
          }
        } else if (e.state === 'beamApproach') {
          const tx = clamp(G.shipX, G.u * 0.1, G.W - G.u * 0.1);
          e.x += (tx - e.x) * Math.min(1, dt * 1.2);
          e.y += (G.H * 0.34 - e.y) * Math.min(1, dt * 1.2);
          if (Math.abs(e.y - G.H * 0.34) < G.u * 0.01) {
            e.state = 'beamActive';
            e.t = 0;
            playTone(200, 800, 0.5, 'sine', 0.05);
          }
        } else if (e.state === 'beamActive') {
          e.t += dt;
          e.x += (clamp(G.shipX, G.u * 0.1, G.W - G.u * 0.1) - e.x) * Math.min(1, dt * 0.8);
          if (e.t > 3.2) {
            e.state = 'return';
            e.t = 0;
            G.beamEnemy = null;
          }
        } else if (e.state === 'challenger') {
          // handled separately below
        }
      }

      // Challenger AI — repeated aggressive dives at the player
      const ch = G.challenger;
      if (ch && ch.alive && ch.state === 'challenger') {
        ch.challengeT += dt;
        ch.t += dt;
        // continuous pursuit: seek player x, descend; wrap to top when below
        const tx = G.shipX + Math.sin(ch.challengeT * 1.3) * G.u * 0.12;
        ch.x += (tx - ch.x) * Math.min(1, dt * 2.2);
        ch.y += G.u * 0.3 * dt;
        ch.fireT -= dt;
        if (ch.fireT <= 0) {
          ch.fireT = 0.45;
          enemyFire(ch, true);
        }
        if (ch.y > G.H * 0.95) {
          ch.y = -G.cellH;
          ch.runs += 1;
          if (ch.challengeT > 11 || ch.runs > 4) {
            // escapes back to formation
            ch.state = 'return';
            ch.t = 0;
            G.challenger = null;
            if (G.captured) {
              G.captured = false;
              G.lives -= 1;
              setLives(G.lives);
              if (G.lives <= 0) { gameOver(); }
              else {
                G.ships = 1;
                G.invincibleUntil = performance.now() + 1400;
              }
            }
          }
        }
      }

      // Schedule dive runs
      G.diveTimer -= dt;
      if (G.diveTimer <= 0) {
        G.diveTimer = Math.max(0.7, 2.2 - G.stage * 0.15) * (0.7 + Math.random() * 0.6);
        const candidates = G.enemies.filter((e) => e.alive && (e.state === 'form') && !(e === G.beamEnemy));
        if (candidates.length) {
          const e = candidates[Math.floor(Math.random() * candidates.length)];
          startDive(e);
        }
      }

      // Schedule boss beam
      G.beamTimer -= dt;
      const bossAlive = G.enemies.some((e) => e.alive && e.type === 0 && e.state !== 'challenger');
      if (G.beamTimer <= 0 && bossAlive && !G.beamEnemy && !G.captured && G.challenger === null) {
        const bosses = G.enemies.filter((e) => e.alive && e.type === 0 && e.state === 'form');
        if (bosses.length) {
          const b = bosses[Math.floor(Math.random() * bosses.length)];
          b.state = 'beamApproach';
          G.beamEnemy = b;
          G.beamTimer = 16 + Math.random() * 10;
        } else {
          G.beamTimer = 5;
        }
      }

      // Tractor beam capture check
      const be = G.beamEnemy;
      if (be && be.alive && be.state === 'beamActive' && !G.captured) {
        const beamHalf = G.u * (0.04 + (G.H * 0.5 - be.y) / G.H * 0.1);
        if (Math.abs(G.shipX - be.x) < beamHalf && G.shipY > be.y + G.cellH) {
          // CAPTURED
          G.captured = true;
          G.ships = 1;
          be.state = 'challenger';
          be.challengeT = 0;
          be.runs = 0;
          be.t = 0;
          be.fireT = 0.5;
          G.challenger = be;
          G.beamEnemy = null;
          playTone(150, 900, 0.8, 'sawtooth', 0.06);
          popup(G.W / 2, G.H * 0.5, 'FIGHTER CAPTURED', '#ff6b6b');
        }
      }

      // Player bullets
      for (const b of G.pb) b.y += b.vy * dt;
      G.pb = G.pb.filter((b) => b.y > -10 && b.y < G.H + 10);

      // Enemy bullets (vx/vy are px/s vectors, y-down positive)
      for (const b of G.eb) {
        b.x += b.vx * dt;
        b.y += b.vy * dt;
      }
      G.eb = G.eb.filter((b) => b.y > -20 && b.y < G.H + 20 && b.x > -20 && b.x < G.W + 20);

      // --- collisions ---
      // player bullet vs enemy bullet (shoot them down, +10)
      for (const pb of G.pb) {
        for (const eb of G.eb) {
          if (Math.abs(pb.x - eb.x) < G.u * 0.012 && Math.abs(pb.y - eb.y) < G.u * 0.02) {
            pb.y = -999; eb.y = -999;
            G.score += 10;
            setScore(G.score);
            popup(eb.x, eb.y, '+10', '#5cc8ff');
            break;
          }
        }
      }

      // player bullets vs enemies
      for (const pb of G.pb) {
        if (pb.y < -50) continue;
        for (const e of G.enemies) {
          if (!e.alive) continue;
          const hw = G.cellW * 0.55, hh = G.cellH * 0.55;
          if (Math.abs(pb.x - e.x) < hw && Math.abs(pb.y - e.y) < hh) {
            e.alive = false;
            pb.y = -999;
            const diving = e.state === 'dive' || e.state === 'challenger' ? e.diveScore : e.score;
            G.score += diving;
            setScore(G.score);
            burst(e.x, e.y, ENEMY_COLORS[e.type], 14);
            popup(e.x, e.y, `+${diving}`, ENEMY_COLORS[e.type]);
            playTone(500 + e.type * 100, 150, 0.15, 'square', 0.05);
            if (e === G.beamEnemy) G.beamEnemy = null;
            if (e === G.challenger) {
              // rescued! dual fighter
              G.challenger = null;
              G.captured = false;
              G.ships = 2;
              G.score += 1000;
              setScore(G.score);
              popup(G.W / 2, G.H * 0.6, 'DUAL FIGHTER!', '#4ade80');
              playTone(400, 1600, 0.5, 'triangle', 0.07);
            }
            break;
          }
        }
      }

      // enemy bullets vs player ships
      if (!G.captured && now > G.invincibleUntil) {
        for (const eb of G.eb) {
          for (const sx of shipXs()) {
            if (Math.abs(eb.x - sx) < G.shipW * 0.5 && eb.y > G.shipY - G.shipH * 0.6 && eb.y < G.shipY + G.shipH * 0.6) {
              eb.y = -999;
              killPlayer();
              break;
            }
          }
          if (G.lives <= 0 || statusRef.current === 'over') break;
        }
      }

      // enemy bodies vs player
      if (!G.captured && now > G.invincibleUntil) {
        for (const e of G.enemies) {
          if (!e.alive || (e.state !== 'dive' && e.state !== 'challenger')) continue;
          for (const sx of shipXs()) {
            if (Math.abs(e.x - sx) < G.cellW * 0.5 && Math.abs(e.y - G.shipY) < G.cellH * 0.6) {
              e.alive = false;
              burst(e.x, e.y, ENEMY_COLORS[e.type], 14);
              killPlayer();
              break;
            }
          }
        }
      }

      // Stage clear
      if (G.enemies.every((e) => !e.alive)) {
        G.score += 500 * G.stage;
        setScore(G.score);
        popup(G.W / 2, G.H * 0.5, `STAGE ${G.stage} CLEAR`, '#4ade80');
        playTone(500, 1500, 0.4, 'triangle', 0.07);
        G.stage += 1;
        setStage(G.stage);
        buildStage();
        return;
      }

      // particles & popups
      for (const p of G.particles) {
        p.life -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += G.u * 0.5 * dt;
      }
      G.particles = G.particles.filter((p) => p.life > 0);
      for (const p of G.popups) {
        p.life -= dt;
        p.y -= G.u * 0.05 * dt;
      }
      G.popups = G.popups.filter((p) => p.life > 0);
    };

    // ---------- draw ----------
    const drawSprite = (sprite: string[], x: number, y: number, cell: number, color: string, alpha = 1) => {
      if (!ctx) return;
      ctx.fillStyle = color;
      ctx.globalAlpha = alpha;
      for (let r = 0; r < sprite.length; r++) {
        const row = sprite[r];
        for (let c = 0; c < row.length; c++) {
          if (row[c] === '1' || row[c] === 'X') ctx.fillRect(x + c * cell, y + r * cell, cell, cell);
        }
      }
      ctx.globalAlpha = 1;
    };

    function draw() {
      if (!ctx || !G.W || !G.H) return;
      const { W, H, u } = G;

      ctx.fillStyle = '#0d1a2b';
      ctx.fillRect(0, 0, W, H);

      ctx.strokeStyle = 'rgba(92,200,255,0.05)';
      ctx.lineWidth = 1;
      const step = u * 0.16;
      ctx.beginPath();
      for (let x = step; x < W; x += step) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
      for (let y = step; y < H; y += step) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
      ctx.stroke();

      // Tractor beam
      const be = G.beamEnemy;
      if (be && be.alive && be.state === 'beamActive') {
        const topHalf = u * 0.03;
        const botHalf = u * 0.11;
        const y0 = be.y + G.cellH * 0.5;
        const grad = ctx.createLinearGradient(0, y0, 0, H);
        grad.addColorStop(0, 'rgba(92,200,255,0.35)');
        grad.addColorStop(1, 'rgba(92,200,255,0.05)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(be.x - topHalf, y0);
        ctx.lineTo(be.x + topHalf, y0);
        ctx.lineTo(be.x + botHalf, H);
        ctx.lineTo(be.x - botHalf, H);
        ctx.closePath();
        ctx.fill();
      }

      // Enemies (2-frame animation)
      const frame = Math.floor(performance.now() / 350) % 2;
      for (const e of G.enemies) {
        if (!e.alive) continue;
        const frames = FRAMES[e.type];
        const sprite = e.state === 'challenger' ? frames[0] : frames[frame];
        const spriteCell = Math.min(G.cellW / sprite[0].length, G.cellH / sprite.length) * 0.95;
        const color = e.state === 'challenger' ? '#ff6b6b' : ENEMY_COLORS[e.type];
        drawSprite(sprite, e.x - (spriteCell * sprite[0].length) / 2, e.y - (spriteCell * sprite.length) / 2, spriteCell, color);
      }

      // Enemy bullets (red)
      ctx.fillStyle = '#ff6b6b';
      for (const b of G.eb) {
        if (b.y < -20 || b.y > H + 20) continue;
        ctx.fillRect(b.x - u * 0.004, b.y - u * 0.008, u * 0.008, u * 0.016);
      }

      // Player bullets (cyan)
      ctx.fillStyle = '#5cc8ff';
      for (const b of G.pb) {
        if (b.y < -50) continue;
        ctx.fillRect(b.x - u * 0.004, b.y - u * 0.012, u * 0.008, u * 0.024);
      }

      // Player ships (hidden while captured)
      if (!G.captured) {
        const invincible = performance.now() < G.invincibleUntil;
        const blink = !invincible || Math.floor(performance.now() / 90) % 2 === 0;
        if (blink) {
          const s = Math.min(G.shipW / 9, G.shipH / 7);
          for (const sx of shipXs()) {
            drawSprite(SPRITE_SHIP, sx - (s * 9) / 2, G.shipY - G.shipH / 2 - s, s, '#4ade80');
            ctx.fillStyle = '#ffb454';
            ctx.fillRect(sx - s * 0.5, G.shipY + G.shipH / 2 - s, s, s * 0.7);
          }
        }
      } else {
        // "captured" indicator
        ctx.fillStyle = '#ff6b6b';
        ctx.font = `${Math.max(10, u * 0.016)}px monospace`;
        ctx.textAlign = 'center';
        ctx.fillText('FIGHTER CAPTURED — SHOOT THE CHALLENGER', W / 2, H * 0.55);
        ctx.textAlign = 'left';
      }

      // Popups
      ctx.font = `${Math.max(10, u * 0.018)}px monospace`;
      ctx.textAlign = 'center';
      for (const p of G.popups) {
        ctx.globalAlpha = clamp(p.life * 1.6, 0, 1);
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, p.x, p.y);
      }
      ctx.globalAlpha = 1;
      ctx.textAlign = 'left';

      // Particles
      for (const p of G.particles) {
        ctx.globalAlpha = clamp(p.life * 2, 0, 1);
        ctx.fillStyle = p.color;
        const sz = u * 0.008;
        ctx.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
      }
      ctx.globalAlpha = 1;
    }

    // ---------- input ----------
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) {
        if (['ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
        return;
      }
      switch (e.key) {
        case 'ArrowLeft': case 'a': case 'A':
          e.preventDefault(); apiRef.current.key?.('left', true); break;
        case 'ArrowRight': case 'd': case 'D':
          e.preventDefault(); apiRef.current.key?.('right', true); break;
        case ' ': case 'z': case 'Z':
          e.preventDefault();
          if (statusRef.current === 'paused') togglePause();
          else { apiRef.current.fire?.(true); if (statusRef.current === 'ready' || statusRef.current === 'over') startGame(); }
          break;
        case 'p': case 'P': case 'Escape':
          if (statusRef.current === 'playing' || statusRef.current === 'paused') togglePause();
          break;
        case 'm': case 'M':
          toggleMute(); break;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') apiRef.current.key?.('left', false);
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') apiRef.current.key?.('right', false);
      if (e.key === ' ' || e.key === 'z' || e.key === 'Z') apiRef.current.fire?.(false);
    };

    const onVisibility = () => {
      if (document.hidden && statusRef.current === 'playing') togglePause();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    document.addEventListener('visibilitychange', onVisibility);

    // ---------- game loop ----------
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (statusRef.current === 'playing') update(dt);
      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // ---------- canvas sizing + pointer ----------
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const G = g.current;
      const first = !G.W;
      G.W = w;
      G.H = h;
      G.u = Math.min(w, h);
      G.shipW = G.u * 0.075;
      G.shipH = G.u * 0.055;
      G.shipY = h - G.u * 0.08;
      G.cellW = Math.min(G.u * 0.075, (w * 0.85) / COLS);
      G.cellH = G.cellW * 0.95;
      if (first) {
        G.shipX = w / 2;
        // Pre-build stage 1 for the ready screen
        const enemies: Enemy[] = [];
        const gridW = COLS * G.cellW;
        const startX = (w - gridW) / 2;
        const baseY = G.u * 0.09;
        const rowGap = G.cellH * 1.15;
        FORMATION.forEach((rowDef, r) => {
          const count = r === 0 ? 4 : COLS;
          const offset = (COLS - count) / 2;
          for (let i = 0; i < count; i++) {
            const col = Math.round(offset + i);
            enemies.push({
              type: rowDef.type, score: rowDef.score, diveScore: rowDef.diveScore,
              col, row: r, homeX: startX + col * G.cellW, homeY: baseY + r * rowGap,
              x: startX + col * G.cellW, y: baseY + r * rowGap,
              state: 'form', t: 0, fireT: 0, challengeT: 0, runs: 0, alive: true,
            });
          }
        });
        G.enemies = enemies;
      } else {
        G.shipX = clamp(G.shipX, G.shipW / 2, w - G.shipW / 2);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = wrap.getBoundingClientRect();
      apiRef.current.setPointer?.(e.clientX - rect.left);
    };
    const onPointerDown = (e: PointerEvent) => {
      const rect = wrap.getBoundingClientRect();
      apiRef.current.setPointer?.(e.clientX - rect.left);
      if (statusRef.current === 'playing') apiRef.current.fire?.(true);
      else if (statusRef.current === 'paused') apiRef.current.pause?.();
      else apiRef.current.start?.();
      void e;
    };
    const onPointerUp = () => apiRef.current.fire?.(false);

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    wrap.addEventListener('pointermove', onPointerMove);
    wrap.addEventListener('pointerdown', onPointerDown);
    wrap.addEventListener('pointerup', onPointerUp);
    wrap.addEventListener('pointercancel', onPointerUp);
    return () => {
      ro.disconnect();
      wrap.removeEventListener('pointermove', onPointerMove);
      wrap.removeEventListener('pointerdown', onPointerDown);
      wrap.removeEventListener('pointerup', onPointerUp);
      wrap.removeEventListener('pointercancel', onPointerUp);
    };
  }, []);

  const handleOverlayPointer = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if (status === 'ready' || status === 'over') apiRef.current.start?.();
  };

  return (
    <>
      <div className={styles.hud}>
        <div className={styles.stat}><span>Score</span><strong>{score}</strong></div>
        <div className={styles.stat}><span>Hi-Score</span><strong>{Math.max(best, score)}</strong></div>
        <div className={styles.stat}><span>Lives</span><strong>{lives}</strong></div>
        <div className={styles.stat}><span>Stage</span><strong>{stage}</strong></div>
        <button className={styles.soundBtn} onClick={() => apiRef.current.mute?.()}>[SND:{muted ? 'OFF' : 'ON'}]</button>
      </div>

      <div className={styles.wrap} ref={wrapRef}>
        <canvas ref={canvasRef} className={styles.canvas} />
        {status !== 'playing' && (
          <div className={styles.overlay} onPointerDown={handleOverlayPointer}>
            {status === 'ready' && (
              <>
                <div className={styles.overlayTitle}>GALAGA</div>
                <div className={styles.overlaySub}>Defend Earth from the swarm</div>
                <div className={styles.overlayHint}>←→/AD or DRAG to move · SPACE/Z or HOLD to fire · beware the tractor beam</div>
                <button className={styles.actionBtn} onClick={() => apiRef.current.start?.()}>Start</button>
              </>
            )}
            {status === 'paused' && (
              <>
                <div className={styles.overlayTitle}>Paused</div>
                <button className={styles.actionBtn} onClick={() => apiRef.current.pause?.()}>Resume</button>
                <div className={styles.overlayHint}>Press P to resume</div>
              </>
            )}
            {status === 'over' && (
              <>
                <div className={styles.overlayTitle}>Game Over</div>
                <div className={styles.overlaySub}>Score {score} · Stage {stage}</div>
                <button className={styles.actionBtn} onClick={() => apiRef.current.start?.()}>Play Again</button>
                <div className={styles.overlayHint}>Press Space or tap to retry</div>
              </>
            )}
          </div>
        )}
      </div>
    </>
  );
};

export default Galaga;
