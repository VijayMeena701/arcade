import React, { useEffect, useRef, useState } from 'react';
import { ARCADE_PAUSE_EVENT, HoldButton } from '@/components/arcade/mobile';
import pad from '@/components/arcade/TouchPad.module.css';
import styles from './Racer.module.css';

type Status = 'ready' | 'playing' | 'paused' | 'over';

const BEST_KEY = 'arcade-best-racer';
const LAPS = 3;
const AI_COUNT = 4;
const LEVELS = 3;
const DRAW_SEGS = 130;
const FOG_DENSITY = 2.2;

interface Seg {
  bend: number;             // heading change across segment (rad)
  curve: number;            // bend * segLen — lateral offset accumulation
  idx: number;              // track-space index (for dashes/decor)
}
interface AiCar {
  totalZ: number;           // unwrapped distance along track
  x: number;                // lateral offset, -1..1 (fraction of half road)
  speed: number;
  color: string;
  lane: number;
  wobble: number;
}
interface Decor { s: number; off: number; kind: 'tree' | 'tire' | 'rock'; size: number; }
interface Particle { x: number; y: number; vx: number; vy: number; life: number; color: string; }

interface G {
  W: number; H: number; u: number;
  segLen: number; roadW: number; camH: number; camDepth: number;
  segs: Seg[];
  trackLen: number;        // world units
  segCount: number;
  decor: Decor[];
  decorBySeg: Decor[][];
  cars: AiCar[];
  playerZ: number;          // unwrapped
  playerX: number;          // -1..1, 1 = right edge
  speed: number;
  steerVis: number;
  particles: Particle[];
  raceTime: number;
  level: number;
  totalScore: number;
  keys: { up: boolean; down: boolean; left: boolean; right: boolean };
}

type Api = {
  start: () => void;
  pause: () => void;
  mute: () => void;
  key: (which: 'up' | 'down' | 'left' | 'right', down: boolean) => void;
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerpColor = (a: [number, number, number], b: [number, number, number], t: number) =>
  `rgb(${Math.round(a[0] + (b[0] - a[0]) * t)},${Math.round(a[1] + (b[1] - a[1]) * t)},${Math.round(a[2] + (b[2] - a[2]) * t)})`;

const FOG_COLOR: [number, number, number] = [8, 17, 32];
const GRASS_A: [number, number, number] = [14, 28, 43];
const GRASS_B: [number, number, number] = [11, 23, 36];
const ROAD_A: [number, number, number] = [34, 51, 79];
const ROAD_B: [number, number, number] = [30, 46, 72];
const RUMBLE_A: [number, number, number] = [59, 74, 107];
const RUMBLE_B: [number, number, number] = [232, 244, 255];

// ---------- track layouts (normalized control points, closed Catmull-Rom loop) ----------
// Verified shapes: start/finish on a straight, distinct corners per track.
const LAYOUTS: [number, number][][] = [
  // Track 1 — fast sweeper circuit: straight start/finish, right sweeper,
  // chicane at bottom, left sweeper
  [
    [0.15, 0.84], [0.45, 0.84],
    [0.78, 0.66], [0.96, 0.36], [1.0, 0.02], [0.90, -0.32], [0.68, -0.56],
    [0.40, -0.74], [0.12, -0.62], [-0.20, -0.68], [-0.55, -0.62], [-0.84, -0.48],
    [-1.0, -0.22], [-0.96, 0.06], [-0.82, 0.28], [-0.76, 0.50], [-0.82, 0.72], [-0.55, 0.84], [-0.20, 0.84],
  ],
  // Track 2 — technical: tighter hairpin, extra left-side kink
  [
    [0.15, 0.84], [0.45, 0.84],
    [0.80, 0.62], [0.98, 0.30], [1.0, -0.06], [0.86, -0.38],
    [0.54, -0.70], [0.24, -0.70], [0.0, -0.52],
    [-0.34, -0.62], [-0.68, -0.56],
    [-0.94, -0.34], [-1.0, -0.04], [-0.86, 0.20], [-0.66, 0.32],
    [-0.86, 0.56], [-0.78, 0.78], [-0.55, 0.84], [-0.20, 0.84],
  ],
  // Track 3 — flowing: bigger sweepers, later braking zones
  [
    [0.15, 0.84], [0.45, 0.84],
    [0.82, 0.56], [0.98, 0.18], [0.94, -0.22], [0.76, -0.48],
    [0.48, -0.72], [0.20, -0.64], [0.0, -0.48],
    [-0.38, -0.62], [-0.74, -0.54],
    [-0.96, -0.28], [-1.0, 0.04], [-0.88, 0.28], [-0.70, 0.46],
    [-0.78, 0.78], [-0.55, 0.84], [-0.20, 0.84],
  ],
];

const Racer = () => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [position, setPosition] = useState(AI_COUNT + 1);
  const [lap, setLap] = useState(1);
  const [level, setLevel] = useState(1);
  const [timeMs, setTimeMs] = useState(0);
  const [totalScore, setTotalScore] = useState(0);
  const [best, setBest] = useState(() => {
    try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; }
  });
  const [status, setStatus] = useState<Status>('ready');
  const [muted, setMuted] = useState(false);
  const [result, setResult] = useState<{ pos: number; timeMs: number; levelScore: number } | null>(null);

  const statusRef = useRef<Status>('ready');
  const mutedRef = useRef(false);
  const bestRef = useRef(best);
  const audioRef = useRef<AudioContext | null>(null);
  const apiRef = useRef<Partial<Api>>({});

  const g = useRef<G>({
    W: 0, H: 0, u: 1,
    segLen: 1, roadW: 1, camH: 1, camDepth: 0.9,
    segs: [], trackLen: 0, segCount: 0,
    decor: [], decorBySeg: [],
    cars: [],
    playerZ: 0, playerX: 0, speed: 0, steerVis: 0,
    particles: [], raceTime: 0, level: 0, totalScore: 0,
    keys: { up: false, down: false, left: false, right: false },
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

    const segIndexAt = (z: number) => {
      const i = Math.floor(z / G.segLen);
      return ((i % G.segCount) + G.segCount) % G.segCount;
    };

    // ---------- track build ----------
    const buildTrack = (levelIdx: number) => {
      const u = G.u;
      G.segLen = u * 0.05;
      G.roadW = u * 0.18;
      G.camH = u * 0.3;
      G.segCount = 0;

      // dense Catmull-Rom samples -> heading profile -> per-segment bend.
      // In pseudo-3D the road is straight in world space; curvature lives
      // entirely in segment.curve, accumulated during projection.
      const ctrl = LAYOUTS[levelIdx].map(([nx, nz]) => [
        nx * u * 1.55,
        nz * u * 1.1,
      ] as [number, number]);
      const n = ctrl.length;
      const per = 40;
      const pts: { x: number; z: number }[] = [];
      for (let i = 0; i < n; i++) {
        const p0 = ctrl[(i - 1 + n) % n];
        const p1 = ctrl[i];
        const p2 = ctrl[(i + 1) % n];
        const p3 = ctrl[(i + 2) % n];
        for (let j = 0; j < per; j++) {
          const t = j / per;
          const t2 = t * t, t3 = t2 * t;
          pts.push({
            x: 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
            z: 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
          });
        }
      }
      const denseLen = pts.reduce((acc, p, i) => {
        if (i === 0) return 0;
        const q = pts[i - 1];
        return acc + Math.hypot(p.x - q.x, p.z - q.z);
      }, 0) + Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].z - pts[pts.length - 1].z);

      // resample headings uniformly by distance
      const count = Math.max(60, Math.floor(denseLen / G.segLen));
      G.segCount = count;
      G.segs = [];
      // precompute dense cumulative lengths
      const cum: number[] = [0];
      for (let i = 1; i < pts.length; i++) {
        cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
      }
      cum.push(denseLen); // closing edge
      // walk the dense polyline, emitting a heading every segLen of travel
      const pointAtDist = (dist: number) => {
        const d = ((dist % denseLen) + denseLen) % denseLen;
        let lo = 0;
        let hi = cum.length - 1;
        while (lo < hi - 1) {
          const mid = (lo + hi) >> 1;
          if (cum[mid] <= d) lo = mid;
          else hi = mid;
        }
        const a = pts[lo % pts.length];
        const b = pts[(lo + 1) % pts.length];
        const segD = cum[lo + 1] - cum[lo] || 1;
        const t = (d - cum[lo]) / segD;
        return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
      };
      // raw bend per segment, then box-blur so "straights" are actually straight
      const rawBends: number[] = [];
      for (let i = 0; i < count; i++) {
        const d0 = (i / count) * denseLen;
        const d1 = ((i + 1) / count) * denseLen;
        const d2 = ((i + 2) / count) * denseLen;
        const p1 = pointAtDist(d0);
        const p2 = pointAtDist(d1);
        const p3 = pointAtDist(d2);
        const h1 = Math.atan2(p2.x - p1.x, p2.z - p1.z);
        const h2 = Math.atan2(p3.x - p2.x, p3.z - p2.z);
        let bend = h2 - h1;
        while (bend > Math.PI) bend -= Math.PI * 2;
        while (bend < -Math.PI) bend += Math.PI * 2;
        rawBends.push(bend);
      }
      const SMOOTH = 5;
      for (let i = 0; i < count; i++) {
        let sum = 0;
        for (let k = -SMOOTH; k <= SMOOTH; k++) {
          sum += rawBends[((i + k) % count + count) % count];
        }
        let bend = sum / (SMOOTH * 2 + 1);
        if (Math.abs(bend) < 0.008) bend = 0; // true straights
        G.segs.push({ bend, curve: bend * G.segLen, idx: i });
      }
      G.trackLen = count * G.segLen;

      // roadside decor — lateral offset in world units, bucketed by segment
      G.decor = [];
      G.decorBySeg = Array.from({ length: count }, () => []);
      for (let i = 0; i < 80; i++) {
        const s = Math.random() * G.trackLen;
        const side = Math.random() < 0.5 ? -1 : 1;
        const offFrac = side * (1.5 + Math.random() * 1.6);
        const d: Decor = {
          s, off: offFrac * (G.roadW / 2),
          kind: Math.random() < 0.5 ? 'tree' : Math.random() < 0.78 ? 'tire' : 'rock',
          size: u * (0.025 + Math.random() * 0.03),
        };
        G.decor.push(d);
        G.decorBySeg[Math.floor(s / G.segLen) % count].push(d);
      }
    };

    const spawnCars = () => {
      const colors = ['#ff6b6b', '#ffb454', '#b78cff', '#4ade80'];
      G.cars = [];
      for (let i = 0; i < AI_COUNT; i++) {
        G.cars.push({
          totalZ: -(i + 1) * G.u * 0.16,
          x: (i % 2 === 0 ? -1 : 1) * (0.3 + i * 0.12),
          speed: 0,
          color: colors[i % colors.length],
          lane: (Math.random() - 0.5) * 0.7,
          wobble: Math.random() * Math.PI * 2,
        });
      }
    };

    const computePosition = () => {
      let pos = 1;
      for (const c of G.cars) if (c.totalZ > G.playerZ) pos++;
      return pos;
    };

    const finishRace = () => {
      const pos = computePosition();
      const time = G.raceTime;
      const levelScore = (AI_COUNT + 2 - pos) * 1000 + Math.max(0, Math.round((90 - time) * 12));
      G.totalScore += levelScore;
      setTotalScore(G.totalScore);
      if (G.totalScore > bestRef.current) {
        bestRef.current = G.totalScore;
        setBest(G.totalScore);
        try { localStorage.setItem(BEST_KEY, String(G.totalScore)); } catch { /* ignore */ }
      }
      setResult({ pos, timeMs: Math.round(time * 1000), levelScore });
      // advance to next track (wraps to track 1 after track 3)
      G.level = (G.level + 1) % LEVELS;
      statusRef.current = 'over';
      setStatus('over');
      playTone(500, 1500, 0.5, 'triangle', 0.07);
    };

    const startGame = (lvl?: number) => {
      ensureAudio();
      const lv = lvl ?? G.level;
      if (statusRef.current === 'over' && lv === 0) {
        G.totalScore = 0;
        setTotalScore(0);
      }
      G.level = lv;
      G.raceTime = 0;
      G.speed = 0;
      G.playerZ = -(AI_COUNT + 1) * G.u * 0.16; // grid slot at the back
      G.playerX = 0;
      G.steerVis = 0;
      G.particles = [];
      setResult(null);
      setPosition(AI_COUNT + 1);
      setLap(1);
      setLevel(lv + 1);
      setTimeMs(0);
      buildTrack(lv);
      spawnCars();
      statusRef.current = 'playing';
      setStatus('playing');
      playTone(400, 900, 0.25, 'square', 0.06);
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

    apiRef.current = {
      start: () => startGame(),
      pause: togglePause,
      mute: toggleMute,
      key: (which, down) => { G.keys[which] = down; },
    };

    // ---------- update ----------
    const maxSpeed = () => G.u * (0.5 + G.level * 0.02);

    const update = (dt: number) => {
      G.raceTime += dt;
      const u = G.u;
      const playerSegIdx = segIndexAt(G.playerZ);
      const playerSeg = G.segs[playerSegIdx];
      const speedPct = clamp(G.speed / maxSpeed(), 0, 1);
      const offroad = Math.abs(G.playerX) > 1;

      // ---- player physics ----
      const accel = u * 0.55;
      const brake = u * 1.0;
      if (G.keys.up) G.speed += accel * dt;
      else if (G.keys.down) G.speed -= brake * dt;
      else G.speed -= G.speed * 0.5 * dt;
      G.speed = clamp(G.speed, -u * 0.16, maxSpeed());
      if (offroad) G.speed -= G.speed * 2.4 * dt; // grass drag

      // steering
      const steer = (G.keys.left ? -1 : 0) + (G.keys.right ? 1 : 0);
      G.steerVis += (steer - G.steerVis) * Math.min(1, dt * 10);
      const steerRate = 1.5 * (0.35 + 0.9 * speedPct);
      G.playerX += steer * steerRate * dt * (G.speed >= 0 ? 1 : -1);
      G.playerX = clamp(G.playerX, -1.75, 1.75);

      // centrifugal drift — pushes outward only at high cornering speed
      G.playerX -= playerSeg.bend * speedPct * speedPct * 4.5 * dt * (G.speed >= 0 ? 1 : -1);

      // offroad dust
      if (offroad && Math.random() < 0.4) {
        G.particles.push({
          x: G.W / 2 + (Math.random() - 0.5) * u * 0.1,
          y: G.H * 0.9,
          vx: (Math.random() - 0.5) * u * 0.2,
          vy: -u * (0.05 + Math.random() * 0.15),
          life: 0.4, color: '#8a9bb5',
        });
      }

      G.playerZ += G.speed * dt;

      // lap / finish
      const lapNum = Math.floor(G.playerZ / G.trackLen) + 1;
      const newLap = clamp(lapNum, 1, LAPS);
      if (G.playerZ >= LAPS * G.trackLen) { finishRace(); return; }

      // ---- AI cars ----
      const baseAI = u * (0.4 + G.level * 0.015);
      for (const c of G.cars) {
        c.wobble += dt * 0.8;
        const gapFrac = (G.playerZ - c.totalZ) / G.trackLen;
        const rubber = clamp(1 + gapFrac * 1.6, 0.88, 1.18);
        const target = baseAI * (0.92 + ((c.lane + 1) / 2) * 0.16) * rubber;
        c.speed += (target - c.speed) * Math.min(1, dt * 1.2);
        c.totalZ += c.speed * dt;
        const targetX = c.lane * 0.45 + Math.sin(c.wobble) * 0.08;
        c.x += (targetX - c.x) * Math.min(1, dt * 1.5);
      }

      // ---- car-car bump (only when close ahead/behind) ----
      const carLen = u * 0.055;
      for (const c of G.cars) {
        let dz = c.totalZ - G.playerZ;
        dz = ((dz % G.trackLen) + G.trackLen) % G.trackLen;
        const behind = dz > G.trackLen / 2;
        const dist = behind ? dz - G.trackLen : dz;
        if (Math.abs(dist) < carLen && Math.abs(c.x - G.playerX) < 0.16) {
          const push = Math.sign(G.playerX - c.x) || 1;
          G.playerX = clamp(G.playerX + push * 0.25 * dt * 8, -1.75, 1.75);
          c.x = clamp(c.x - push * 0.2 * dt * 8, -0.9, 0.9);
          G.speed *= 1 - 0.4 * dt;
        }
      }

      // particles
      for (const p of G.particles) {
        p.life -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      G.particles = G.particles.filter((p) => p.life > 0);

      // ---- HUD sync ----
      const pos = computePosition();
      setPosition(pos);
      setLap(newLap);
      setTimeMs(Math.round(G.raceTime * 1000));
    };

    // ---------- projection ----------
    type Proj = { x: number; y: number; w: number; scale: number; camZ: number };
    const project = (px: number, py: number, pz: number, camX: number, camY: number, camZ: number): Proj => {
      const dx = px - camX;
      const dy = py - camY;
      const dz = pz - camZ;
      const s = G.camDepth / Math.max(dz, 0.001);
      return {
        x: G.W / 2 + s * dx * G.W / 2,
        y: G.H / 2 - s * dy * G.H / 2,
        w: s * G.roadW * G.W / 2,
        scale: s,
        camZ: dz,
      };
    };

    const poly = (pts: [number, number][]) => {
      if (!ctx) return;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
      ctx.fill();
    };

    const drawCarSprite = (x: number, bottomY: number, w: number, color: string, alpha: number) => {
      if (!ctx || w < 3) return;
      const h = w * 0.6;
      const y = bottomY - h;
      ctx.save();
      ctx.globalAlpha = alpha;
      // ground shadow
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath();
      ctx.ellipse(x, bottomY - h * 0.03, w * 0.55, h * 0.09, 0, 0, Math.PI * 2);
      ctx.fill();

      // wheels (behind body)
      ctx.fillStyle = '#070b12';
      const wy = y + h * 0.52;
      const ww = w * 0.17, wh = h * 0.42;
      ctx.fillRect(x - w * 0.56, wy, ww, wh);   // rear-left
      ctx.fillRect(x + w * 0.39, wy, ww, wh);   // rear-right
      // wheel hubs
      ctx.fillStyle = '#3a4a63';
      ctx.fillRect(x - w * 0.535, wy + wh * 0.3, ww * 0.4, wh * 0.4);
      ctx.fillRect(x + w * 0.415, wy + wh * 0.3, ww * 0.4, wh * 0.4);

      // main body — wide at bottom (diffuser), tapering to cabin
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x - w * 0.5, bottomY - h * 0.06);
      ctx.lineTo(x - w * 0.47, y + h * 0.5);
      ctx.lineTo(x - w * 0.38, y + h * 0.38);
      ctx.lineTo(x - w * 0.3, y + h * 0.3);
      ctx.lineTo(x - w * 0.24, y + h * 0.12);
      ctx.lineTo(x + w * 0.24, y + h * 0.12);
      ctx.lineTo(x + w * 0.3, y + h * 0.3);
      ctx.lineTo(x + w * 0.38, y + h * 0.38);
      ctx.lineTo(x + w * 0.47, y + h * 0.5);
      ctx.lineTo(x + w * 0.5, bottomY - h * 0.06);
      ctx.closePath();
      ctx.fill();
      // body shading stripe
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(x - w * 0.05, y + h * 0.14, w * 0.1, h * 0.62);

      // sidepods
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(x - w * 0.46, y + h * 0.42, w * 0.13, h * 0.3);
      ctx.fillRect(x + w * 0.33, y + h * 0.42, w * 0.13, h * 0.3);

      // cabin / engine cover
      ctx.fillStyle = 'rgba(8,17,32,0.92)';
      ctx.beginPath();
      ctx.ellipse(x, y + h * 0.24, w * 0.17, h * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();

      // rear wing — blade + endplates at the top (far edge)
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(x - w * 0.44, y + h * 0.02, w * 0.88, h * 0.06);
      ctx.fillRect(x - w * 0.44, y + h * 0.02, w * 0.05, h * 0.16);
      ctx.fillRect(x + w * 0.39, y + h * 0.02, w * 0.05, h * 0.16);
      // wing accent
      ctx.fillStyle = color;
      ctx.globalAlpha = alpha * 0.7;
      ctx.fillRect(x - w * 0.4, y + h * 0.045, w * 0.8, h * 0.025);
      ctx.globalAlpha = alpha;

      // taillight bar
      ctx.fillStyle = '#ff2d3f';
      ctx.fillRect(x - w * 0.3, y + h * 0.72, w * 0.6, h * 0.07);
      ctx.fillStyle = 'rgba(255,80,100,0.6)';
      ctx.fillRect(x - w * 0.26, y + h * 0.735, w * 0.52, h * 0.03);

      // exhausts
      ctx.fillStyle = '#141c2c';
      ctx.beginPath();
      ctx.arc(x - w * 0.12, bottomY - h * 0.1, w * 0.035, 0, Math.PI * 2);
      ctx.arc(x + w * 0.12, bottomY - h * 0.1, w * 0.035, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const drawDecorSprite = (kind: Decor['kind'], x: number, bottomY: number, size: number, alpha: number) => {
      if (!ctx || size < 2) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      if (kind === 'tree') {
        // round bush/blob — reads better at distance than a triangle
        ctx.fillStyle = '#0f2a1c';
        ctx.beginPath();
        ctx.arc(x, bottomY - size * 0.45, size * 0.55, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1d5c3a';
        ctx.beginPath();
        ctx.arc(x - size * 0.1, bottomY - size * 0.55, size * 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#2a7a4e';
        ctx.beginPath();
        ctx.arc(x - size * 0.18, bottomY - size * 0.62, size * 0.18, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'tire') {
        ctx.fillStyle = '#232c3d';
        ctx.beginPath();
        ctx.arc(x, bottomY - size * 0.4, size * 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0d1420';
        ctx.beginPath();
        ctx.arc(x, bottomY - size * 0.4, size * 0.22, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#26334a';
        ctx.beginPath();
        ctx.ellipse(x, bottomY - size * 0.3, size * 0.55, size * 0.35, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    interface SpriteJob { depth: number; draw: () => void; }
    interface RoadSlice {
      gi: number;
      fog: number;
      cx1: number; cx2: number;
      w1: number; w2: number;
      y1: number; y2: number;
    }

    function draw() {
      if (!ctx || !G.W || !G.H || !G.segCount) return;
      const { W, H } = G;
      ctx.fillStyle = '#081120';
      ctx.fillRect(0, 0, W, H);

      const camY = G.camH;
      const playerCamDist = (G.camDepth * camY) / 0.88;
      const camZ = G.playerZ - playerCamDist;
      const baseIdx = Math.floor(camZ / G.segLen);
      const basePct = (camZ - baseIdx * G.segLen) / G.segLen;
      const camX = G.playerX * (G.roadW / 2);

      let x = 0;
      let dx = -(G.segs[((baseIdx % G.segCount) + G.segCount) % G.segCount].curve * basePct);
      const slices: RoadSlice[] = [];
      const sprites: SpriteJob[] = [];

      const halfW = G.roadW / 2;
      const carWorldW = G.roadW * 0.32;
      const drawDistWorld = DRAW_SEGS * G.segLen;

      for (let k = 0; k < DRAW_SEGS; k++) {
        const gi = ((baseIdx + k) % G.segCount + G.segCount) % G.segCount;
        const seg = G.segs[gi];
        const worldZ1 = (baseIdx + k) * G.segLen;
        const worldZ2 = worldZ1 + G.segLen;

        // road center is always worldX=0; curve accumulation bends it visually
        const p1 = project(0, 0, Math.max(worldZ1, camZ + 0.4), camX - x, camY, camZ);
        const p2 = project(0, 0, worldZ2, camX - x - dx, camY, camZ);
        x += dx;
        dx += seg.curve;

        if (worldZ2 - camZ <= G.camDepth || p2.y >= p1.y || p2.y >= H) continue;

        const fog = Math.min(1, Math.pow(k / DRAW_SEGS, 2) * FOG_DENSITY);
        const y1 = Math.min(H, Math.ceil(p1.y));
        const y2 = Math.max(0, Math.floor(p2.y));
        if (y1 > y2) {
          slices.push({ gi, fog, cx1: p1.x, cx2: p2.x, w1: p1.w, w2: p2.w, y1, y2 });
        }

        // ---- sprites on this segment ----
        const segDepth = worldZ2 - camZ;
        const alpha = 1 - fog;
        const collect = (kind: 'car' | 'tree' | 'tire' | 'rock', offX: number, color: string, sizeScale: number, depth = segDepth) => {
          if (p1.y > H * 1.25) return;
          const sx = p1.x + p1.scale * offX * (W / 2);
          if (sx < -W * 0.3 || sx > W * 1.3) return;
          sprites.push({
            depth,
            draw: () => {
              if (kind === 'car') {
                const dw = carWorldW * p1.scale * (W / 2);
                drawCarSprite(sx, p1.y, dw, color, alpha);
              } else {
                const ds = sizeScale * p1.scale * (W / 2);
                drawDecorSprite(kind as Decor['kind'], sx, p1.y, ds, alpha);
              }
            },
          });
        };

        // AI cars whose unwrapped position falls inside this segment window
        for (const c of G.cars) {
          const carIdx = Math.floor((((c.totalZ % G.trackLen) + G.trackLen) % G.trackLen) / G.segLen);
          if (carIdx !== gi) continue;
          const dzRaw = c.totalZ - camZ;
          if (dzRaw <= G.camDepth || dzRaw > drawDistWorld) continue;
          collect('car', c.x * halfW, c.color, 1, dzRaw);
        }

        // decor
        for (const d of G.decorBySeg[gi]) {
          collect(d.kind, d.off, '', d.size);
        }
      }

      // draw road far -> near so nearer segments cleanly cover integer-snapped seams
      for (let i = slices.length - 1; i >= 0; i--) {
        const { gi, fog, cx1, cx2, w1, w2, y1, y2 } = slices[i];
        const band = Math.floor(gi / 3) % 2 === 0;
        const grass = lerpColor(band ? GRASS_A : GRASS_B, FOG_COLOR, fog);
        const road = lerpColor(band ? ROAD_A : ROAD_B, FOG_COLOR, fog);
        const rc = lerpColor(band ? RUMBLE_A : RUMBLE_B, FOG_COLOR, fog);
        const laneAlpha = 0.4 * (1 - fog);

        ctx.fillStyle = grass;
        ctx.fillRect(0, y2, W, y1 - y2);

        const r1 = w1 * 0.14, r2 = w2 * 0.14;
        const roadHalf1 = w1 / 2, roadHalf2 = w2 / 2;

        ctx.fillStyle = rc;
        poly([
          [cx1 - roadHalf1 - r1, y1], [cx1 - roadHalf1, y1],
          [cx2 - roadHalf2, y2], [cx2 - roadHalf2 - r2, y2],
        ]);
        poly([
          [cx1 + roadHalf1, y1], [cx1 + roadHalf1 + r1, y1],
          [cx2 + roadHalf2 + r2, y2], [cx2 + roadHalf2, y2],
        ]);

        ctx.fillStyle = road;
        poly([
          [cx1 - roadHalf1, y1], [cx1 + roadHalf1, y1],
          [cx2 + roadHalf2, y2], [cx2 - roadHalf2, y2],
        ]);

        if (band && laneAlpha > 0.02) {
          ctx.fillStyle = `rgba(232,244,255,${laneAlpha.toFixed(3)})`;
          const lw1 = Math.max(w1 * 0.012, 0.6);
          const lw2 = Math.max(w2 * 0.012, 0.6);
          poly([
            [cx1 - lw1, y1], [cx1 + lw1, y1],
            [cx2 + lw2, y2], [cx2 - lw2, y2],
          ]);
        }

        if (gi === 0) {
          const cols = 10, rows = 2;
          for (let ci = 0; ci < cols; ci++) {
            for (let ri = 0; ri < rows; ri++) {
              const ry0 = y1 + (y2 - y1) * (ri / rows);
              const ry1 = y1 + (y2 - y1) * ((ri + 1) / rows);
              const lx0 = cx1 - roadHalf1 + (w1 / cols) * ci;
              const lx1 = cx1 - roadHalf1 + (w1 / cols) * (ci + 1);
              const rx0 = cx2 - roadHalf2 + (w2 / cols) * ci;
              const rx1 = cx2 - roadHalf2 + (w2 / cols) * (ci + 1);
              ctx.fillStyle = (ci + ri) % 2 === 0 ? 'rgba(232,244,255,0.9)' : 'rgba(10,20,32,0.9)';
              poly([[lx0, ry0], [lx1, ry0], [rx1, ry1], [rx0, ry1]]);
            }
          }
        }
      }

      // draw sprites far -> near, with player car ordered at playerCamDist
      sprites.sort((a, b) => b.depth - a.depth);
      let si = 0;
      while (si < sprites.length && sprites[si].depth > playerCamDist) {
        sprites[si].draw();
        si++;
      }

      // ---- player car — camera follows the car, subtle tilt on steering ----
      const pw = G.u * 0.16;
      const px = W / 2 + G.steerVis * G.u * 0.012;
      const py = H * 0.94;
      drawCarSprite(px, py, pw, '#5cc8ff', 1);
      // engine glow
      if (G.speed > 1) {
        ctx.fillStyle = 'rgba(92,200,255,0.5)';
        const flick = 0.6 + Math.random() * 0.4;
        ctx.fillRect(px - pw * 0.08, py - pw * 0.1 * flick, pw * 0.16, pw * 0.1 * flick);
      }

      while (si < sprites.length) {
        sprites[si].draw();
        si++;
      }

      // speed lines at high speed
      if (speedPctForLines() > 0.75) {
        ctx.strokeStyle = 'rgba(232,244,255,0.12)';
        ctx.lineWidth = 1;
        for (let i = 0; i < 8; i++) {
          const lx = (i * 97 + performance.now() * 0.4) % W;
          ctx.beginPath();
          ctx.moveTo(lx, H * 0.15 + (i % 3) * H * 0.1);
          ctx.lineTo(lx, H * 0.15 + (i % 3) * H * 0.1 + H * 0.12);
          ctx.stroke();
        }
      }

      function speedPctForLines() {
        return clamp(G.speed / maxSpeed(), 0, 1);
      }

      // dust particles (screen space)
      for (const p of G.particles) {
        ctx.globalAlpha = clamp(p.life * 2.4, 0, 1);
        ctx.fillStyle = p.color;
        const sz = G.u * 0.006;
        ctx.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
      }
      ctx.globalAlpha = 1;

      // level banner
      if (statusRef.current === 'playing' && G.raceTime < 1.2) {
        ctx.fillStyle = '#5cc8ff';
        ctx.font = `700 ${G.u * 0.07}px monospace`;
        ctx.textAlign = 'center';
        ctx.fillText(`TRACK ${G.level + 1}`, W / 2, H * 0.32);
        ctx.font = `600 ${G.u * 0.04}px monospace`;
        ctx.fillStyle = 'rgba(232,244,255,0.7)';
        ctx.fillText(`${LAPS} LAPS · ${AI_COUNT} RIVALS`, W / 2, H * 0.38);
        ctx.textAlign = 'left';
      }
    }

    // ---------- input ----------
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) {
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
        return;
      }
      switch (e.key) {
        case 'ArrowUp': case 'w': case 'W':
          e.preventDefault(); G.keys.up = true; break;
        case 'ArrowDown': case 's': case 'S':
          e.preventDefault(); G.keys.down = true; break;
        case 'ArrowLeft': case 'a': case 'A':
          e.preventDefault(); G.keys.left = true; break;
        case 'ArrowRight': case 'd': case 'D':
          e.preventDefault(); G.keys.right = true; break;
        case ' ': case 'z': case 'Z':
          e.preventDefault();
          if (statusRef.current === 'paused') togglePause();
          else if (statusRef.current === 'ready' || statusRef.current === 'over') startGame();
          break;
        case 'p': case 'P': case 'Escape':
          if (statusRef.current === 'playing' || statusRef.current === 'paused') togglePause();
          break;
        case 'm': case 'M':
          toggleMute(); break;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') G.keys.up = false;
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') G.keys.down = false;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') G.keys.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') G.keys.right = false;
    };

    const clearKeys = () => {
      G.keys.up = false;
      G.keys.down = false;
      G.keys.left = false;
      G.keys.right = false;
    };

    const onVisibility = () => {
      if (document.hidden) {
        clearKeys();
        if (statusRef.current === 'playing') togglePause();
      }
    };

    const onPauseRequest = () => {
      clearKeys();
      if (statusRef.current === 'playing') togglePause();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearKeys);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener(ARCADE_PAUSE_EVENT, onPauseRequest);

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

    // demo mode (?demo): auto-start and hold throttle for screenshots/preview
    if (new URLSearchParams(window.location.search).has('demo')) {
      setTimeout(() => {
        startGame();
        G.keys.up = true;
      }, 300);
    }

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearKeys);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener(ARCADE_PAUSE_EVENT, onPauseRequest);
    };
  }, []);

  // ---------- canvas sizing ----------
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
      G.W = w;
      G.H = h;
      G.u = Math.min(w, h);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  const fmtTime = (ms: number) => {
    const m = Math.floor(ms / 60000);
    const s = Math.floor((ms % 60000) / 1000);
    const t = Math.floor((ms % 1000) / 100);
    return `${m}:${String(s).padStart(2, '0')}.${t}`;
  };

  const handleOverlayPointer = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if (status === 'ready' || status === 'over') apiRef.current.start?.();
    else if (status === 'paused') apiRef.current.pause?.();
  };

  const nextLevel = () => {
    apiRef.current.start?.(); // G.level was already advanced by finishRace
  };

  return (
    <>
      <div className={styles.hud}>
        <div className={styles.stat}><span>Pos</span><strong>{position}/{AI_COUNT + 1}</strong></div>
        <div className={styles.stat}><span>Lap</span><strong>{Math.min(lap, LAPS)}/{LAPS}</strong></div>
        <div className={styles.stat}><span>Time</span><strong>{fmtTime(result ? result.timeMs : timeMs)}</strong></div>
        <div className={styles.stat}><span>Track</span><strong>{level}/3</strong></div>
        <div className={styles.stat}><span>Score</span><strong>{totalScore}</strong></div>
        <div className={styles.stat}><span>Hi</span><strong>{best}</strong></div>
        <div className={styles.hudButtons}>
          <button className={styles.soundBtn} onClick={() => apiRef.current.pause?.()} disabled={status !== 'playing' && status !== 'paused'}>
            {status === 'paused' ? '[RESUME]' : '[PAUSE]'}
          </button>
          <button className={styles.soundBtn} onClick={() => apiRef.current.mute?.()}>[SND:{muted ? 'OFF' : 'ON'}]</button>
        </div>
      </div>

      <div className={styles.wrap} ref={wrapRef}>
        <canvas ref={canvasRef} className={styles.canvas} />
        {status === 'playing' && (
          <div className={pad.overlayPad}>
            <div className={pad.cluster}>
              <HoldButton className={pad.btn} label="Steer left" onHold={(d) => apiRef.current.key?.('left', d)}>&#9664;</HoldButton>
              <HoldButton className={pad.btn} label="Steer right" onHold={(d) => apiRef.current.key?.('right', d)}>&#9654;</HoldButton>
            </div>
            <div className={pad.cluster}>
              <HoldButton className={`${pad.btn} ${pad.btnText}`} label="Brake" onHold={(d) => apiRef.current.key?.('down', d)}>BRK</HoldButton>
              <HoldButton className={`${pad.btn} ${pad.btnWide} ${pad.btnText}`} label="Gas" onHold={(d) => apiRef.current.key?.('up', d)}>GAS</HoldButton>
            </div>
          </div>
        )}
        {status !== 'playing' && (
          <div className={styles.overlay} onPointerDown={handleOverlayPointer}>
            {status === 'ready' && (
              <>
                <div className={styles.overlayTitle}>TOP RACER</div>
                <div className={styles.overlaySub}>3 tracks · 3 laps each · {AI_COUNT} rivals</div>
                <div className={styles.overlayHint}>↑ GAS · ↓ BRAKE · ←→ STEER · corner wide or go slow</div>
                <div className={styles.touchHint}>Left thumb steers · right thumb holds GAS / BRK</div>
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
            {status === 'over' && result && (
              <>
                <div className={styles.overlayTitle}>P{result.pos}</div>
                <div className={styles.overlaySub}>
                  Track {level} · {fmtTime(result.timeMs)} · +{result.levelScore} pts
                </div>
                <div className={styles.overlaySub}>Total: {totalScore}</div>
                <button className={styles.actionBtn} onClick={nextLevel}>
                  {level < LEVELS ? `Next Track (${level + 1}/3)` : 'Race Again'}
                </button>
                <div className={styles.overlayHint}>Press Space or tap to continue</div>
              </>
            )}
          </div>
        )}
      </div>

    </>
  );
};

export default Racer;
