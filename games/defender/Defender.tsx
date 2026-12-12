import React, { useEffect, useRef, useState } from 'react';
import styles from './Defender.module.css';

type Status = 'ready' | 'playing' | 'paused' | 'over';
type EType = 0 | 1 | 2 | 3; // 0 grunt, 1 weaver, 2 brute, 3 mothership

const BEST_KEY = 'arcade-best-defender';

interface Enemy {
  type: EType;
  x: number; y: number;
  vx: number; vy: number;
  hp: number; maxHp: number;
  score: number;
  phase: number;   // sine phase for weavers
  t: number;
  fireT: number;
  bouncer: boolean;
  flash: number;
}
interface Bullet { x: number; y: number; }
interface EBullet { x: number; y: number; vx: number; vy: number; }
interface Particle { x: number; y: number; vx: number; vy: number; life: number; color: string; }
interface Popup { x: number; y: number; text: string; life: number; color: string; }

interface G {
  W: number; H: number; u: number;
  shipX: number; shipY: number; shipW: number;
  enemies: Enemy[];
  bullets: Bullet[];
  eb: EBullet[];
  fireCd: number;
  spawnT: number;
  shipTimer: number;
  bombs: number;
  bombFlash: number;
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
  bomb: () => void;
  setPointer: (x: number) => void;
  key: (which: 'left' | 'right', down: boolean) => void;
  fire: (down: boolean) => void;
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// type stats: [hp, score, color]
const ETYPES: { hp: number; score: number; color: string; r: number }[] = [
  { hp: 1, score: 50, color: '#ffb454', r: 0.016 },   // grunt — fast, weak
  { hp: 2, score: 100, color: '#b78cff', r: 0.02 },   // weaver — sine path
  { hp: 4, score: 200, color: '#ff6b6b', r: 0.026 },  // brute — tank
  { hp: 8, score: 400, color: '#5cc8ff', r: 0.045 },  // mothership
];

// Pixel sprites — '1'/'X' = filled. All enemies drawn nose-DOWN.
const SPR_GRUNT = [
  'X..X..X..X',
  'XXXXXXXXXXX',
  'XXX.XXX.XXX',
  'XXXXXXXXXXX',
  '..X.X.X.X..',
  '.X..X.X..X.',
  '....X.X....',
];
const SPR_WEAVER = [
  'X........X',
  'XX......XX',
  'XXX....XXX',
  'XXXX..XXXX',
  '.XXXXXXXX.',
  '..XXXXXX..',
  '...XXXX...',
  '....XX....',
];
const SPR_BRUTE = [
  'XXXXXXXXXXXX',
  'X.XXXXXXXX.X',
  'XX.XXXXXX.XX',
  'XXX.XXXX.XXX',
  'XXXX.XX.XXXX',
  'XXX.XXXX.XXX',
  'XX..XXXX..XX',
  'X...XXXX...X',
];
const SPR_MOTHERSHIP = [
  '....XXXXX....',
  '..XXXXXXXXX..',
  '.XXX.XXX.XXX.',
  'XXXXXXXXXXXXX',
  'XXXXXXXXXXXXX',
  '.XXX.....XXX.',
  '..X.......X..',
];
const ENEMY_SPRITES = [SPR_GRUNT, SPR_WEAVER, SPR_BRUTE, SPR_MOTHERSHIP];

const SPR_SHIP = [
  '.....X.....',
  '....XXX....',
  '...XXXXX...',
  '..XXXXXXX..',
  'XXXXXXXXXXX',
  'XXX.XXX.XXX',
  'XX.......XX',
];

const Defender = () => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [bombs, setBombs] = useState(3);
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
  const bombCdRef = useRef(0);

  const g = useRef<G>({
    W: 0, H: 0, u: 1,
    shipX: 0, shipY: 0, shipW: 0,
    enemies: [], bullets: [], eb: [],
    fireCd: 0, spawnT: 1, shipTimer: 0,
    bombs: 3, bombFlash: 0,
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

  const noiseBurst = (duration = 0.25, volume = 0.06) => {
    const ctx = audioRef.current;
    if (!ctx || mutedRef.current) return;
    const len = Math.floor(ctx.sampleRate * duration);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    src.connect(gain).connect(ctx.destination);
    src.start();
  };

  // ---------- engine ----------
  useEffect(() => {
    const G = g.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d') ?? null;

    const metrics = () => {
      G.shipW = G.u * 0.075;
      G.shipY = G.H * 0.9;
    };

    const burst = (x: number, y: number, color: string, n = 14) => {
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
      noiseBurst(0.5, 0.08);
      playTone(300, 40, 0.8, 'sawtooth', 0.06);
    };

    const killPlayer = () => {
      if (performance.now() < G.invincibleUntil || statusRef.current !== 'playing') return;
      burst(G.shipX, G.shipY, '#5cc8ff', 24);
      noiseBurst(0.3, 0.07);
      playTone(220, 50, 0.5, 'sawtooth', 0.07);
      G.lives -= 1;
      setLives(G.lives);
      G.invincibleUntil = performance.now() + 1600;
      if (G.lives <= 0) gameOver();
    };

    const spawnEnemy = (type?: EType) => {
      // mothership occasionally instead of a grunt
      let t = type;
      if (t === undefined) {
        const roll = Math.random();
        const stage = G.stage;
        if (roll < Math.min(0.08 + stage * 0.01, 0.2)) t = 3;
        else if (roll < 0.45) t = 0;
        else if (roll < 0.8) t = 1;
        else t = 2;
      }
      const def = ETYPES[t];
      const stageMul = 1 + (G.stage - 1) * 0.15;
      if (t === 3) {
        // mothership crosses the top
        const dir = Math.random() < 0.5 ? 1 : -1;
        G.enemies.push({
          type: t,
          x: dir > 0 ? -def.r * G.u : G.W + def.r * G.u,
          y: G.H * (0.1 + Math.random() * 0.06),
          vx: dir * G.u * 0.14,
          vy: 0,
          hp: def.hp, maxHp: def.hp, score: def.score,
          phase: 0, t: 0, fireT: 1 + Math.random(),
          bouncer: false, flash: 0,
        });
        return;
      }
      const speedBase = [0.1, 0.07, 0.045][t];
      G.enemies.push({
        type: t,
        x: G.u * 0.04 + Math.random() * (G.W - G.u * 0.08),
        y: -def.r * G.u - 10,
        vx: (Math.random() - 0.5) * G.u * 0.05,
        vy: G.u * speedBase * stageMul,
        hp: def.hp, maxHp: def.hp, score: def.score,
        phase: Math.random() * Math.PI * 2,
        t: 0, fireT: 0.8 + Math.random() * 1.5,
        bouncer: false, flash: 0,
      });
    };

    const explodeEnemy = (e: Enemy) => {
      const def = ETYPES[e.type];
      burst(e.x, e.y, def.color, e.type === 3 ? 26 : 14);
      playTone(400 + e.type * 80, 80, 0.18, 'square', 0.05);
    };

    const startGame = () => {
      ensureAudio();
      G.score = 0;
      G.lives = 3;
      G.stage = 1;
      G.bombs = 3;
      setScore(0);
      setLives(3);
      setBombs(3);
      setStage(1);
      G.enemies = [];
      G.bullets = [];
      G.eb = [];
      G.particles = [];
      G.popups = [];
      G.invincibleUntil = 0;
      G.spawnT = 0.8;
      G.shipTimer = 0;
      metrics();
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
      G.fireCd = 0.2;
      G.bullets.push({ x: G.shipX, y: G.shipY - G.u * 0.035 });
      playTone(900, 500, 0.07, 'square', 0.035);
    };

    const smartBomb = () => {
      if (statusRef.current !== 'playing' || G.bombs <= 0 || bombCdRef.current > 0) return;
      bombCdRef.current = 1.2;
      G.bombs -= 1;
      setBombs(G.bombs);
      G.bombFlash = 0.5;
      G.eb = [];
      // damage all enemies
      for (const e of G.enemies) {
        e.hp -= 3;
        e.flash = 0.3;
        if (e.hp <= 0) {
          G.score += e.score;
          setScore(G.score);
          popup(e.x, e.y, `+${e.score}`, ETYPES[e.type].color);
          explodeEnemy(e);
        }
      }
      G.enemies = G.enemies.filter((e) => e.hp > 0);
      noiseBurst(0.5, 0.09);
      playTone(100, 900, 0.6, 'sawtooth', 0.07);
    };

    apiRef.current = {
      start: startGame,
      pause: togglePause,
      mute: toggleMute,
      bomb: smartBomb,
      setPointer: (x: number) => { G.pointerX = x; },
      key: (which, down) => { G.keys[which] = down; },
      fire: (down: boolean) => { firingRef.current = down; if (down) fire(); },
    };

    // ---------- update ----------
    const update = (dt: number) => {
      metrics();
      G.animT += dt;
      bombCdRef.current = Math.max(0, bombCdRef.current - dt);
      G.bombFlash = Math.max(0, G.bombFlash - dt);

      // Ship
      const keySpeed = G.H * 0.95;
      if (G.keys.left) G.shipX -= keySpeed * dt;
      if (G.keys.right) G.shipX += keySpeed * dt;
      if (G.pointerX >= 0) G.shipX = G.pointerX;
      G.shipX = clamp(G.shipX, G.shipW / 2 + 4, G.W - G.shipW / 2 - 4);

      G.fireCd -= dt;
      if (firingRef.current) fire();

      // ---- spawning ----
      G.spawnT -= dt;
      const maxEnemies = Math.min(3 + G.stage, 9);
      if (G.spawnT <= 0 && G.enemies.length < maxEnemies) {
        G.spawnT = Math.max(0.7, 1.8 - G.stage * 0.1) * (0.6 + Math.random() * 0.8);
        spawnEnemy();
      }
      G.shipTimer += dt;
      if (G.shipTimer > 22 && G.stage < 8) {
        G.shipTimer = 0;
        G.stage += 1;
        setStage(G.stage);
        G.bombs = Math.min(G.bombs + 1, 5);
        setBombs(G.bombs);
        popup(G.W / 2, G.H * 0.4, `WAVE ${G.stage}`, '#4ade80');
        playTone(500, 1200, 0.3, 'triangle', 0.05);
      }

      // ---- enemies ----
      const groundY = G.shipY - G.u * 0.05;
      for (const e of G.enemies) {
        e.t += dt;
        e.flash = Math.max(0, e.flash - dt);
        if (e.type === 3) {
          // mothership: cross top, fire 3-way periodically
          e.x += e.vx * dt;
          e.fireT -= dt;
          if (e.fireT <= 0 && e.x > 0 && e.x < G.W) {
            e.fireT = 2.0 - Math.min(G.stage * 0.06, 0.8);
            const sp = G.u * 0.28;
            for (const a of [-0.5, 0, 0.5]) {
              G.eb.push({
                x: e.x, y: e.y + def_r(e) * G.u,
                vx: Math.sin(a) * sp,
                vy: Math.cos(a) * sp,
              });
            }
            playTone(300, 200, 0.1, 'sawtooth', 0.03);
          }
          if ((e.vx > 0 && e.x > G.W + def_r(e) * G.u * 2) || (e.vx < 0 && e.x < -def_r(e) * G.u * 2)) e.hp = 0;
        } else if (e.bouncer) {
          // returned fire — fast ascent with wiggle
          e.y -= G.u * (0.16 + G.stage * 0.01) * dt;
          e.x += Math.sin(e.t * 3 + e.phase) * G.u * 0.09 * dt;
          e.x = clamp(e.x, G.u * 0.02, G.W - G.u * 0.02);
          e.fireT -= dt;
          if (e.fireT <= 0) {
            e.fireT = 1.5 + Math.random() * 1.4;
            enemyShoot(e, e.type === 2 && Math.random() < 0.4);
          }
          if (e.y < -G.u * 0.06) {
            // recycle to top as a fresh descent
            e.y = -ETYPES[e.type].r * G.u - 10;
            e.bouncer = false;
            e.vy = G.u * [0.1, 0.07, 0.045][e.type] * (1 + (G.stage - 1) * 0.15);
            e.x = G.u * 0.04 + Math.random() * (G.W - G.u * 0.08);
          }
        } else {
          // normal descent
          e.y += e.vy * dt;
          if (e.type === 1) {
            e.x += Math.sin(e.t * 2.2 + e.phase) * G.u * 0.16 * dt;
          } else {
            e.x += e.vx * dt;
            if (e.x < G.u * 0.02 || e.x > G.W - G.u * 0.02) e.vx *= -1;
          }
          e.x = clamp(e.x, G.u * 0.02, G.W - G.u * 0.02);
          // shoot occasionally while descending
          e.fireT -= dt;
          if (e.fireT <= 0 && e.y > G.H * 0.15 && e.y < groundY - G.u * 0.1) {
            e.fireT = 1.8 + Math.random() * 2.0 - Math.min(G.stage * 0.08, 0.6);
            enemyShoot(e, e.type !== 0 && Math.random() < 0.35);
          }
          if (e.y >= groundY) {
            e.bouncer = true;
            e.y = groundY;
          }
        }
      }
      G.enemies = G.enemies.filter((e) => e.hp > 0);

      function def_r(e: Enemy) { return ETYPES[e.type].r; }
      function enemyShoot(e: Enemy, aimed = false) {
        if (G.eb.length >= 5) return;
        const sp = G.u * 0.26;
        if (!aimed) {
          // straight-down shot with slight drift — dodgeable lanes
          G.eb.push({
            x: e.x, y: e.y + def_r(e) * G.u,
            vx: (Math.random() - 0.5) * G.u * 0.05,
            vy: sp,
          });
          return;
        }
        const dx = G.shipX - e.x, dy = G.shipY - e.y;
        const len = Math.hypot(dx, dy) || 1;
        const spread = e.type === 2 ? (Math.random() - 0.5) * 0.5 : (Math.random() - 0.5) * 0.2;
        const ca = Math.cos(spread), sa = Math.sin(spread);
        const nx = dx / len, ny = dy / len;
        G.eb.push({
          x: e.x, y: e.y + def_r(e) * G.u,
          vx: (nx * ca - ny * sa) * sp,
          vy: (nx * sa + ny * ca) * sp,
        });
      }

      // ---- player bullets ----
      const bSpeed = G.u * 0.95;
      for (const b of G.bullets) b.y -= bSpeed * dt;
      G.bullets = G.bullets.filter((b) => b.y > -10);

      // ---- enemy bullets ----
      for (const b of G.eb) {
        b.x += b.vx * dt;
        b.y += b.vy * dt;
      }
      G.eb = G.eb.filter((b) => b.y > -20 && b.y < G.H + 20 && b.x > -20 && b.x < G.W + 20);

      // ---- collisions: player bullet vs enemy ----
      for (const b of G.bullets) {
        if (b.y < -50) continue;
        for (const e of G.enemies) {
          const r = ETYPES[e.type].r * G.u * 1.15;
          const dx = e.x - b.x, dy = e.y - b.y;
          if (dx * dx + dy * dy < r * r) {
            b.y = -999;
            e.hp -= 1;
            e.flash = 0.12;
            burst(b.x, b.y, '#e8f4ff', 3);
            if (e.hp <= 0) {
              G.score += e.score;
              setScore(G.score);
              popup(e.x, e.y, `+${e.score}`, ETYPES[e.type].color);
              explodeEnemy(e);
            } else {
              playTone(600, 300, 0.06, 'square', 0.03);
            }
            break;
          }
        }
      }
      G.bullets = G.bullets.filter((b) => b.y > -10);

      // ---- collisions: enemy bullet vs ship ----
      if (performance.now() > G.invincibleUntil) {
        const sr = G.shipW * 0.5;
        for (const b of G.eb) {
          const dx = b.x - G.shipX, dy = b.y - G.shipY;
          if (dx * dx + dy * dy < (sr + G.u * 0.006) * (sr + G.u * 0.006)) {
            b.y = -999; b.x = -999;
            killPlayer();
            break;
          }
        }
      }

      // ---- collisions: enemy body vs ship ----
      if (performance.now() > G.invincibleUntil) {
        const sr = G.shipW * 0.55;
        for (const e of G.enemies) {
          const r = ETYPES[e.type].r * G.u * 0.9;
          const dx = e.x - G.shipX, dy = e.y - G.shipY;
          if (dx * dx + dy * dy < (r + sr) * (r + sr)) {
            e.hp = 0;
            explodeEnemy(e);
            killPlayer();
            break;
          }
        }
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
    const drawSprite = (sprite: string[], cx: number, cy: number, cell: number, color: string) => {
      if (!ctx) return;
      const w = sprite[0].length, h = sprite.length;
      ctx.fillStyle = color;
      for (let r = 0; r < h; r++) {
        const row = sprite[r];
        for (let c = 0; c < row.length; c++) {
          if (row[c] === '1' || row[c] === 'X') {
            ctx.fillRect(cx - (w * cell) / 2 + c * cell, cy - (h * cell) / 2 + r * cell, cell, cell);
          }
        }
      }
    };

    const drawEnemy = (e: Enemy) => {
      if (!ctx) return;
      const def = ETYPES[e.type];
      const r = def.r * G.u;
      const color = e.flash > 0 ? '#ffffff' : def.color;
      const sprite = ENEMY_SPRITES[e.type];
      const cell = (r * 2.4) / sprite[0].length;
      drawSprite(sprite, e.x, e.y, cell, color);

      // hp bar for tough enemies
      if (e.hp < e.maxHp && e.type >= 2) {
        const w = r * 2.8;
        ctx.fillStyle = 'rgba(255,107,107,0.25)';
        ctx.fillRect(e.x - w / 2, e.y - r * 1.6, w, 2.5);
        ctx.fillStyle = '#ff6b6b';
        ctx.fillRect(e.x - w / 2, e.y - r * 1.6, w * (e.hp / e.maxHp), 2.5);
      }
    };

    function draw() {
      if (!ctx || !G.W || !G.H) return;
      const { W, H, u } = G;

      ctx.fillStyle = '#081120';
      ctx.fillRect(0, 0, W, H);

      // starfield
      ctx.fillStyle = 'rgba(92,200,255,0.1)';
      const starStep = u * 0.12;
      for (let x = (u * 0.05) % starStep; x < W; x += starStep) {
        for (let y = (u * 0.11) % starStep; y < H; y += starStep) {
          ctx.fillRect(x, y, 1.5, 1.5);
        }
      }

      // ground line
      ctx.strokeStyle = 'rgba(92,200,255,0.2)';
      ctx.beginPath();
      ctx.moveTo(0, G.shipY + G.u * 0.02);
      ctx.lineTo(W, G.shipY + G.u * 0.02);
      ctx.stroke();

      // enemies
      for (const e of G.enemies) drawEnemy(e);

      // enemy bullets (red)
      ctx.fillStyle = '#ff6b6b';
      for (const b of G.eb) {
        ctx.fillRect(b.x - u * 0.004, b.y - u * 0.004, u * 0.008, u * 0.008);
      }

      // player bullets (cyan)
      ctx.fillStyle = '#5cc8ff';
      for (const b of G.bullets) {
        ctx.fillRect(b.x - u * 0.004, b.y - u * 0.012, u * 0.008, u * 0.024);
      }

      // ship — pixel sprite, nose up (player fires upward)
      const invincible = performance.now() < G.invincibleUntil;
      if (!invincible || Math.floor(performance.now() / 90) % 2 === 0) {
        const cell = (G.shipW * 1.5) / SPR_SHIP[0].length;
        drawSprite(SPR_SHIP, G.shipX, G.shipY, cell, '#4ade80');
        // engine glow
        ctx.fillStyle = '#ffb454';
        ctx.fillRect(G.shipX - cell * 2, G.shipY + (SPR_SHIP.length * cell) / 2 - 2, cell * 4, 3);
      }

      // particles
      for (const p of G.particles) {
        ctx.globalAlpha = clamp(p.life * 2, 0, 1);
        ctx.fillStyle = p.color;
        const sz = u * 0.007;
        ctx.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
      }
      ctx.globalAlpha = 1;

      // smart bomb flash
      if (G.bombFlash > 0) {
        ctx.fillStyle = `rgba(92,200,255,${G.bombFlash * 0.5})`;
        ctx.fillRect(0, 0, W, H);
      }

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
        case 'b': case 'B':
          apiRef.current.bomb?.(); break;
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
      G.shipY = h * 0.9;
      if (first) {
        G.shipX = w / 2;
        // pre-build a couple of enemies for the ready screen
        G.enemies = [
          { type: 0, x: w * 0.3, y: h * 0.25, vx: 0, vy: 0, hp: 1, maxHp: 1, score: 50, phase: 0, t: 0, fireT: 9, bouncer: false, flash: 0 },
          { type: 1, x: w * 0.6, y: h * 0.3, vx: 0, vy: 0, hp: 2, maxHp: 2, score: 100, phase: 1, t: 0, fireT: 9, bouncer: false, flash: 0 },
          { type: 2, x: w * 0.45, y: h * 0.2, vx: 0, vy: 0, hp: 4, maxHp: 4, score: 200, phase: 2, t: 0, fireT: 9, bouncer: false, flash: 0 },
        ];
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
        <div className={styles.stat}><span>Bombs</span><strong>{bombs}</strong></div>
        <div className={styles.stat}><span>Wave</span><strong>{stage}</strong></div>
        <button className={styles.soundBtn} onClick={() => apiRef.current.mute?.()}>[SND:{muted ? 'OFF' : 'ON'}]</button>
      </div>

      <div className={styles.wrap} ref={wrapRef}>
        <canvas ref={canvasRef} className={styles.canvas} />
        {status !== 'playing' && (
          <div className={styles.overlay} onPointerDown={handleOverlayPointer}>
            {status === 'ready' && (
              <>
                <div className={styles.overlayTitle}>DEFENDER</div>
                <div className={styles.overlaySub}>Earth is under attack — hold the line</div>
                <div className={styles.overlayHint}>←→/AD or DRAG to move · SPACE/Z FIRE · B SMART BOMB</div>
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
        <button className={styles.ctrlBtn} aria-label="Smart bomb"
          onPointerDown={() => apiRef.current.bomb?.()}>BOMB</button>
      </div>
    </>
  );
};

export default Defender;
