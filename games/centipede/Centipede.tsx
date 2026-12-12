import React, { useEffect, useRef, useState } from 'react';
import styles from './Centipede.module.css';

type Status = 'ready' | 'playing' | 'paused' | 'over';

const BEST_KEY = 'arcade-best-centipede';
const COLS = 22;
const ROWS = 14;          // mushroom field rows (top ~80%)
const ZONE_ROW = 11;      // rows >= this = player zone (no mushrooms)
const MAX_MUSH_HP = 4;

interface Mushroom { col: number; row: number; hp: number; }
interface Segment {
  x: number; y: number;
  isHead: boolean;
  row: number;      // quantized field row (heads only meaningful)
  dir: number;      // +1/-1 (heads)
  dive: boolean;    // head in player-zone dive mode
}
interface Critter { x: number; y: number; vx: number; vy: number; t: number; kind: 'flea' | 'spider'; score: number; }
interface Bullet { x: number; y: number; }
interface Particle { x: number; y: number; vx: number; vy: number; life: number; color: string; }
interface Popup { x: number; y: number; text: string; life: number; color: string; }

interface G {
  W: number; H: number; u: number;
  cw: number; ch: number; fieldH: number;
  shipX: number; shipY: number; shipW: number;
  segs: Segment[];
  mushrooms: Mushroom[];
  mushGrid: (Mushroom | null)[][]; // [row][col]
  critters: Critter[];
  bullets: Bullet[];
  fireCd: number;
  fleaTimer: number;
  spiderTimer: number;
  speed: number;
  score: number;
  lives: number;
  stage: number;
  invincibleUntil: number;
  keys: { left: boolean; right: boolean };
  pointerX: number;
  particles: Particle[];
  popups: Popup[];
  animT: number;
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

const Centipede = () => {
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
  const firingRef = useRef(false);

  const g = useRef<G>({
    W: 0, H: 0, u: 1, cw: 0, ch: 0, fieldH: 0,
    shipX: 0, shipY: 0, shipW: 0,
    segs: [], mushrooms: [], mushGrid: [],
    critters: [], bullets: [], fireCd: 0,
    fleaTimer: 6, spiderTimer: 9,
    speed: 0,
    score: 0, lives: 3, stage: 1,
    invincibleUntil: 0,
    keys: { left: false, right: false },
    pointerX: -1, particles: [], popups: [], animT: 0,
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
      G.fieldH = G.H * 0.8;
      G.cw = G.W / COLS;
      G.ch = G.fieldH / ROWS;
      G.shipW = G.u * 0.07;
      G.shipY = G.H * 0.92;
      G.speed = G.u * 0.11 * (1 + (G.stage - 1) * 0.1);
    };

    const rowY = (r: number) => r * G.ch + G.ch * 0.5;

    const mushAt = (col: number, row: number): Mushroom | null => {
      if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return null;
      return G.mushGrid[row]?.[col] ?? null;
    };

    const addMushroom = (col: number, row: number, hp = MAX_MUSH_HP) => {
      if (row >= ZONE_ROW || col < 0 || col >= COLS) return;
      if (G.mushGrid[row][col]) return;
      const m: Mushroom = { col, row, hp };
      G.mushGrid[row][col] = m;
      G.mushrooms.push(m);
    };

    const buildField = () => {
      G.mushrooms = [];
      G.mushGrid = Array.from({ length: ROWS }, () => Array<Mushroom | null>(COLS).fill(null));
      const target = 34 + G.stage * 2;
      let placed = 0, guard = 0;
      while (placed < target && guard++ < 800) {
        const col = Math.floor(Math.random() * COLS);
        const row = Math.floor(Math.random() * ZONE_ROW);
        if (!G.mushGrid[row][col]) {
          addMushroom(col, row, 2 + Math.floor(Math.random() * 3));
          placed++;
        }
      }
    };

    const buildCentipede = () => {
      G.segs = [];
      const len = Math.min(8 + G.stage * 2, 18);
      const startRow = 0;
      const dir = Math.random() < 0.5 ? 1 : -1;
      const startX = dir > 0 ? G.cw * 1.2 : G.W - G.cw * 1.2;
      for (let i = 0; i < len; i++) {
        G.segs.push({
          x: startX - i * G.cw * 0.9 * dir,
          y: rowY(startRow),
          isHead: i === 0,
          row: startRow,
          dir,
          dive: false,
        });
      }
    };

    const burst = (x: number, y: number, color: string, n = 12) => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = G.u * (0.08 + Math.random() * 0.3);
        G.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.4 + Math.random() * 0.4, color });
      }
    };

    const popup = (x: number, y: number, text: string, color = '#e8f4ff') => {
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
      if (performance.now() < G.invincibleUntil || statusRef.current !== 'playing') return;
      burst(G.shipX, G.shipY, '#4ade80', 18);
      playTone(220, 60, 0.4, 'sawtooth', 0.06);
      G.lives -= 1;
      setLives(G.lives);
      G.invincibleUntil = performance.now() + 1500;
      if (G.lives <= 0) gameOver();
    };

    const startGame = () => {
      ensureAudio();
      G.score = 0;
      G.lives = 3;
      G.stage = 1;
      setScore(0);
      setLives(3);
      setStage(1);
      G.bullets = [];
      G.critters = [];
      G.particles = [];
      G.popups = [];
      G.invincibleUntil = 0;
      G.fleaTimer = 5;
      G.spiderTimer = 8;
      metrics();
      buildField();
      buildCentipede();
      G.shipX = G.W / 2;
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

    const fire = () => {
      if (statusRef.current !== 'playing' || G.fireCd > 0 || G.bullets.length >= 3) return;
      G.fireCd = 0.18;
      G.bullets.push({ x: G.shipX, y: G.shipY - G.u * 0.03 });
      playTone(900, 500, 0.06, 'square', 0.035);
    };

    apiRef.current = {
      start: startGame,
      pause: togglePause,
      mute: toggleMute,
      setPointer: (x: number) => { G.pointerX = x; },
      key: (which, down) => { G.keys[which] = down; },
      fire: (down: boolean) => { firingRef.current = down; if (down) fire(); },
    };

    // ---------- centipede segment hit ----------
    const hitSegment = (idx: number) => {
      const seg = G.segs[idx];
      if (!seg) return;
      const isHead = seg.isHead;
      const pts = isHead ? 100 : 10;
      G.score += pts;
      setScore(G.score);
      burst(seg.x, seg.y, isHead ? '#ff6b6b' : '#4ade80', isHead ? 16 : 8);
      popup(seg.x, seg.y, `+${pts}`, isHead ? '#ff6b6b' : '#4ade80');
      playTone(isHead ? 700 : 400, 100, 0.14, 'square', 0.05);

      G.segs.splice(idx, 1);
      // the segment behind the kill becomes a new head → chain splits
      if (idx < G.segs.length && !G.segs[idx].isHead) {
        const nxt = G.segs[idx];
        nxt.isHead = true;
        nxt.row = clamp(Math.floor(nxt.y / G.ch), 0, ROWS - 1);
        nxt.dir = seg.dir;
        nxt.dive = seg.dive;
      }
    };

    // ---------- update ----------
    const update = (dt: number) => {
      metrics();
      G.animT += dt;

      // Ship
      const keySpeed = G.H * 0.9;
      if (G.keys.left) G.shipX -= keySpeed * dt;
      if (G.keys.right) G.shipX += keySpeed * dt;
      if (G.pointerX >= 0) G.shipX = G.pointerX;
      G.shipX = clamp(G.shipX, G.shipW / 2 + 4, G.W - G.shipW / 2 - 4);

      G.fireCd -= dt;
      if (firingRef.current) fire();

      // ---- centipede movement ----
      // snapshot positions so followers copy predecessor's previous pos
      const prev = G.segs.map((s) => ({ x: s.x, y: s.y }));
      const segR = G.cw * 0.42;
      const dropY = G.ch * 0.52;

      for (let i = 0; i < G.segs.length; i++) {
        const s = G.segs[i];
        if (!s.isHead) {
          if (i > 0) { s.x = prev[i - 1].x; s.y = prev[i - 1].y; }
          continue;
        }
        // HEAD logic
        if (s.dive) {
          // player-zone dive: straight down, wrap to top
          s.y += G.speed * 0.75 * dt;
          if (s.y > G.H + G.ch) {
            s.y = -G.ch * 0.5;
            s.row = 0;
            s.dive = false;
          }
          continue;
        }
        const nx = s.x + s.dir * G.speed * dt;
        const aheadX = nx + s.dir * segR * 1.4;
        const col = Math.floor(aheadX / G.cw);
        const m = mushAt(col, s.row);
        const hitEdge = aheadX < segR || aheadX > G.W - segR;
        if (hitEdge || m) {
          // drop one row
          s.row += 1;
          s.y = Math.min(s.y + dropY, rowY(Math.min(s.row, ROWS - 1)));
          s.dir *= -1;
          if (s.row >= ZONE_ROW) {
            s.dive = true;
            s.y = rowY(ZONE_ROW) + G.ch * 0.4;
          }
        } else {
          s.x = nx;
          // keep y snapped near row center
          s.y += (rowY(s.row) - s.y) * Math.min(1, dt * 8);
        }
        s.x = clamp(s.x, segR, G.W - segR);
      }

      // ---- bullets ----
      const bSpeed = G.u * 0.9;
      for (const b of G.bullets) b.y -= bSpeed * dt;
      G.bullets = G.bullets.filter((b) => b.y > -10);

      // ---- critters ----
      // flea
      G.fleaTimer -= dt;
      if (G.fleaTimer <= 0) {
        G.fleaTimer = 6 + Math.random() * 6 - Math.min(G.stage * 0.4, 3);
        const col = 1 + Math.floor(Math.random() * (COLS - 2));
        G.critters.push({
          x: (col + 0.5) * G.cw, y: -G.ch,
          vx: 0, vy: G.u * 0.32,
          t: 0, kind: 'flea', score: 300,
        });
      }
      // spider
      G.spiderTimer -= dt;
      if (G.spiderTimer <= 0) {
        G.spiderTimer = 9 + Math.random() * 7;
        const dir = Math.random() < 0.5 ? 1 : -1;
        const sp = G.u * 0.22;
        G.critters.push({
          x: G.W * (0.2 + Math.random() * 0.6),
          y: G.H * (0.8 + Math.random() * 0.12),
          vx: dir * sp, vy: (Math.random() < 0.5 ? -1 : 1) * sp * 0.7,
          t: 0, kind: 'spider', score: 0, // score decided at kill
        });
      }
      for (const c of G.critters) {
        c.t += dt;
        if (c.kind === 'flea') {
          const prevY = c.y;
          c.y += c.vy * dt;
          // drop mushrooms along the way
          const col = Math.floor(c.x / G.cw);
          const row = Math.floor(c.y / G.ch);
          if (row >= 0 && row < ZONE_ROW && Math.floor(prevY / G.ch) !== row && Math.random() < 0.5) {
            addMushroom(col, row, 2 + Math.floor(Math.random() * 3));
          }
        } else {
          // spider bounce within player zone
          const zTop = G.fieldH, zBot = G.H * 0.985;
          c.x += c.vx * dt;
          c.y += c.vy * dt;
          if (c.x < G.u * 0.02 || c.x > G.W - G.u * 0.02) c.vx *= -1;
          if (c.y < zTop || c.y > zBot) c.vy *= -1;
          c.x = clamp(c.x, G.u * 0.02, G.W - G.u * 0.02);
          c.y = clamp(c.y, zTop, zBot);
        }
      }
      G.critters = G.critters.filter((c) =>
        c.t < 7 && c.y < G.H + G.ch && c.y > -G.ch * 2,
      );

      // ---- collisions: bullet vs mushroom ----
      for (const b of G.bullets) {
        const col = Math.floor(b.x / G.cw);
        const row = Math.floor(b.y / G.ch);
        const m = mushAt(col, row);
        if (m && b.y < G.fieldH) {
          m.hp -= 1;
          b.y = -999;
          if (m.hp <= 0) {
            G.mushGrid[m.row][m.col] = null;
            const i = G.mushrooms.indexOf(m);
            if (i >= 0) G.mushrooms.splice(i, 1);
            burst((m.col + 0.5) * G.cw, (m.row + 0.5) * G.ch, '#5cc8ff', 6);
          } else {
            burst(b.x, b.y, '#5cc8ff', 3);
          }
          playTone(200, 120, 0.05, 'square', 0.03);
        }
      }

      // ---- collisions: bullet vs segment ----
      for (const b of G.bullets) {
        if (b.y < -50) continue;
        const br = G.u * 0.008;
        for (let i = G.segs.length - 1; i >= 0; i--) {
          const s = G.segs[i];
          const dx = s.x - b.x, dy = s.y - b.y;
          const rr = G.cw * 0.45 + br;
          if (dx * dx + dy * dy < rr * rr) {
            b.y = -999;
            hitSegment(i);
            break;
          }
        }
      }
      G.bullets = G.bullets.filter((b) => b.y > -10);

      // ---- collisions: bullet vs critter ----
      for (const b of G.bullets) {
        if (b.y < -50) continue;
        for (const c of G.critters) {
          const dx = c.x - b.x, dy = c.y - b.y;
          const rr = G.u * 0.02;
          if (dx * dx + dy * dy < rr * rr) {
            b.y = -999;
            let pts = c.score;
            if (c.kind === 'spider') {
              const d = Math.hypot(c.x - G.shipX, c.y - G.shipY);
              pts = d < G.u * 0.18 ? 900 : d < G.u * 0.32 ? 600 : 300;
            }
            G.score += pts;
            setScore(G.score);
            burst(c.x, c.y, c.kind === 'flea' ? '#4ade80' : '#ffb454', 14);
            popup(c.x, c.y, `+${pts}`, '#ffb454');
            playTone(800, 1400, 0.18, 'triangle', 0.06);
            c.t = 999; // mark dead
            break;
          }
        }
      }
      G.critters = G.critters.filter((c) => c.t < 7 && c.y < G.H + G.ch && c.y > -G.ch * 2);

      // ---- collisions: hazards vs ship ----
      if (performance.now() > G.invincibleUntil) {
        const sr = G.shipW * 0.55;
        for (const s of G.segs) {
          const dx = s.x - G.shipX, dy = s.y - G.shipY;
          const rr = G.cw * 0.45 + sr;
          if (dx * dx + dy * dy < rr * rr) { killPlayer(); break; }
        }
        if (G.lives > 0 && statusRef.current === 'playing') {
          for (const c of G.critters) {
            const dx = c.x - G.shipX, dy = c.y - G.shipY;
            const rr = G.u * 0.024 + sr;
            if (dx * dx + dy * dy < rr * rr) { killPlayer(); break; }
          }
        }
      }

      // ---- wave clear ----
      if (G.segs.length === 0) {
        const bonus = 200 * G.stage;
        G.score += bonus;
        setScore(G.score);
        popup(G.W / 2, G.H * 0.5, `WAVE ${G.stage} CLEAR +${bonus}`, '#4ade80');
        playTone(500, 1400, 0.35, 'triangle', 0.06);
        G.stage += 1;
        setStage(G.stage);
        metrics();
        buildField();
        buildCentipede();
        return;
      }

      // particles & popups
      for (const p of G.particles) {
        p.life -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      G.particles = G.particles.filter((p) => p.life > 0);
      for (const p of G.popups) {
        p.life -= dt;
        p.y -= G.u * 0.04 * dt;
      }
      G.popups = G.popups.filter((p) => p.life > 0);
    };

    // ---------- draw ----------
    const drawMushroom = (m: Mushroom) => {
      if (!ctx) return;
      const cx = (m.col + 0.5) * G.cw;
      const cy = (m.row + 0.5) * G.ch;
      const r = Math.min(G.cw, G.ch) * 0.32 * (0.75 + m.hp * 0.08);
      const frac = m.hp / MAX_MUSH_HP;
      ctx.strokeStyle = `rgba(92,200,255,${0.35 + frac * 0.55})`;
      ctx.fillStyle = `rgba(92,200,255,${frac * 0.16})`;
      ctx.lineWidth = 1.2;
      // dome + stem
      ctx.beginPath();
      ctx.arc(cx, cy - r * 0.15, r, Math.PI, 0);
      ctx.lineTo(cx + r, cy + r * 0.35);
      ctx.lineTo(cx - r, cy + r * 0.35);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.15 - r);
      ctx.lineTo(cx, cy + r * 0.35);
      ctx.stroke();
      // hp pips
      ctx.fillStyle = `rgba(92,200,255,${0.3 + frac * 0.6})`;
      for (let i = 0; i < m.hp; i++) {
        ctx.fillRect(cx - r * 0.5 + i * r * 0.33, cy + r * 0.5, r * 0.2, r * 0.16);
      }
    };

    function draw() {
      if (!ctx || !G.W || !G.H) return;
      const { W, H, u } = G;

      ctx.fillStyle = '#081120';
      ctx.fillRect(0, 0, W, H);

      // field boundary line
      ctx.strokeStyle = 'rgba(92,200,255,0.15)';
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(0, G.fieldH || H * 0.8);
      ctx.lineTo(W, G.fieldH || H * 0.8);
      ctx.stroke();
      ctx.setLineDash([]);

      // mushrooms
      for (const m of G.mushrooms) drawMushroom(m);

      // centipede segments
      const segR = G.cw * 0.42;
      for (const s of G.segs) {
        ctx.fillStyle = s.isHead ? '#ff6b6b' : '#4ade80';
        ctx.beginPath();
        ctx.arc(s.x, s.y, segR, 0, Math.PI * 2);
        ctx.fill();
        if (s.isHead) {
          // eyes / direction tick
          ctx.fillStyle = '#081120';
          const ex = s.x + s.dir * segR * 0.4;
          ctx.fillRect(ex - 1.5, s.y - segR * 0.4, 3, 3);
          ctx.fillRect(ex - 1.5, s.y + segR * 0.15, 3, 3);
        }
      }

      // critters
      for (const c of G.critters) {
        if (c.kind === 'flea') {
          ctx.fillStyle = '#4ade80';
          ctx.beginPath();
          ctx.moveTo(c.x, c.y - u * 0.012);
          ctx.lineTo(c.x + u * 0.01, c.y + u * 0.008);
          ctx.lineTo(c.x - u * 0.01, c.y + u * 0.008);
          ctx.closePath();
          ctx.fill();
        } else {
          // spider: body + legs
          ctx.strokeStyle = '#ffb454';
          ctx.fillStyle = '#ffb454';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(c.x, c.y, u * 0.014, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          for (let l = -1; l <= 1; l += 2) {
            for (let k = -1; k <= 1; k++) {
              ctx.moveTo(c.x + l * u * 0.012, c.y + k * u * 0.008);
              ctx.lineTo(c.x + l * u * 0.026, c.y + k * u * 0.016 + (k * u * 0.004));
            }
          }
          ctx.stroke();
        }
      }

      // bullets
      ctx.fillStyle = '#e8f4ff';
      for (const b of G.bullets) {
        ctx.fillRect(b.x - u * 0.004, b.y - u * 0.01, u * 0.008, u * 0.02);
      }

      // ship
      const invincible = performance.now() < G.invincibleUntil;
      if (!invincible || Math.floor(performance.now() / 90) % 2 === 0) {
        const s = G.shipW;
        ctx.save();
        ctx.translate(G.shipX, G.shipY);
        ctx.strokeStyle = '#5cc8ff';
        ctx.fillStyle = '#5cc8ff';
        ctx.lineWidth = Math.max(1.5, u * 0.003);
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.7);
        ctx.lineTo(s * 0.55, s * 0.6);
        ctx.lineTo(0, s * 0.25);
        ctx.lineTo(-s * 0.55, s * 0.6);
        ctx.closePath();
        ctx.stroke();
        ctx.fillRect(-u * 0.004, -s * 0.2, u * 0.008, u * 0.008);
        ctx.restore();
      }

      // particles
      for (const p of G.particles) {
        ctx.globalAlpha = clamp(p.life * 2, 0, 1);
        ctx.fillStyle = p.color;
        const sz = u * 0.007;
        ctx.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
      }
      ctx.globalAlpha = 1;

      // popups
      ctx.font = `${Math.max(10, u * 0.018)}px monospace`;
      ctx.textAlign = 'center';
      for (const p of G.popups) {
        ctx.globalAlpha = clamp(p.life * 1.6, 0, 1);
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, p.x, p.y);
      }
      ctx.globalAlpha = 1;
      ctx.textAlign = 'left';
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
      G.fieldH = h * 0.8;
      G.cw = w / COLS;
      G.ch = G.fieldH / ROWS;
      G.shipW = G.u * 0.07;
      G.shipY = h * 0.92;
      if (first) {
        G.shipX = w / 2;
        // pre-build a field + centipede for the ready screen
        G.mushGrid = Array.from({ length: ROWS }, () => Array<Mushroom | null>(COLS).fill(null));
        G.mushrooms = [];
        for (let i = 0; i < 30; i++) {
          const col = Math.floor(Math.random() * COLS);
          const row = Math.floor(Math.random() * ZONE_ROW);
          if (!G.mushGrid[row][col]) {
            const m: Mushroom = { col, row, hp: 2 + Math.floor(Math.random() * 3) };
            G.mushGrid[row][col] = m;
            G.mushrooms.push(m);
          }
        }
        const len = 10;
        const dir = 1;
        G.segs = [];
        for (let i = 0; i < len; i++) {
          G.segs.push({
            x: G.cw * 1.2 - i * G.cw * 0.9 * dir,
            y: G.ch * 0.5,
            isHead: i === 0, row: 0, dir, dive: false,
          });
        }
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
        <div className={styles.stat}><span>Wave</span><strong>{stage}</strong></div>
        <button className={styles.soundBtn} onClick={() => apiRef.current.mute?.()}>[SND:{muted ? 'OFF' : 'ON'}]</button>
      </div>

      <div className={styles.wrap} ref={wrapRef}>
        <canvas ref={canvasRef} className={styles.canvas} />
        {status !== 'playing' && (
          <div className={styles.overlay} onPointerDown={handleOverlayPointer}>
            {status === 'ready' && (
              <>
                <div className={styles.overlayTitle}>CENTIPEDE</div>
                <div className={styles.overlaySub}>Hold the line against the swarm</div>
                <div className={styles.overlayHint}>←→/AD or DRAG to move · SPACE/Z or HOLD to fire</div>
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
                <div className={styles.overlaySub}>Score {score} · Wave {stage}</div>
                <button className={styles.actionBtn} onClick={() => apiRef.current.start?.()}>Play Again</button>
                <div className={styles.overlayHint}>Press Space or tap to retry</div>
              </>
            )}
          </div>
        )}
      </div>

      <div className={styles.controls}>
        <button className={styles.ctrlBtn} aria-label="Move left"
          onPointerDown={() => apiRef.current.key?.('left', true)}
          onPointerUp={() => apiRef.current.key?.('left', false)}
          onPointerLeave={() => apiRef.current.key?.('left', false)}
          onPointerCancel={() => apiRef.current.key?.('left', false)}>&#9664;</button>
        <button className={styles.ctrlBtn} aria-label="Move right"
          onPointerDown={() => apiRef.current.key?.('right', true)}
          onPointerUp={() => apiRef.current.key?.('right', false)}
          onPointerLeave={() => apiRef.current.key?.('right', false)}
          onPointerCancel={() => apiRef.current.key?.('right', false)}>&#9654;</button>
        <button className={styles.ctrlBtn} aria-label="Fire"
          onPointerDown={() => apiRef.current.fire?.(true)}
          onPointerUp={() => apiRef.current.fire?.(false)}
          onPointerLeave={() => apiRef.current.fire?.(false)}
          onPointerCancel={() => apiRef.current.fire?.(false)}>FIRE</button>
      </div>
    </>
  );
};

export default Centipede;
