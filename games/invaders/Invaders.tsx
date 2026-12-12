import React, { useEffect, useRef, useState } from 'react';
import styles from './Invaders.module.css';

type Status = 'ready' | 'playing' | 'paused' | 'over';

const BEST_KEY = 'arcade-best-invaders';
const COLS = 11;
const ROWS = 5;
const ALIEN_ROWS = [
  { type: 0, score: 30 }, // squid
  { type: 1, score: 20 }, // crab
  { type: 1, score: 20 },
  { type: 2, score: 10 }, // octopus
  { type: 2, score: 10 },
];
const UFO_SCORES = [50, 100, 150, 300];

// Bitmap sprites — '1' = filled pixel
const SPRITE_SQUID = [
  '00100000100',
  '00010001000',
  '00111111100',
  '01101110110',
  '11111111111',
  '10111111101',
  '10100000101',
  '00011011000',
];
const SPRITE_CRAB = [
  '00100000100',
  '10010001001',
  '10111111101',
  '11101110111',
  '11111111111',
  '01011010101',
  '10100000101',
  '01000000010',
];
const SPRITE_OCTO = [
  '000111111000',
  '011111111110',
  '111011101111',
  '111111111111',
  '001110011100',
  '011001001100',
  '110000000011',
];
const SPRITE_SHIP = [
  '000110000',
  '001110000',
  '011111000',
  '111111100',
  '111111110',
  '111111110',
  '111111110',
];
const SPRITE_UFO = [
  '00011111000',
  '01111111110',
  '11101110111',
  '11111111111',
  '00100000100',
];

const SPRITES = [SPRITE_SQUID, SPRITE_CRAB, SPRITE_OCTO];
const SPRITE_COLORS = ['#e8f4ff', '#5cc8ff', '#ffb454'];

interface Alien {
  type: number;
  score: number;
  alive: boolean;
}

interface Bullet { x: number; y: number; }
interface ABullet { x: number; y: number; vy: number; }
interface Particle { x: number; y: number; vx: number; vy: number; life: number; color: string; }
interface Popup { x: number; y: number; text: string; life: number; color: string; }
interface Ufo { x: number; dir: number; score: number; }

interface G {
  W: number; H: number; u: number;
  ox: number; oy: number;      // alien grid origin
  dir: number;                 // 1 right, -1 left
  dropMode: boolean;
  aliens: Alien[];
  cellW: number; cellH: number;
  shipX: number; shipY: number;
  shipW: number; shipH: number;
  pb: Bullet[];
  ab: ABullet[];
  ufo: Ufo | null;
  ufoTimer: number;
  fireCd: number;
  score: number;
  lives: number;
  level: number;
  invincibleUntil: number;
  keys: { left: boolean; right: boolean };
  pointerX: number;
  firing: boolean;
  particles: Particle[];
  popups: Popup[];
  stepAcc: number;
  dropDist: number;
  stepSfx: number;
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

const Invaders = () => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [level, setLevel] = useState(1);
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
    ox: 0, oy: 0, dir: 1, dropMode: false,
    aliens: [],
    cellW: 0, cellH: 0,
    shipX: 0, shipY: 0, shipW: 0, shipH: 0,
    pb: [], ab: [], ufo: null, ufoTimer: 12,
    fireCd: 0,
    score: 0, lives: 3, level: 1,
    invincibleUntil: 0,
    keys: { left: false, right: false },
    pointerX: -1,
    firing: false,
    particles: [],
    popups: [],
    stepAcc: 0,
    dropDist: 0,
    stepSfx: 0,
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

  // The classic 4-note invader march
  const STEP_NOTES = [110, 104, 98, 92];
  let G_STEP = 0;
  const playStep = () => {
    const i = Math.floor(G_STEP++ % 4);
    playTone(STEP_NOTES[i], STEP_NOTES[i], 0.09, 'square', 0.028);
  };

  // ---------- engine ----------
  useEffect(() => {
    const G = g.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d') ?? null;

    const metrics = () => {
      G.shipW = G.u * 0.085;
      G.shipH = G.u * 0.05;
      G.shipY = G.H - G.u * 0.09;
      // Grid must leave real travel room inside the 6%–94% march bounds
      G.cellW = Math.min(G.u * 0.08, (G.W * 0.7) / COLS);
      G.cellH = G.cellW * 0.85;
    };

    const buildWave = () => {
      const aliens: Alien[] = [];
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          aliens.push({ type: ALIEN_ROWS[r].type, score: ALIEN_ROWS[r].score, alive: true });
        }
      }
      G.aliens = aliens;
      // Center the grid; each wave starts slightly lower
      const gridW = COLS * G.cellW;
      G.ox = (G.W - gridW) / 2;
      G.oy = G.u * 0.1 + Math.min(G.level - 1, 5) * G.u * 0.02;
      G.dir = 1;
      G.dropMode = false;
      G.pb = [];
      G.ab = [];
      G.ufo = null;
      G.ufoTimer = 14 + Math.random() * 10;
    };

    const aliveAliens = () => G.aliens.filter((a) => a.alive);
    const aliveFrac = () => Math.max(0.08, aliveAliens().length / (COLS * ROWS));

    const alienSpeed = () => G.u * (0.1 + (1 - aliveFrac()) * 0.1 + Math.min(G.level - 1, 8) * 0.008);
    const alienEdge = () => {
      // min/max x of alive aliens
      let min = Infinity, max = -Infinity;
      for (let i = 0; i < G.aliens.length; i++) {
        if (!G.aliens[i].alive) continue;
        const c = i % COLS;
        const x = G.ox + c * G.cellW;
        min = Math.min(min, x);
        max = Math.max(max, x + G.cellW);
      }
      return { min, max };
    };

    const burst = (x: number, y: number, color: string, n = 12) => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = G.u * (0.08 + Math.random() * 0.3);
        G.particles.push({
          x, y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          life: 0.4 + Math.random() * 0.4,
          color,
        });
      }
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

    const loseLife = () => {
      G.lives -= 1;
      setLives(G.lives);
      G.invincibleUntil = performance.now() + 1400;
      playTone(200, 60, 0.4, 'sawtooth', 0.06);
      if (G.lives <= 0) gameOver();
    };

    const startGame = () => {
      ensureAudio();
      G.score = 0;
      G.lives = 3;
      G.level = 1;
      setScore(0);
      setLives(3);
      setLevel(1);
      metrics();
      buildWave();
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

    const fire = () => {
      if (statusRef.current !== 'playing' || G.fireCd > 0 || G.pb.length >= 2) return;
      G.fireCd = 0.2;
      G.pb.push({ x: G.shipX, y: G.shipY - G.shipH / 2 - 4 });
      playTone(900, 500, 0.07, 'square', 0.035);
    };

    const onFlapInput = () => {
      if (statusRef.current === 'ready' || statusRef.current === 'over') startGame();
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

      // Ship movement
      const keySpeed = G.H * 1.0;
      if (G.keys.left) G.shipX -= keySpeed * dt;
      if (G.keys.right) G.shipX += keySpeed * dt;
      if (G.pointerX >= 0) G.shipX = G.pointerX;
      G.shipX = clamp(G.shipX, G.shipW / 2 + 4, G.W - G.shipW / 2 - 4);

      // Autofire
      G.fireCd -= dt;
      if (G.firing) fire();

      // Alien march — continuous with drop state at edges
      const alive = aliveAliens().length;
      if (alive > 0) {
        const speed = alienSpeed();
        const { min, max } = alienEdge();
        const leftBound = G.W * 0.06;
        const rightBound = G.W * 0.94;

        if (G.dropMode) {
          G.oy += G.u * 0.16 * dt;
          // Drop done when grid bottom passes a threshold then resume —
          // approximated by a fixed drop distance
          G.dropDist = (G.dropDist || 0) + G.u * 0.16 * dt;
          if (G.dropDist >= G.cellH * 0.9) {
            G.dropMode = false;
            G.dropDist = 0;
            G.dir *= -1;
          }
        } else {
          const step = speed * dt;
          const edgeHit = G.dir > 0
            ? max + step > rightBound
            : min - step < leftBound;
          if (edgeHit) {
            G.dropMode = true;
            G.dropDist = 0;
            playStep();
          } else {
            G.ox += G.dir * step;
            G.stepAcc += dt;
            if (G.stepAcc > 0.28) { G.stepAcc = 0; playStep(); }
          }
        }

        // Aliens reached the bottom → game over
        const gridBottom = G.oy + ROWS * G.cellH;
        if (gridBottom >= G.shipY - G.u * 0.02) gameOver();
      }

      // Player bullets
      const pbSpeed = G.u * 0.95;
      for (const b of G.pb) b.y -= pbSpeed * dt;
      G.pb = G.pb.filter((b) => b.y > -10);

      // Alien bullets
      for (const b of G.ab) b.y += b.vy * dt;
      G.ab = G.ab.filter((b) => b.y < G.H + 10);

      // Alien fire — random column, lowest alive alien
      const maxAlienBullets = Math.min(2 + Math.floor((G.level - 1) / 2), 4);
      if (G.ab.length < maxAlienBullets && Math.random() < dt * (0.6 + Math.min(G.level, 8) * 0.1)) {
        const col = Math.floor(Math.random() * COLS);
        for (let r = ROWS - 1; r >= 0; r--) {
          const idx = r * COLS + col;
          if (G.aliens[idx].alive) {
            const x = G.ox + col * G.cellW + G.cellW / 2;
            const y = G.oy + r * G.cellH + G.cellH;
            G.ab.push({ x, y, vy: G.u * (0.28 + Math.min(G.level, 8) * 0.01) });
            break;
          }
        }
      }

      // UFO
      G.ufoTimer -= dt;
      if (!G.ufo && G.ufoTimer <= 0) {
        const dir = Math.random() < 0.5 ? 1 : -1;
        G.ufo = { x: dir > 0 ? -G.u * 0.12 : G.W + G.u * 0.12, dir, score: UFO_SCORES[Math.floor(Math.random() * UFO_SCORES.length)] };
        playTone(400, 800, 0.3, 'sine', 0.03);
      }
      if (G.ufo) {
        G.ufo.x += G.ufo.dir * G.u * 0.3 * dt;
        if (G.ufo.x < -G.u * 0.15 || G.ufo.x > G.W + G.u * 0.15) {
          G.ufo = null;
          G.ufoTimer = 15 + Math.random() * 12;
        }
      }

      // Collisions: player bullet vs aliens / ufo
      for (const b of G.pb) {
        for (let i = 0; i < G.aliens.length; i++) {
          const a = G.aliens[i];
          if (!a.alive) continue;
          const r = Math.floor(i / COLS), c = i % COLS;
          const ax = G.ox + c * G.cellW;
          const ay = G.oy + r * G.cellH;
          if (b.x > ax - 2 && b.x < ax + G.cellW + 2 && b.y > ay - 2 && b.y < ay + G.cellH + 2) {
            a.alive = false;
            b.y = -999; // consume bullet
            G.score += a.score;
            setScore(G.score);
            burst(ax + G.cellW / 2, ay + G.cellH / 2, SPRITE_COLORS[a.type]);
            G.popups.push({ x: ax + G.cellW / 2, y: ay, text: `+${a.score}`, life: 0.8, color: SPRITE_COLORS[a.type] });
            playTone(600, 200, 0.12, 'square', 0.05);
            break;
          }
        }
        // vs UFO
        if (G.ufo && b.y > -100 && b.y < G.u * 0.18 && Math.abs(b.x - G.ufo.x) < G.u * 0.09) {
          G.score += G.ufo.score;
          setScore(G.score);
          burst(G.ufo.x, G.u * 0.1, '#ff6b6b', 16);
          G.popups.push({ x: G.ufo.x, y: G.u * 0.14, text: `+${G.ufo.score}`, life: 1, color: '#ff6b6b' });
          playTone(800, 1600, 0.25, 'triangle', 0.06);
          G.ufo = null;
          G.ufoTimer = 15 + Math.random() * 12;
          b.y = -999;
        }
      }

      // Collisions: alien bullet vs ship
      if (now > G.invincibleUntil) {
        for (const b of G.ab) {
          if (Math.abs(b.x - G.shipX) < G.shipW / 2 + 3 && b.y > G.shipY - G.shipH / 2 && b.y < G.shipY + G.shipH / 2) {
            b.y = G.H + 999;
            loseLife();
            break;
          }
        }
      }

      // Wave cleared → next level
      if (aliveAliens().length === 0) {
        G.level += 1;
        setLevel(G.level);
        G.score += 100;
        setScore(G.score);
        playTone(500, 1200, 0.3, 'triangle', 0.06);
        buildWave();
        return;
      }

      // Particles
      for (const p of G.particles) {
        p.life -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += G.u * 0.5 * dt;
      }
      G.particles = G.particles.filter((p) => p.life > 0);

      // Score popups
      for (const p of G.popups) {
        p.life -= dt;
        p.y -= G.u * 0.06 * dt;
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
          if (row[c] === '1') {
            ctx.fillRect(x + c * cell, y + r * cell, cell, cell);
          }
        }
      }
      ctx.globalAlpha = 1;
    };

    function draw() {
      if (!ctx || !G.W || !G.H) return;
      const { W, H, u } = G;

      ctx.fillStyle = '#0d1a2b';
      ctx.fillRect(0, 0, W, H);

      // Blueprint grid
      ctx.strokeStyle = 'rgba(92,200,255,0.05)';
      ctx.lineWidth = 1;
      const step = u * 0.16;
      ctx.beginPath();
      for (let x = step; x < W; x += step) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
      for (let y = step; y < H; y += step) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
      ctx.stroke();

      // Aliens
      for (let i = 0; i < G.aliens.length; i++) {
        const a = G.aliens[i];
        if (!a.alive) continue;
        const r = Math.floor(i / COLS), c = i % COLS;
        const sprite = SPRITES[a.type];
        const spriteW = sprite[0].length;
        const spriteCell = Math.min(G.cellW / spriteW, G.cellH / sprite.length) * 0.92;
        const ax = G.ox + c * G.cellW + (G.cellW - spriteCell * spriteW) / 2;
        const ay = G.oy + r * G.cellH + (G.cellH - spriteCell * sprite.length) / 2;
        drawSprite(sprite, ax, ay, spriteCell, SPRITE_COLORS[a.type]);
      }

      // UFO
      if (G.ufo) {
        const s = u * 0.012;
        drawSprite(SPRITE_UFO, G.ufo.x - (s * 11) / 2, u * 0.085, s, '#ff6b6b');
      }

      // Player bullets (cyan bolts)
      ctx.fillStyle = '#5cc8ff';
      for (const b of G.pb) {
        if (b.y < -50) continue;
        ctx.fillRect(b.x - u * 0.004, b.y - u * 0.012, u * 0.008, u * 0.024);
      }

      // Alien bullets (amber bolts)
      ctx.fillStyle = '#ffb454';
      for (const b of G.ab) {
        if (b.y > H + 50) continue;
        ctx.fillRect(b.x - u * 0.004, b.y - u * 0.008, u * 0.008, u * 0.016);
      }

      // Ship (blink while invincible)
      const invincible = performance.now() < G.invincibleUntil;
      if (!invincible || Math.floor(performance.now() / 90) % 2 === 0) {
        const s = Math.min(G.shipW / 9, G.shipH / 7);
        drawSprite(SPRITE_SHIP, G.shipX - (s * 9) / 2, G.shipY - G.shipH / 2 - s * 2, s, '#4ade80');
        // Engine flicker
        ctx.fillStyle = '#ffb454';
        const flick = Math.random() < 0.5 ? s * 0.8 : s * 0.4;
        ctx.fillRect(G.shipX - s * 0.5, G.shipY + G.shipH / 2 - s, s, flick);
      }

      // Score popups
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
          else { apiRef.current.fire?.(true); onFlapInput(); }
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
      G.cellW = Math.min(G.u * 0.08, (w * 0.7) / COLS);
      G.cellH = G.cellW * 0.85;
      G.shipW = G.u * 0.085;
      G.shipH = G.u * 0.05;
      G.shipY = h - G.u * 0.09;
      if (first) {
        G.shipX = w / 2;
        // Pre-build wave 1 for the ready screen
        const aliens: Alien[] = [];
        for (let r = 0; r < ROWS; r++)
          for (let c = 0; c < COLS; c++)
            aliens.push({ type: ALIEN_ROWS[r].type, score: ALIEN_ROWS[r].score, alive: true });
        G.aliens = aliens;
        const gridW = COLS * G.cellW;
        G.ox = (w - gridW) / 2;
        G.oy = G.u * 0.1;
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
        <div className={styles.stat}><span>Wave</span><strong>{level}</strong></div>
        <button className={styles.soundBtn} onClick={() => apiRef.current.mute?.()}>[SND:{muted ? 'OFF' : 'ON'}]</button>
      </div>

      <div className={styles.wrap} ref={wrapRef}>
        <canvas ref={canvasRef} className={styles.canvas} />
        {status !== 'playing' && (
          <div className={styles.overlay} onPointerDown={handleOverlayPointer}>
            {status === 'ready' && (
              <>
                <div className={styles.overlayTitle}>INVADERS</div>
                <div className={styles.overlaySub}>Hold the line. They&apos;re getting faster.</div>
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
                <div className={styles.overlaySub}>Score {score} · Wave {level}</div>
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

export default Invaders;
