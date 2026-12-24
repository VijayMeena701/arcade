import React, { useEffect, useRef, useState } from 'react';
import { ARCADE_PAUSE_EVENT } from '@/components/arcade/mobile';
import { GameHud } from '@/components/arcade/hud';
import styles from './Breakout.module.css';

type Status = 'ready' | 'playing' | 'paused' | 'over';

const BEST_KEY = 'arcade-best-breakout';
const COLS = 12;
const MAX_ROWS = 8;
const START_ROWS = 6;
const LIVES = 3;

const ROW_COLORS = ['#5cc8ff', '#4ade80', '#ffb454', '#b78cff', '#ff6b6b', '#60a5fa', '#fb923c', '#f472b6'];

interface Brick {
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  alive: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

interface G {
  W: number;
  H: number;
  u: number;
  px: number;      // paddle center x
  tx: number;      // paddle target x
  pw: number;
  ph: number;
  py: number;
  ball: { x: number; y: number; px: number; py: number; vx: number; vy: number; r: number };
  bricks: Brick[];
  particles: Particle[];
  rows: number;
  score: number;
  lives: number;
  level: number;
  launched: boolean;
  keys: { left: boolean; right: boolean };
  pointerX: number; // -1 = keyboard mode
  serveFlash: number;
}

type Api = {
  start: () => void;
  launch: () => void;
  pause: () => void;
  mute: () => void;
  setPointer: (x: number) => void;
  key: (which: 'left' | 'right', down: boolean) => void;
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// Shared brick layout — used by the engine and the initial resize pass
const layoutBricks = (W: number, H: number, u: number, rows: number): Brick[] => {
  const areaW = W * 0.9;
  const areaX = (W - areaW) / 2;
  const top = H * 0.09;
  const bh = u * 0.034;
  const gap = u * 0.008;
  const bw = (areaW - gap * (COLS - 1)) / COLS;
  const bricks: Brick[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < COLS; c++) {
      bricks.push({
        x: areaX + c * (bw + gap),
        y: top + r * (bh + gap),
        w: bw,
        h: bh,
        color: ROW_COLORS[r % ROW_COLORS.length],
        alive: true,
      });
    }
  }
  return bricks;
};

const Breakout = () => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(LIVES);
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
    px: 0, tx: 0, pw: 0, ph: 0, py: 0,
    ball: { x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, r: 0 },
    bricks: [],
    particles: [],
    rows: START_ROWS,
    score: 0,
    lives: LIVES,
    level: 1,
    launched: false,
    keys: { left: false, right: false },
    pointerX: -1,
    serveFlash: 0,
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

    const ballSpeed = () => G.u * (0.5 + (G.level - 1) * 0.05);
    const paddleW = () => G.u * 0.18;
    const paddleH = () => G.u * 0.022;
    const paddleY = () => G.H - G.u * 0.1;
    const ballR = () => G.u * 0.015;

    const buildBricks = () => {
      G.bricks = layoutBricks(G.W, G.H, G.u, G.rows);
    };

    const resetBall = () => {
      G.launched = false;
      G.ball.x = G.px;
      G.ball.y = paddleY() - ballR() - 2;
      G.ball.vx = 0;
      G.ball.vy = 0;
      G.serveFlash = 1;
    };

    const launch = () => {
      if (statusRef.current !== 'playing' || G.launched) return;
      const ang = (Math.random() < 0.5 ? -1 : 1) * (Math.PI / 4 + Math.random() * 0.25);
      const sp = ballSpeed();
      G.ball.vx = Math.cos(ang) * sp;
      G.ball.vy = -Math.abs(Math.sin(ang)) * sp;
      G.launched = true;
      playTone(300, 600, 0.08, 'square', 0.045);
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
      playTone(300, 60, 0.5, 'sawtooth', 0.06);
    };

    const nextLevel = () => {
      G.level += 1;
      G.rows = Math.min(MAX_ROWS, G.rows + 1);
      setLevel(G.level);
      buildBricks();
      resetBall();
      playTone(500, 1000, 0.2, 'triangle', 0.05);
    };

    const loseLife = () => {
      G.lives -= 1;
      setLives(G.lives);
      playTone(200, 80, 0.25, 'sawtooth', 0.05);
      if (G.lives <= 0) {
        gameOver();
      } else {
        resetBall();
      }
    };

    const burst = (x: number, y: number, color: string) => {
      for (let i = 0; i < 10; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = G.u * (0.1 + Math.random() * 0.25);
        G.particles.push({
          x, y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - G.u * 0.1,
          life: 0.5 + Math.random() * 0.3,
          color,
        });
      }
    };

    const startGame = () => {
      ensureAudio();
      G.score = 0;
      G.lives = LIVES;
      G.level = 1;
      G.rows = START_ROWS;
      G.px = G.W / 2;
      G.tx = G.px;
      setScore(0);
      setLives(LIVES);
      setLevel(1);
      buildBricks();
      resetBall();
      statusRef.current = 'playing';
      setStatus('playing');
      playTone(400, 800, 0.15, 'square', 0.05);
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

    const onFlapInput = () => {
      if (statusRef.current === 'ready' || statusRef.current === 'over') {
        startGame();
        return;
      }
      if (statusRef.current === 'paused') return;
      launch();
    };

    apiRef.current = {
      start: startGame,
      launch,
      pause: togglePause,
      mute: toggleMute,
      setPointer: (x: number) => { G.pointerX = x; },
      key: (which, down) => { G.keys[which] = down; },
    };

    // ---------- update ----------
    const update = (dt: number) => {
      const b = G.ball;
      const pw = paddleW();
      const ph = paddleH();
      const pr = ballR();
      const speed = ballSpeed();

      // Paddle movement — pointer target or keys
      const keySpeed = G.H * 1.1;
      if (G.keys.left) G.tx -= keySpeed * dt;
      if (G.keys.right) G.tx += keySpeed * dt;
      if (G.pointerX >= 0) G.tx = G.pointerX;
      G.tx = clamp(G.tx, pw / 2 + 4, G.W - pw / 2 - 4);
      G.px += (G.tx - G.px) * Math.min(1, dt * 18);
      G.px = clamp(G.px, pw / 2 + 4, G.W - pw / 2 - 4);
      G.pw = pw;
      G.ph = ph;
      G.py = paddleY();
      b.r = pr;

      // Ball stuck to paddle before launch
      if (!G.launched) {
        b.x = G.px;
        b.y = G.py - pr - 2;
        return;
      }

      b.px = b.x;
      b.py = b.y;
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      // Walls
      if (b.x - pr < 0) { b.x = pr; b.vx = Math.abs(b.vx); playTone(240, 240, 0.05, 'square', 0.03); }
      if (b.x + pr > G.W) { b.x = G.W - pr; b.vx = -Math.abs(b.vx); playTone(240, 240, 0.05, 'square', 0.03); }
      if (b.y - pr < 0) { b.y = pr; b.vy = Math.abs(b.vy); playTone(240, 240, 0.05, 'square', 0.03); }

      // Paddle collision — angle based on hit position
      if (
        b.vy > 0 &&
        b.py + pr >= G.py - ph / 2 &&
        b.py - pr <= G.py + ph / 2 &&
        b.px >= G.px - pw / 2 - pr &&
        b.px <= G.px + pw / 2 + pr
      ) {
        const rel = clamp((b.x - G.px) / (pw / 2), -1, 1);
        const ang = rel * (Math.PI / 3); // up to 60°
        const sp = Math.min(Math.hypot(b.vx, b.vy) * 1.015, speed * 1.6);
        b.vx = Math.sin(ang) * sp;
        b.vy = -Math.cos(ang) * sp;
        b.y = G.py - ph / 2 - pr - 0.5;
        playTone(340, 520, 0.06, 'square', 0.04);
      }

      // Bottom — lose life
      if (b.y - pr > G.H) {
        loseLife();
        return;
      }

      // Brick collision — first hit only per frame
      for (const brick of G.bricks) {
        if (!brick.alive) continue;
        const cx = clamp(b.x, brick.x, brick.x + brick.w);
        const cy = clamp(b.y, brick.y, brick.y + brick.h);
        const dx = b.x - cx;
        const dy = b.y - cy;
        if (dx * dx + dy * dy < pr * pr) {
          brick.alive = false;
          G.score += 10;
          setScore(G.score);
          burst(brick.x + brick.w / 2, brick.y + brick.h / 2, brick.color);
          playTone(500 + G.level * 40, 800 + G.level * 40, 0.07, 'square', 0.045);

          // Reflect along the dominant axis of the contact normal
          if (Math.abs(dx) > Math.abs(dy)) {
            b.vx = -b.vx;
          } else {
            b.vy = -b.vy;
          }
          break;
        }
      }

      // Level clear
      if (G.bricks.every((k) => !k.alive)) {
        G.score += 100;
        setScore(G.score);
        nextLevel();
        return;
      }

      // Particles
      for (const p of G.particles) {
        p.life -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += G.u * 0.8 * dt;
      }
      G.particles = G.particles.filter((p) => p.life > 0);
    };

    // ---------- draw ----------
    function draw() {
      if (!ctx || !G.W || !G.H) return;
      const { W, H, u } = G;

      ctx.fillStyle = '#0d1a2b';
      ctx.fillRect(0, 0, W, H);

      // Faint blueprint grid
      ctx.strokeStyle = 'rgba(92,200,255,0.05)';
      ctx.lineWidth = 1;
      const step = u * 0.16;
      ctx.beginPath();
      for (let x = step; x < W; x += step) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
      for (let y = step; y < H; y += step) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
      ctx.stroke();

      // Bricks
      for (const k of G.bricks) {
        if (!k.alive) continue;
        ctx.fillStyle = k.color;
        ctx.globalAlpha = 0.9;
        ctx.fillRect(k.x, k.y, k.w, k.h);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = 'rgba(10,20,32,0.55)';
        ctx.lineWidth = 1;
        ctx.strokeRect(k.x + 0.5, k.y + 0.5, k.w - 1, k.h - 1);
        // Top highlight line
        ctx.strokeStyle = 'rgba(255,255,255,0.25)';
        ctx.beginPath();
        ctx.moveTo(k.x + 2, k.y + 1.5);
        ctx.lineTo(k.x + k.w - 2, k.y + 1.5);
        ctx.stroke();
      }

      // Particles
      for (const p of G.particles) {
        ctx.globalAlpha = clamp(p.life * 2, 0, 1);
        ctx.fillStyle = p.color;
        const s = u * 0.008;
        ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
      }
      ctx.globalAlpha = 1;

      // Paddle
      ctx.fillStyle = '#5cc8ff';
      ctx.fillRect(G.px - G.pw / 2, G.py - G.ph / 2, G.pw, G.ph);
      ctx.strokeStyle = 'rgba(10,20,32,0.6)';
      ctx.lineWidth = 1;
      ctx.strokeRect(G.px - G.pw / 2 + 0.5, G.py - G.ph / 2 + 0.5, G.pw - 1, G.ph - 1);

      // Ball (blinking right after serve)
      const b = G.ball;
      if (G.serveFlash > 0) G.serveFlash -= 0.03;
      if (G.serveFlash <= 0 || Math.floor(G.serveFlash * 8) % 2 === 0) {
        ctx.fillStyle = '#e8f4ff';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r || ballR(), 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#5cc8ff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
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
        case ' ':
          e.preventDefault();
          if (statusRef.current === 'paused') togglePause();
          else onFlapInput();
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
    };

    const onVisibility = () => {
      if (document.hidden && statusRef.current === 'playing') togglePause();
    };

    const onPauseRequest = () => {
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
      else {
        // Still animate particles + idle ball-on-paddle in ready/over states
        const b = G.ball;
        if (!G.launched && G.px) { b.x = G.px; b.y = paddleY() - ballR() - 2; }
        for (const p of G.particles) {
          p.life -= dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vy += G.u * 0.8 * dt;
        }
        G.particles = G.particles.filter((p) => p.life > 0);
      }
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
      // Paddle metrics are needed even when update() isn't running (ready/over)
      G.pw = G.u * 0.18;
      G.ph = G.u * 0.022;
      G.py = h - G.u * 0.1;
      G.ball.r = G.u * 0.015;
      if (first) {
        G.px = w / 2;
        G.tx = G.px;
        if (statusRef.current === 'ready') {
          G.bricks = layoutBricks(w, h, G.u, G.rows);
        }
      } else {
        // Keep paddle/ball in bounds
        G.px = clamp(G.px, G.pw / 2, w - G.pw / 2);
        G.tx = clamp(G.tx, G.pw / 2, w - G.pw / 2);
        G.ball.x = clamp(G.ball.x, 0, w);
        G.ball.y = clamp(G.ball.y, 0, h);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = wrap.getBoundingClientRect();
      apiRef.current.setPointer?.(e.clientX - rect.left);
    };
    const onPointerDown = (e: PointerEvent) => {
      // Overlay buttons handle their own clicks; don't also start/launch here.
      if ((e.target as HTMLElement).closest('button')) return;
      const rect = wrap.getBoundingClientRect();
      apiRef.current.setPointer?.(e.clientX - rect.left);
      if (statusRef.current === 'playing' && !g.current.launched) apiRef.current.launch?.();
      else if (statusRef.current === 'ready' || statusRef.current === 'over') apiRef.current.start?.();
      else if (statusRef.current === 'paused') apiRef.current.pause?.();
    };
    const onContext = (e: Event) => e.preventDefault();

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    wrap.addEventListener('pointermove', onPointerMove);
    wrap.addEventListener('pointerdown', onPointerDown);
    wrap.addEventListener('contextmenu', onContext);
    return () => {
      ro.disconnect();
      wrap.removeEventListener('pointermove', onPointerMove);
      wrap.removeEventListener('pointerdown', onPointerDown);
      wrap.removeEventListener('contextmenu', onContext);
    };
  }, []);

  return (
    <>
      <GameHud
        stats={[
          { id: 'score', label: 'SCORE', value: score, priority: 1 },
          { id: 'lives', label: 'LIVES', value: lives, priority: 1 },
          { id: 'level', label: 'LEVEL', value: level, priority: 2 },
          { id: 'best', label: 'BEST', value: Math.max(best, score), priority: 2 },
        ]}
        primary={[
          { id: 'pause', label: status === 'paused' ? 'RESUME' : 'PAUSE', onClick: () => apiRef.current.pause?.(), disabled: status === 'ready' || status === 'over', shortcut: 'P' },
        ]}
        secondary={[
          { id: 'sound', label: muted ? 'SOUND: OFF' : 'SOUND: ON', onClick: () => apiRef.current.mute?.(), shortcut: 'M' },
        ]}
      />

      <div className={styles.wrap} ref={wrapRef}>
        <canvas ref={canvasRef} className={styles.canvas} />
        {status !== 'playing' && (
          <div className={styles.overlay}>
            {status === 'ready' && (
              <>
                <div className={styles.overlayTitle}>BREAKOUT</div>
                <div className={styles.overlaySub}>Clear the wall. Don&apos;t drop the ball.</div>
                <div className={styles.overlayHint}>DRAG / MOUSE / ←→ to move · TAP / SPACE to launch</div>
                <button className={styles.actionBtn} onClick={() => apiRef.current.start?.()}>Start</button>
              </>
            )}
            {status === 'paused' && (
              <>
                <div className={styles.overlayTitle}>Paused</div>
                <button className={styles.actionBtn} onClick={() => apiRef.current.pause?.()}>Resume</button>
                <div className={styles.overlayHint}>Press P or tap to resume</div>
              </>
            )}
            {status === 'over' && (
              <>
                <div className={styles.overlayTitle}>Game Over</div>
                <div className={styles.overlaySub}>Score {score} · Level {level}</div>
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

export default Breakout;
