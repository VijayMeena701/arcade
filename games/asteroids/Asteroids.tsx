import React, { useEffect, useRef, useState } from 'react';
import { ARCADE_PAUSE_EVENT, HoldButton } from '@/components/arcade/mobile';
import pad from '@/components/arcade/TouchPad.module.css';
import styles from './Asteroids.module.css';

type Status = 'ready' | 'playing' | 'paused' | 'over';
type Size = 0 | 1 | 2; // 0 large, 1 medium, 2 small

const BEST_KEY = 'arcade-best-asteroids';
const SIZE_RADIUS = [46, 26, 13]; // scaled by u below
const SIZE_SCORE = [20, 50, 100];
const MAX_BULLETS = 4;

interface Asteroid {
  x: number; y: number;
  vx: number; vy: number;
  angle: number;
  rot: number;
  size: Size;
  verts: number[]; // radius multipliers around unit circle
  seed: number;
}

interface Bullet { x: number; y: number; vx: number; vy: number; life: number; }
interface Particle { x: number; y: number; vx: number; vy: number; life: number; color: string; }
interface Popup { x: number; y: number; text: string; life: number; color: string; }

interface G {
  W: number; H: number; u: number;
  shipX: number; shipY: number;
  shipAngle: number;
  shipVX: number; shipVY: number;
  thrusting: boolean;
  invincibleUntil: number;
  asteroids: Asteroid[];
  bullets: Bullet[];
  fireCd: number;
  particles: Particle[];
  popups: Popup[];
  score: number;
  lives: number;
  stage: number;
  keys: { left: boolean; right: boolean; thrust: boolean };
}

type Api = {
  start: () => void;
  pause: () => void;
  mute: () => void;
  setPointer: (x: number) => void;
  key: (which: 'left' | 'right' | 'thrust', down: boolean) => void;
  fire: (down: boolean) => void;
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const wrap = (v: number, max: number) => ((v % max) + max) % max;

const Asteroids = () => {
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
    W: 0, H: 0, u: 1,
    shipX: 0, shipY: 0, shipAngle: -Math.PI / 2,
    shipVX: 0, shipVY: 0,
    thrusting: false,
    invincibleUntil: 0,
    asteroids: [], bullets: [], fireCd: 0,
    particles: [], popups: [],
    score: 0, lives: 3, stage: 1,
    keys: { left: false, right: false, thrust: false },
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

  const noiseBurst = (duration = 0.2, volume = 0.05) => {
    const ctx = audioRef.current;
    if (!ctx || mutedRef.current) return;
    const len = Math.floor(ctx.sampleRate * duration);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    src.connect(gain).connect(ctx.destination);
    src.start();
  };

  // ---------- engine ----------
  useEffect(() => {
    const G = g.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d') ?? null;

    const makeAsteroid = (x: number, y: number, size: Size, vx?: number, vy?: number): Asteroid => {
      const speed = G.u * (0.05 + Math.random() * 0.08) * (size === 0 ? 1 : size === 1 ? 1.3 : 1.7);
      const a = Math.random() * Math.PI * 2;
      const nv = 9 + Math.floor(Math.random() * 5);
      const verts: number[] = [];
      for (let i = 0; i < nv; i++) verts.push(0.72 + Math.random() * 0.4);
      return {
        x, y,
        vx: vx ?? Math.cos(a) * speed,
        vy: vy ?? Math.sin(a) * speed,
        angle: Math.random() * Math.PI * 2,
        rot: (Math.random() - 0.5) * 1.6,
        size, verts, seed: Math.random(),
      };
    };

    const spawnWave = () => {
      G.asteroids = [];
      const count = 3 + G.stage;
      const cx = G.W / 2, cy = G.H / 2;
      for (let i = 0; i < count; i++) {
        // spawn on a ring around center, away from ship
        const a = (i / count) * Math.PI * 2 + Math.random() * 0.5;
        const r = Math.min(G.W, G.H) * (0.32 + Math.random() * 0.15);
        let x = cx + Math.cos(a) * r;
        let y = cy + Math.sin(a) * r;
        x = wrap(x, G.W);
        y = wrap(y, G.H);
        // push away from ship if too close
        const dx = x - G.shipX, dy = y - G.shipY;
        const d = Math.hypot(dx, dy);
        if (d < G.u * 0.25) { x = wrap(x + dx / (d || 1) * G.u * 0.2, G.W); y = wrap(y + dy / (d || 1) * G.u * 0.2, G.H); }
        G.asteroids.push(makeAsteroid(x, y, 0));
      }
    };

    const burst = (x: number, y: number, color: string, n = 14, power = 1) => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = G.u * (0.06 + Math.random() * 0.25) * power;
        G.particles.push({
          x, y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          life: 0.35 + Math.random() * 0.45,
          color,
        });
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

    const killShip = () => {
      if (performance.now() < G.invincibleUntil || statusRef.current !== 'playing') return;
      burst(G.shipX, G.shipY, '#4ade80', 26, 1.4);
      noiseBurst(0.3, 0.07);
      playTone(220, 50, 0.5, 'sawtooth', 0.07);
      G.lives -= 1;
      setLives(G.lives);
      G.shipVX = 0; G.shipVY = 0;
      G.invincibleUntil = performance.now() + 1600;
      if (G.lives <= 0) gameOver();
    };

    const splitAsteroid = (a: Asteroid) => {
      const idx = G.asteroids.indexOf(a);
      if (idx >= 0) G.asteroids.splice(idx, 1);
      const pts = SIZE_SCORE[a.size];
      G.score += pts;
      setScore(G.score);
      popup(a.x, a.y, `+${pts}`);
      burst(a.x, a.y, '#9adcff', a.size === 0 ? 18 : a.size === 1 ? 12 : 8);
      playTone(300 + (2 - a.size) * 150, 80, 0.12, 'square', 0.05);

      if (a.size < 2) {
        const childSpeed = G.u * (0.07 + Math.random() * 0.1);
        const baseA = Math.random() * Math.PI * 2;
        for (let i = 0; i < 2; i++) {
          const ca = baseA + i * Math.PI + (Math.random() - 0.5) * 0.6;
          const child = makeAsteroid(a.x, a.y, (a.size + 1) as Size);
          child.vx = Math.cos(ca) * childSpeed * (0.8 + Math.random() * 0.5);
          child.vy = Math.sin(ca) * childSpeed * (0.8 + Math.random() * 0.5);
          child.rot = (Math.random() - 0.5) * 2.4;
          G.asteroids.push(child);
        }
      }
    };

    const fire = () => {
      if (statusRef.current !== 'playing' || G.fireCd > 0 || G.bullets.length >= MAX_BULLETS) return;
      G.fireCd = 0.22;
      const a = G.shipAngle;
      const nx = Math.cos(a), ny = Math.sin(a);
      const bx = G.shipX + nx * G.u * 0.035;
      const by = G.shipY + ny * G.u * 0.035;
      G.bullets.push({
        x: bx, y: by,
        vx: nx * G.u * 0.85 + G.shipVX * 0.3,
        vy: ny * G.u * 0.85 + G.shipVY * 0.3,
        life: 0.9,
      });
      playTone(800, 300, 0.08, 'square', 0.04);
    };

    const startGame = () => {
      ensureAudio();
      G.score = 0;
      G.lives = 3;
      G.stage = 1;
      setScore(0);
      setLives(3);
      setStage(1);
      G.shipX = G.W / 2;
      G.shipY = G.H / 2;
      G.shipAngle = -Math.PI / 2;
      G.shipVX = 0; G.shipVY = 0;
      G.bullets = [];
      G.particles = [];
      G.popups = [];
      G.invincibleUntil = 0;
      spawnWave();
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

    apiRef.current = {
      start: startGame,
      pause: togglePause,
      mute: toggleMute,
      setPointer: () => { /* keyboard-only game */ },
      key: (which, down) => { G.keys[which] = down; },
      fire: (down: boolean) => { firingRef.current = down; },
    };

    // ---------- update ----------
    const update = (dt: number) => {
      // Ship rotation
      const rotSpeed = 4.2;
      if (G.keys.left) G.shipAngle -= rotSpeed * dt;
      if (G.keys.right) G.shipAngle += rotSpeed * dt;

      // Thrust
      G.thrusting = G.keys.thrust;
      const thrust = G.u * 0.55;
      if (G.thrusting) {
        G.shipVX += Math.cos(G.shipAngle) * thrust * dt;
        G.shipVY += Math.sin(G.shipAngle) * thrust * dt;
        // exhaust particles
        if (Math.random() < 0.6) {
          const bx = G.shipX - Math.cos(G.shipAngle) * G.u * 0.035;
          const by = G.shipY - Math.sin(G.shipAngle) * G.u * 0.035;
          G.particles.push({
            x: bx, y: by,
            vx: -Math.cos(G.shipAngle) * G.u * 0.15 + (Math.random() - 0.5) * G.u * 0.05,
            vy: -Math.sin(G.shipAngle) * G.u * 0.15 + (Math.random() - 0.5) * G.u * 0.05,
            life: 0.25, color: '#ffb454',
          });
        }
      }

      // Drag + speed cap
      const drag = Math.pow(0.35, dt);
      G.shipVX *= drag;
      G.shipVY *= drag;
      const maxSp = G.u * 0.42;
      const sp = Math.hypot(G.shipVX, G.shipVY);
      if (sp > maxSp) {
        G.shipVX = (G.shipVX / sp) * maxSp;
        G.shipVY = (G.shipVY / sp) * maxSp;
      }
      G.shipX = wrap(G.shipX + G.shipVX * dt, G.W);
      G.shipY = wrap(G.shipY + G.shipVY * dt, G.H);

      // Fire
      G.fireCd -= dt;
      if (firingRef.current) fire();

      // Bullets — do NOT wrap; they die at the screen edge like the original
      for (const b of G.bullets) {
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.life -= dt;
      }
      G.bullets = G.bullets.filter(
        (b) => b.life > 0 && b.x > -12 && b.x < G.W + 12 && b.y > -12 && b.y < G.H + 12,
      );

      // Asteroids
      const radii = SIZE_RADIUS.map((r) => r * (G.u / 500));
      for (const a of G.asteroids) {
        a.x = wrap(a.x + a.vx * dt, G.W);
        a.y = wrap(a.y + a.vy * dt, G.H);
        a.angle += a.rot * dt;
      }

      // Bullet vs asteroid (with wrap-aware distance check)
      for (const b of G.bullets) {
        if (b.life <= 0) continue;
        for (const a of G.asteroids) {
          const r = radii[a.size];
          // check current + wrapped neighbor positions
          let hit = false;
          for (let ox = -1; ox <= 1 && !hit; ox++) {
            for (let oy = -1; oy <= 1 && !hit; oy++) {
              const ax = a.x + ox * G.W;
              const ay = a.y + oy * G.H;
              const dx = ax - b.x, dy = ay - b.y;
              if (dx * dx + dy * dy < (r + G.u * 0.008) * (r + G.u * 0.008)) hit = true;
            }
          }
          if (hit) {
            b.life = 0;
            splitAsteroid(a);
            break;
          }
        }
      }
      G.bullets = G.bullets.filter((b) => b.life > 0);

      // Ship vs asteroid
      if (performance.now() > G.invincibleUntil) {
        for (const a of G.asteroids) {
          const r = radii[a.size] * 0.82; // forgiving hitbox
          let hit = false;
          for (let ox = -1; ox <= 1 && !hit; ox++) {
            for (let oy = -1; oy <= 1 && !hit; oy++) {
              const ax = a.x + ox * G.W;
              const ay = a.y + oy * G.H;
              const dx = ax - G.shipX, dy = ay - G.shipY;
              if (dx * dx + dy * dy < (r + G.u * 0.014) * (r + G.u * 0.014)) hit = true;
            }
          }
          if (hit) {
            splitAsteroid(a);
            killShip();
            break;
          }
        }
      }

      // Wave clear
      if (G.asteroids.length === 0) {
        const bonus = 100 * G.stage;
        G.score += bonus;
        setScore(G.score);
        popup(G.W / 2, G.H / 2, `WAVE ${G.stage} CLEAR +${bonus}`, '#4ade80');
        playTone(500, 1400, 0.35, 'triangle', 0.06);
        G.stage += 1;
        setStage(G.stage);
        spawnWave();
      }

      // particles & popups
      for (const p of G.particles) {
        p.life -= dt;
        p.x = wrap(p.x + p.vx * dt, G.W);
        p.y = wrap(p.y + p.vy * dt, G.H);
      }
      G.particles = G.particles.filter((p) => p.life > 0);
      for (const p of G.popups) {
        p.life -= dt;
        p.y -= G.u * 0.04 * dt;
      }
      G.popups = G.popups.filter((p) => p.life > 0);
    };

    // ---------- draw ----------
    const drawAsteroid = (a: Asteroid, r: number) => {
      if (!ctx) return;
      ctx.strokeStyle = 'rgba(154,220,255,0.85)';
      ctx.lineWidth = Math.max(1, G.u * 0.0022);
      ctx.beginPath();
      const n = a.verts.length;
      for (let i = 0; i <= n; i++) {
        const idx = i % n;
        const va = a.angle + (idx / n) * Math.PI * 2;
        const rr = r * a.verts[idx];
        const px = a.x + Math.cos(va) * rr;
        const py = a.y + Math.sin(va) * rr;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      // inner detail line for blueprint feel
      ctx.strokeStyle = 'rgba(154,220,255,0.2)';
      ctx.beginPath();
      for (let i = 0; i <= n; i++) {
        const idx = i % n;
        const va = a.angle + (idx / n) * Math.PI * 2;
        const rr = r * a.verts[idx] * 0.55;
        const px = a.x + Math.cos(va) * rr;
        const py = a.y + Math.sin(va) * rr;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    };

    function draw() {
      if (!ctx || !G.W || !G.H) return;
      const { W, H, u } = G;

      ctx.fillStyle = '#060d18';
      ctx.fillRect(0, 0, W, H);

      // starfield dots
      ctx.fillStyle = 'rgba(92,200,255,0.12)';
      const starStep = u * 0.11;
      for (let x = (u * 0.03) % starStep; x < W; x += starStep) {
        for (let y = (u * 0.07) % starStep; y < H; y += starStep) {
          const sx = x + Math.sin(x * 12.9898 + y * 78.233) * starStep * 0.3;
          const sy = y + Math.cos(x * 39.346 + y * 11.135) * starStep * 0.3;
          ctx.fillRect(sx, sy, 1.5, 1.5);
        }
      }

      // asteroids
      const radii = SIZE_RADIUS.map((r) => r * (u / 500));
      for (const a of G.asteroids) {
        drawAsteroid(a, radii[a.size]);
      }

      // bullets
      ctx.fillStyle = '#5cc8ff';
      for (const b of G.bullets) {
        ctx.fillRect(b.x - u * 0.005, b.y - u * 0.005, u * 0.01, u * 0.01);
      }

      // particles
      for (const p of G.particles) {
        ctx.globalAlpha = clamp(p.life * 2.4, 0, 1);
        ctx.fillStyle = p.color;
        const sz = u * 0.007;
        ctx.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
      }
      ctx.globalAlpha = 1;

      // ship
      const invincible = performance.now() < G.invincibleUntil;
      if (!invincible || Math.floor(performance.now() / 90) % 2 === 0) {
        const s = u * 0.014;
        ctx.save();
        ctx.translate(G.shipX, G.shipY);
        ctx.rotate(G.shipAngle + Math.PI / 2);
        // ship triangle
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = Math.max(1.5, u * 0.003);
        ctx.beginPath();
        ctx.moveTo(0, -s * 1.6);
        ctx.lineTo(s, s);
        ctx.lineTo(0, s * 0.5);
        ctx.lineTo(-s, s);
        ctx.closePath();
        ctx.stroke();
        // cockpit dot
        ctx.fillStyle = '#4ade80';
        ctx.fillRect(-u * 0.003, -s * 0.4, u * 0.006, u * 0.006);
        ctx.restore();

        // thrust flame
        if (G.thrusting) {
          const flick = 0.7 + Math.random() * 0.6;
          ctx.save();
          ctx.translate(G.shipX, G.shipY);
          ctx.rotate(G.shipAngle + Math.PI / 2);
          ctx.fillStyle = '#ffb454';
          ctx.beginPath();
          ctx.moveTo(-s * 0.5, s * 0.9);
          ctx.lineTo(0, s * (1.4 + flick));
          ctx.lineTo(s * 0.5, s * 0.9);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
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
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', ' '].includes(e.key)) e.preventDefault();
        return;
      }
      switch (e.key) {
        case 'ArrowLeft': case 'a': case 'A':
          e.preventDefault(); apiRef.current.key?.('left', true); break;
        case 'ArrowRight': case 'd': case 'D':
          e.preventDefault(); apiRef.current.key?.('right', true); break;
        case 'ArrowUp': case 'w': case 'W':
          e.preventDefault(); apiRef.current.key?.('thrust', true); break;
        case ' ': case 'z': case 'Z':
          e.preventDefault();
          if (statusRef.current === 'paused') togglePause();
          else { firingRef.current = true; if (statusRef.current === 'ready' || statusRef.current === 'over') startGame(); }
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
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') apiRef.current.key?.('thrust', false);
      if (e.key === ' ' || e.key === 'z' || e.key === 'Z') firingRef.current = false;
    };

    const onVisibility = () => {
      if (document.hidden && statusRef.current === 'playing') togglePause();
    };

    const onPauseRequest = () => {
      G.keys.left = G.keys.right = G.keys.thrust = false;
      firingRef.current = false;
      if (statusRef.current === 'playing') togglePause();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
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

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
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
      const first = !G.W;
      G.W = w;
      G.H = h;
      G.u = Math.min(w, h);
      if (first) {
        G.shipX = w / 2;
        G.shipY = h / 2;
        // Pre-build wave 1 for ready screen
        const count = 3 + G.stage;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2;
          const r = Math.min(w, h) * 0.38;
          G.asteroids.push(makeAsteroidStatic(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r));
        }
      }
    };

    // helper for ready-screen asteroids (module closure can't see makeAsteroid — inline it)
    function makeAsteroidStatic(x: number, y: number) {
      const G = g.current;
      const speed = G.u * (0.05 + Math.random() * 0.08);
      const a = Math.random() * Math.PI * 2;
      const nv = 9 + Math.floor(Math.random() * 5);
      const verts: number[] = [];
      for (let i = 0; i < nv; i++) verts.push(0.72 + Math.random() * 0.4);
      return {
        x: ((x % G.W) + G.W) % G.W, y: ((y % G.H) + G.H) % G.H,
        vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
        angle: Math.random() * Math.PI * 2,
        rot: (Math.random() - 0.5) * 1.6,
        size: 0 as Size, verts, seed: Math.random(),
      };
    }

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  const handleOverlayPointer = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if (status === 'ready' || status === 'over') apiRef.current.start?.();
    else if (status === 'paused') apiRef.current.pause?.();
  };

  return (
    <>
      <div className={styles.hud}>
        <div className={styles.stat}><span>Score</span><strong>{score}</strong></div>
        <div className={styles.stat}><span>Hi-Score</span><strong>{Math.max(best, score)}</strong></div>
        <div className={styles.stat}><span>Lives</span><strong>{lives}</strong></div>
        <div className={styles.stat}><span>Wave</span><strong>{stage}</strong></div>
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
              <HoldButton className={pad.btn} label="Rotate left" onHold={(d) => apiRef.current.key?.('left', d)}>&#10226;</HoldButton>
              <HoldButton className={pad.btn} label="Rotate right" onHold={(d) => apiRef.current.key?.('right', d)}>&#10227;</HoldButton>
            </div>
            <div className={pad.cluster}>
              <HoldButton className={pad.btn} label="Thrust" onHold={(d) => apiRef.current.key?.('thrust', d)}>&#9650;</HoldButton>
              <HoldButton className={`${pad.btn} ${pad.btnWide} ${pad.btnText}`} label="Fire" onHold={(d) => apiRef.current.fire?.(d)}>FIRE</HoldButton>
            </div>
          </div>
        )}
        {status !== 'playing' && (
          <div className={styles.overlay} onPointerDown={handleOverlayPointer}>
            {status === 'ready' && (
              <>
                <div className={styles.overlayTitle}>ASTEROIDS</div>
                <div className={styles.overlaySub}>Blasters armed. The belt is live.</div>
                <div className={styles.overlayHint}>←→ ROTATE · ↑ THRUST · SPACE FIRE · screen wraps</div>
                <div className={styles.touchHint}>Left thumb rotates · right thumb thrusts and fires</div>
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

    </>
  );
};

export default Asteroids;
