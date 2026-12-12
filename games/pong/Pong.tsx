import React, { useCallback, useEffect, useRef, useState } from 'react';
import styles from './Pong.module.css';

type Status = 'ready' | 'playing' | 'paused' | 'over';

const WIN_SCORE = 7;
const PADDLE_W = 14;
const BALL_R = 8;
const PADDLE_MARGIN = 26;
const SPEED_GAIN = 1.045;
const MAX_BOUNCE = (62 * Math.PI) / 180; // max paddle-hit angle from horizontal
const BEST_KEY = 'arcade-best-pong';

const COLORS = {
  court: '#0d1a2b',
  grid: 'rgba(92, 200, 255, 0.16)',
  player: '#5cc8ff',
  cpu: '#4a7f9f',
  ball: '#c8ecff',
};

interface Ball {
  x: number;
  y: number;
  px: number; // previous position (for swept collision)
  py: number;
  vx: number;
  vy: number;
}

interface G {
  W: number;
  H: number;
  py: number; // player paddle center-y
  ty: number; // player paddle target-y
  ay: number; // cpu paddle center-y
  ball: Ball;
  rally: number;
  serveIn: number; // seconds until ball launches
  scoreP: number;
  scoreA: number;
  keys: { up: boolean; down: boolean };
  pointerY: number; // -1 = keyboard mode
  newBest: boolean;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const Pong = () => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [score, setScore] = useState({ p: 0, a: 0 });
  const [rally, setRally] = useState(0);
  const [best, setBest] = useState(0);
  const [status, setStatus] = useState<Status>('ready');
  const [won, setWon] = useState(false);
  const [muted, setMuted] = useState(false);

  const statusRef = useRef(status);
  const mutedRef = useRef(false);
  const bestRef = useRef(0);
  const audioRef = useRef<AudioContext | null>(null);

  const g = useRef<G>({
    W: 0, H: 0,
    py: 0, ty: 0, ay: 0,
    ball: { x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0 },
    rally: 0,
    serveIn: 0,
    scoreP: 0,
    scoreA: 0,
    keys: { up: false, down: false },
    pointerY: -1,
    newBest: false,
  });

  const setStatusSync = useCallback((v: Status) => {
    statusRef.current = v;
    setStatus(v);
  }, []);

  // ---------- audio ----------
  const ensureAudio = () => {
    if (!audioRef.current) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioRef.current = new Ctx();
    }
    if (audioRef.current.state === 'suspended') void audioRef.current.resume();
  };

  const playTone = useCallback((freqA: number, freqB: number, duration: number, type: OscillatorType = 'square', volume = 0.04) => {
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
  }, []);

  const sfxHit = useCallback(() => playTone(340, 520, 0.05, 'square', 0.035), [playTone]);
  const sfxWall = useCallback(() => playTone(220, 220, 0.04, 'square', 0.02), [playTone]);
  const sfxScore = useCallback(() => playTone(420, 120, 0.3, 'sawtooth', 0.05), [playTone]);
  const sfxWin = useCallback(() => {
    playTone(523, 523, 0.12, 'triangle', 0.06);
    setTimeout(() => playTone(659, 659, 0.12, 'triangle', 0.06), 120);
    setTimeout(() => playTone(784, 784, 0.3, 'triangle', 0.06), 240);
  }, [playTone]);

  // ---------- game flow ----------
  const serve = useCallback((dir: number) => {
    const G = g.current;
    const sp = Math.min(G.W, G.H) * 0.85;
    const ang = Math.random() * 0.6 - 0.3;
    G.ball.x = G.W / 2;
    G.ball.y = G.H / 2;
    G.ball.px = G.ball.x;
    G.ball.py = G.ball.y;
    G.ball.vx = Math.cos(ang) * sp * dir;
    G.ball.vy = Math.sin(ang) * sp;
    G.serveIn = 0.9;
  }, []);

  const resetMatch = useCallback(() => {
    const G = g.current;
    G.py = G.ty = G.H / 2;
    G.ay = G.H / 2;
    G.rally = 0;
    G.scoreP = 0;
    G.scoreA = 0;
    G.newBest = false;
    setScore({ p: 0, a: 0 });
    setRally(0);
    serve(Math.random() < 0.5 ? 1 : -1);
  }, [serve]);

  const startGame = useCallback(() => {
    ensureAudio();
    resetMatch();
    setWon(false);
    setStatusSync('playing');
    playTone(400, 800, 0.15, 'square', 0.05);
  }, [resetMatch, setStatusSync, playTone]);

  const togglePause = useCallback(() => {
    if (statusRef.current === 'playing') {
      setStatusSync('paused');
      playTone(300, 200, 0.1, 'sine', 0.05);
    } else if (statusRef.current === 'paused') {
      setStatusSync('playing');
      playTone(300, 500, 0.1, 'sine', 0.05);
    }
  }, [setStatusSync, playTone]);

  const toggleMute = useCallback(() => {
    mutedRef.current = !mutedRef.current;
    setMuted(mutedRef.current);
  }, []);

  const endMatch = useCallback(() => {
    setStatusSync('over');
    sfxWin();
  }, [setStatusSync, sfxWin]);

  // ---------- update ----------
  const update = useCallback((dt: number) => {
    const G = g.current;
    if (!G.W || !G.H) return;

    const ph = Math.min(96, G.H * 0.2);
    const keySpeed = G.H * 0.9;
    const margin = PADDLE_MARGIN;

    // Player paddle (left): keys adjust target, pointer sets target directly
    if (G.keys.up) G.ty -= keySpeed * dt;
    if (G.keys.down) G.ty += keySpeed * dt;
    if (G.pointerY >= 0) G.ty = G.pointerY;
    G.ty = clamp(G.ty, ph / 2 + 4, G.H - ph / 2 - 4);
    G.py += (G.ty - G.py) * Math.min(1, dt * 16);
    G.py = clamp(G.py, ph / 2 + 4, G.H - ph / 2 - 4);

    // CPU paddle (right): tracks ball with capped speed + deadzone
    const aiSpeed = Math.min(G.W, G.H) * 1.05;
    const deadzone = 10;
    if (Math.abs(G.ball.y - G.ay) > deadzone) {
      const dir = Math.sign(G.ball.y - G.ay);
      G.ay += dir * Math.min(aiSpeed * dt, Math.abs(G.ball.y - G.ay) - deadzone);
      G.ay = clamp(G.ay, ph / 2 + 4, G.H - ph / 2 - 4);
    }

    if (G.serveIn > 0) {
      G.serveIn -= dt;
      return;
    }

    const b = G.ball;
    b.px = b.x;
    b.py = b.y;
    b.x += b.vx * dt;
    b.y += b.vy * dt;

    // Top/bottom walls
    if (b.y < BALL_R) { b.y = BALL_R; b.vy = Math.abs(b.vy); sfxWall(); }
    if (b.y > G.H - BALL_R) { b.y = G.H - BALL_R; b.vy = -Math.abs(b.vy); sfxWall(); }

    const speed = Math.hypot(b.vx, b.vy);
    const maxSpeed = Math.min(G.W, G.H) * 1.6;
    const playerFace = margin + PADDLE_W;   // right face of left paddle
    const cpuFace = G.W - margin - PADDLE_W; // left face of right paddle

    const hitPaddle = (paddleY: number, faceX: number, dirX: number) => {
      const rel = clamp((b.y - paddleY) / (ph / 2), -1, 1);
      const ang = rel * MAX_BOUNCE;
      const sp = Math.min(speed * SPEED_GAIN, maxSpeed);
      b.vx = Math.cos(ang) * sp * dirX;
      b.vy = Math.sin(ang) * sp;
      // Place ball just outside the paddle face — no teleporting
      b.x = dirX > 0 ? faceX + BALL_R + 0.5 : faceX - BALL_R - 0.5;
      G.rally += 1;
      setRally(G.rally);
      if (G.rally > bestRef.current) {
        bestRef.current = G.rally;
        setBest(G.rally);
        G.newBest = true;
        try { localStorage.setItem(BEST_KEY, String(G.rally)); } catch { /* ignore */ }
      }
      sfxHit();
    };

    // Swept paddle collisions: ball crossed the paddle plane this frame
    const yOverlapPlayer = Math.abs(b.y - G.py) <= ph / 2 + BALL_R;
    const yOverlapCpu = Math.abs(b.y - G.ay) <= ph / 2 + BALL_R;

    if (b.vx < 0 && b.px - BALL_R >= playerFace && b.x - BALL_R <= playerFace && yOverlapPlayer) {
      hitPaddle(G.py, playerFace, 1);
    } else if (b.vx > 0 && b.px + BALL_R <= cpuFace && b.x + BALL_R >= cpuFace && yOverlapCpu) {
      hitPaddle(G.ay, cpuFace, -1);
    }

    // Scoring — ball exits left/right
    if (b.x + BALL_R < 0) {
      G.scoreA += 1;
      setScore({ p: G.scoreP, a: G.scoreA });
      G.rally = 0;
      setRally(0);
      sfxScore();
      if (G.scoreA >= WIN_SCORE) { setWon(false); endMatch(); return; }
      serve(-1); // serve toward the conceding side (player, left)
    } else if (b.x - BALL_R > G.W) {
      G.scoreP += 1;
      setScore({ p: G.scoreP, a: G.scoreA });
      G.rally = 0;
      setRally(0);
      sfxScore();
      if (G.scoreP >= WIN_SCORE) { setWon(true); endMatch(); return; }
      serve(1);
    }
  }, [serve, sfxWall, sfxHit, sfxScore, endMatch]);

  // ---------- render loop ----------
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
      if (first) {
        G.py = G.ty = G.ay = h / 2;
        G.ball.x = w / 2;
        G.ball.y = h / 2;
        G.ball.px = G.ball.x;
        G.ball.py = G.ball.y;
      }
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (statusRef.current === 'playing') update(dt);
      draw(ctx, g.current);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [update]);

  const draw = (ctx: CanvasRenderingContext2D, G: G) => {
    const { W, H } = G;
    if (!W || !H) return;
    const ph = Math.min(96, H * 0.2);

    ctx.fillStyle = COLORS.court;
    ctx.fillRect(0, 0, W, H);

    // Center dashed line + circle
    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    ctx.moveTo(W / 2, 0);
    ctx.lineTo(W / 2, H);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, Math.min(W, H) * 0.09, 0, Math.PI * 2);
    ctx.stroke();

    // Scores
    ctx.font = '700 52px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = COLORS.player;
    ctx.fillText(String(G.scoreP), W / 2 - Math.min(W, H) * 0.2, Math.min(W, H) * 0.11 + 18);
    ctx.fillStyle = COLORS.cpu;
    ctx.fillText(String(G.scoreA), W / 2 + Math.min(W, H) * 0.2, Math.min(W, H) * 0.11 + 18);

    // Paddles (vertical bars on left/right edges)
    ctx.fillStyle = COLORS.player;
    ctx.fillRect(PADDLE_MARGIN, G.py - ph / 2, PADDLE_W, ph);
    ctx.fillStyle = COLORS.cpu;
    ctx.fillRect(W - PADDLE_MARGIN - PADDLE_W, G.ay - ph / 2, PADDLE_W, ph);

    // Ball (pulses while serving)
    const b = G.ball;
    const r = G.serveIn > 0 ? BALL_R * (0.7 + 0.3 * Math.sin(performance.now() / 90)) : BALL_R;
    ctx.fillStyle = COLORS.ball;
    ctx.beginPath();
    ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
    ctx.fill();
  };

  // ---------- input ----------
  const onPointerMove = (e: React.PointerEvent) => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    const y = e.clientY - rect.top;
    const ph = Math.min(96, g.current.H * 0.2);
    g.current.pointerY = clamp(y, ph / 2 + 4, g.current.H - ph / 2 - 4);
    g.current.ty = g.current.pointerY;
  };

  const onPointerDown = () => {
    if (statusRef.current === 'ready' || statusRef.current === 'over') startGame();
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key;
      if (k === 'ArrowUp' || k === 'w' || k === 'W') { g.current.keys.up = true; g.current.pointerY = -1; e.preventDefault(); return; }
      if (k === 'ArrowDown' || k === 's' || k === 'S') { g.current.keys.down = true; g.current.pointerY = -1; e.preventDefault(); return; }
      if (k === ' ' || k === 'Enter' || k === 'p' || k === 'P') {
        e.preventDefault();
        if (statusRef.current === 'playing' || statusRef.current === 'paused') togglePause();
        else startGame();
        return;
      }
      if (k === 'm' || k === 'M') toggleMute();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') g.current.keys.up = false;
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') g.current.keys.down = false;
    };
    const onVisibility = () => {
      if (document.hidden && statusRef.current === 'playing') togglePause();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [startGame, togglePause, toggleMute]);

  // Load best rally
  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem(BEST_KEY));
      if (saved > 0) {
        bestRef.current = saved;
        setBest(saved);
      }
    } catch { /* ignore */ }
  }, []);

  return (
    <>
      <div className={styles.hud}>
        <div className={styles.stat}><span>You</span><strong>{score.p}</strong></div>
        <div className={styles.stat}><span>Cpu</span><strong>{score.a}</strong></div>
        <div className={styles.stat}><span>Rally</span><strong>{rally}</strong></div>
        <div className={styles.stat}><span>Best</span><strong>{best}</strong></div>
        <button className={styles.soundBtn} onClick={toggleMute}>{muted ? '[SND:OFF]' : '[SND:ON]'}</button>
      </div>

      <div
        className={styles.wrap}
        ref={wrapRef}
        onPointerMove={onPointerMove}
        onPointerDown={onPointerDown}
      >
        <canvas ref={canvasRef} className={styles.canvas} />
        {status !== 'playing' && (
          <div className={styles.overlay}>
            {status === 'ready' && (
              <>
                <div className={styles.overlayTitle}>PONG</div>
                <div className={styles.overlaySub}>First to {WIN_SCORE} · You vs CPU</div>
                <div className={styles.overlayHint}>Move mouse / drag / up-down keys — first to {WIN_SCORE} wins</div>
                <button className={styles.actionBtn} onClick={startGame}>Start</button>
              </>
            )}
            {status === 'paused' && (
              <>
                <div className={styles.overlayTitle}>Paused</div>
                <button className={styles.actionBtn} onClick={togglePause}>Resume</button>
                <div className={styles.overlayHint}>Press Space to resume</div>
              </>
            )}
            {status === 'over' && (
              <>
                <div className={styles.overlayTitle}>{won ? 'You Win' : 'CPU Wins'}</div>
                {g.current.newBest && <div className={styles.newBest}>NEW BEST RALLY!</div>}
                <div className={styles.overlaySub}>Final {score.p} — {score.a} · Best rally {best}</div>
                <button className={styles.actionBtn} onClick={startGame}>Play Again</button>
                <div className={styles.overlayHint}>Press Space to restart</div>
              </>
            )}
          </div>
        )}
      </div>
    </>
  );
};

export default Pong;
