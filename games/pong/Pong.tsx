import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onArcadePause } from '@/components/arcade/mobile';
import styles from './Pong.module.css';

type Status = 'ready' | 'playing' | 'paused' | 'over';

const WIN_SCORE = 7;
const PADDLE_THICKNESS = 14;
const BALL_R = 8;
const PADDLE_MARGIN = 26;
const SPEED_GAIN = 1.045;
const MAX_BOUNCE = (62 * Math.PI) / 180; // max paddle-hit angle from vertical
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
  px: number; // player paddle center-x
  tx: number; // player paddle target-x
  ax: number; // cpu paddle center-x
  ball: Ball;
  rally: number;
  serveIn: number; // seconds until ball launches
  scoreP: number;
  scoreA: number;
  keys: { left: boolean; right: boolean };
  pointerX: number; // -1 = keyboard mode
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const Pong = () => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [score, setScore] = useState({ p: 0, a: 0 });
  const [rally, setRally] = useState(0);
  const [best, setBest] = useState(() => {
    try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; }
  });
  const [status, setStatus] = useState<Status>('ready');
  const [won, setWon] = useState(false);
  const [newBest, setNewBest] = useState(false);
  const [muted, setMuted] = useState(false);

  const statusRef = useRef(status);
  const mutedRef = useRef(false);
  const bestRef = useRef(best);
  const audioRef = useRef<AudioContext | null>(null);

  const g = useRef<G>({
    W: 0, H: 0,
    px: 0, tx: 0, ax: 0,
    ball: { x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0 },
    rally: 0,
    serveIn: 0,
    scoreP: 0,
    scoreA: 0,
    keys: { left: false, right: false },
    pointerX: -1,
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
    G.ball.vx = Math.sin(ang) * sp;
    G.ball.vy = Math.cos(ang) * sp * dir;
    G.serveIn = 0.9;
  }, []);

  const resetMatch = useCallback(() => {
    const G = g.current;
    G.px = G.tx = G.W / 2;
    G.ax = G.W / 2;
    G.rally = 0;
    G.scoreP = 0;
    G.scoreA = 0;
    setNewBest(false);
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

    const paddleLength = Math.min(96, G.W * 0.24);
    const keySpeed = G.W * 0.9;
    const margin = PADDLE_MARGIN;

    // Player paddle (bottom): left/right keys adjust target, pointer follows x.
    if (G.keys.left) G.tx -= keySpeed * dt;
    if (G.keys.right) G.tx += keySpeed * dt;
    if (G.pointerX >= 0) G.tx = G.pointerX;
    G.tx = clamp(G.tx, paddleLength / 2 + 4, G.W - paddleLength / 2 - 4);
    G.px += (G.tx - G.px) * Math.min(1, dt * 16);
    G.px = clamp(G.px, paddleLength / 2 + 4, G.W - paddleLength / 2 - 4);

    // CPU paddle (top): tracks the ball with capped speed and a small deadzone.
    const aiSpeed = Math.min(G.W, G.H) * 1.05;
    const deadzone = 10;
    if (Math.abs(G.ball.x - G.ax) > deadzone) {
      const dir = Math.sign(G.ball.x - G.ax);
      G.ax += dir * Math.min(aiSpeed * dt, Math.abs(G.ball.x - G.ax) - deadzone);
      G.ax = clamp(G.ax, paddleLength / 2 + 4, G.W - paddleLength / 2 - 4);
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

    // Side walls.
    if (b.x < BALL_R) { b.x = BALL_R; b.vx = Math.abs(b.vx); sfxWall(); }
    if (b.x > G.W - BALL_R) { b.x = G.W - BALL_R; b.vx = -Math.abs(b.vx); sfxWall(); }

    const speed = Math.hypot(b.vx, b.vy);
    const maxSpeed = Math.min(G.W, G.H) * 1.6;
    const playerFace = G.H - margin - PADDLE_THICKNESS; // top face of bottom paddle
    const cpuFace = margin + PADDLE_THICKNESS; // bottom face of top paddle

    const hitPaddle = (paddleX: number, faceY: number, dirY: number) => {
      const rel = clamp((b.x - paddleX) / (paddleLength / 2), -1, 1);
      const ang = rel * MAX_BOUNCE;
      const sp = Math.min(speed * SPEED_GAIN, maxSpeed);
      b.vx = Math.sin(ang) * sp;
      b.vy = Math.cos(ang) * sp * dirY;
      // Keep the ball just outside the paddle face after the bounce.
      b.y = dirY > 0 ? faceY + BALL_R + 0.5 : faceY - BALL_R - 0.5;
      G.rally += 1;
      setRally(G.rally);
      if (G.rally > bestRef.current) {
        bestRef.current = G.rally;
        setBest(G.rally);
        setNewBest(true);
        try { localStorage.setItem(BEST_KEY, String(G.rally)); } catch { /* ignore */ }
      }
      sfxHit();
    };

    // Swept paddle collisions: the ball crossed a paddle plane this frame.
    const xOverlapPlayer = Math.abs(b.x - G.px) <= paddleLength / 2 + BALL_R;
    const xOverlapCpu = Math.abs(b.x - G.ax) <= paddleLength / 2 + BALL_R;

    if (b.vy > 0 && b.py + BALL_R <= playerFace && b.y + BALL_R >= playerFace && xOverlapPlayer) {
      hitPaddle(G.px, playerFace, -1);
    } else if (b.vy < 0 && b.py - BALL_R >= cpuFace && b.y - BALL_R <= cpuFace && xOverlapCpu) {
      hitPaddle(G.ax, cpuFace, 1);
    }

    // Scoring — the ball gets past the bottom or top paddle.
    if (b.y - BALL_R > G.H) {
      G.scoreA += 1;
      setScore({ p: G.scoreP, a: G.scoreA });
      G.rally = 0;
      setRally(0);
      sfxScore();
      if (G.scoreA >= WIN_SCORE) { setWon(false); endMatch(); return; }
      serve(1); // serve toward the player at the bottom.
    } else if (b.y + BALL_R < 0) {
      G.scoreP += 1;
      setScore({ p: G.scoreP, a: G.scoreA });
      G.rally = 0;
      setRally(0);
      sfxScore();
      if (G.scoreP >= WIN_SCORE) { setWon(true); endMatch(); return; }
      serve(-1); // serve toward the CPU at the top.
    }
  }, [serve, sfxWall, sfxHit, sfxScore, endMatch]);

  // ---------- render ----------
  function draw(ctx: CanvasRenderingContext2D, G: G) {
    const { W, H } = G;
    if (!W || !H) return;
    const paddleLength = Math.min(96, W * 0.24);

    ctx.fillStyle = COLORS.court;
    ctx.fillRect(0, 0, W, H);

    // Center dashed line + circle divide the portrait court into two ends.
    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    ctx.moveTo(0, H / 2);
    ctx.lineTo(W, H / 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, Math.min(W, H) * 0.09, 0, Math.PI * 2);
    ctx.stroke();

    // CPU score sits at the top; player score sits near the bottom paddle.
    ctx.font = `700 ${Math.max(28, Math.min(48, Math.min(W, H) * 0.13))}px ui-monospace, Menlo, Consolas, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const scoreInset = Math.max(68, Math.min(96, H * 0.24));
    ctx.fillStyle = COLORS.player;
    ctx.fillText(String(G.scoreP), W / 2, H - scoreInset);
    ctx.fillStyle = COLORS.cpu;
    ctx.fillText(String(G.scoreA), W / 2, scoreInset);

    // Horizontal paddles sit at the bottom and top edges.
    ctx.fillStyle = COLORS.player;
    ctx.fillRect(
      G.px - paddleLength / 2,
      H - PADDLE_MARGIN - PADDLE_THICKNESS,
      paddleLength,
      PADDLE_THICKNESS,
    );
    ctx.fillStyle = COLORS.cpu;
    ctx.fillRect(
      G.ax - paddleLength / 2,
      PADDLE_MARGIN,
      paddleLength,
      PADDLE_THICKNESS,
    );

    // Ball (pulses while serving)
    const b = G.ball;
    const r = G.serveIn > 0 ? BALL_R * (0.7 + 0.3 * Math.sin(performance.now() / 90)) : BALL_R;
    ctx.fillStyle = COLORS.ball;
    ctx.beginPath();
    ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
    ctx.fill();
  }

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
        G.px = G.tx = G.ax = w / 2;
        G.ball.x = w / 2;
        G.ball.y = h / 2;
        G.ball.px = G.ball.x;
        G.ball.py = G.ball.y;
      } else {
        const halfPaddle = Math.min(96, w * 0.24) / 2 + 4;
        G.px = clamp(G.px, halfPaddle, w - halfPaddle);
        G.tx = clamp(G.tx, halfPaddle, w - halfPaddle);
        G.ax = clamp(G.ax, halfPaddle, w - halfPaddle);
        G.ball.x = clamp(G.ball.x, BALL_R, w - BALL_R);
        G.ball.px = clamp(G.ball.px, BALL_R, w - BALL_R);
        G.ball.y = clamp(G.ball.y, BALL_R, h - BALL_R);
        G.ball.py = clamp(G.ball.py, BALL_R, h - BALL_R);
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

  // ---------- input ----------
  const onPointerMove = (e: React.PointerEvent) => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const halfPaddle = Math.min(96, g.current.W * 0.24) / 2 + 4;
    g.current.pointerX = clamp(x, halfPaddle, g.current.W - halfPaddle);
    g.current.tx = g.current.pointerX;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    onPointerMove(e);
    if (statusRef.current === 'ready' || statusRef.current === 'over') startGame();
    else if (statusRef.current === 'paused') togglePause();
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key;
      if (k === 'ArrowLeft' || k === 'a' || k === 'A') { g.current.keys.left = true; g.current.pointerX = -1; e.preventDefault(); return; }
      if (k === 'ArrowRight' || k === 'd' || k === 'D') { g.current.keys.right = true; g.current.pointerX = -1; e.preventDefault(); return; }
      if (k === ' ' || k === 'Enter' || k === 'p' || k === 'P') {
        e.preventDefault();
        if (statusRef.current === 'playing' || statusRef.current === 'paused') togglePause();
        else startGame();
        return;
      }
      if (k === 'm' || k === 'M') toggleMute();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') g.current.keys.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') g.current.keys.right = false;
    };
    const offPause = onArcadePause(() => {
      if (statusRef.current === 'playing') togglePause();
    });

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      offPause();
    };
  }, [startGame, togglePause, toggleMute]);

  return (
    <>
      <div className={styles.hud}>
        <div className={styles.stat}><span>You</span><strong>{score.p}</strong></div>
        <div className={styles.stat}><span>Cpu</span><strong>{score.a}</strong></div>
        <div className={styles.stat}><span>Rally</span><strong>{rally}</strong></div>
        <div className={styles.stat}><span>Best</span><strong>{best}</strong></div>
        <div className={styles.hudButtons}>
          <button className={styles.soundBtn} onClick={togglePause} disabled={status === 'ready' || status === 'over'}>
            {status === 'paused' ? '[RESUME]' : '[PAUSE]'}
          </button>
          <button className={styles.soundBtn} onClick={toggleMute}>{muted ? '[SND:OFF]' : '[SND:ON]'}</button>
        </div>
      </div>

      <div className={styles.stage}>
      <div
        className={styles.wrap}
        ref={wrapRef}
        onPointerMove={onPointerMove}
        onPointerDown={onPointerDown}
        onContextMenu={(e) => e.preventDefault()}
      >
        <canvas ref={canvasRef} className={styles.canvas} />
        {status !== 'playing' && (
          <div className={styles.overlay}>
            {status === 'ready' && (
              <>
                <div className={styles.overlayTitle}>PONG</div>
                <div className={styles.overlaySub}>First to {WIN_SCORE} · You vs CPU</div>
                <div className={styles.overlayHint}>Drag anywhere to slide your paddle · ← → keys on desktop</div>
                <button className={styles.actionBtn} onClick={startGame}>Start</button>
              </>
            )}
            {status === 'paused' && (
              <>
                <div className={styles.overlayTitle}>Paused</div>
                <button className={styles.actionBtn} onClick={togglePause}>Resume</button>
                <div className={styles.overlayHint}>Press Space or tap to resume</div>
              </>
            )}
            {status === 'over' && (
              <>
                <div className={styles.overlayTitle}>{won ? 'You Win' : 'CPU Wins'}</div>
                {newBest && <div className={styles.newBest}>NEW BEST RALLY!</div>}
                <div className={styles.overlaySub}>Final {score.p} — {score.a} · Best rally {best}</div>
                <button className={styles.actionBtn} onClick={startGame}>Play Again</button>
                <div className={styles.overlayHint}>Press Space or tap to restart</div>
              </>
            )}
          </div>
        )}
      </div>
      </div>
    </>
  );
};

export default Pong;
