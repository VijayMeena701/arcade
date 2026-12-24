import React, { useEffect, useRef, useState } from 'react';
import { ARCADE_PAUSE_EVENT } from '@/components/arcade/mobile';
import { GameHud } from '@/components/arcade/hud';
import styles from './Flappy.module.css';

type Status = 'ready' | 'playing' | 'paused' | 'over';

const BEST_KEY = 'arcade-best-flappy';
const RESPAWN_MS = 600;

interface Pipe {
  x: number;
  gapY: number;
  scored: boolean;
}

interface G {
  W: number;
  H: number;
  u: number; // unit = min(W,H); all physics scale off this
  y: number;
  vy: number;
  pipes: Pipe[];
  dist: number; // scroll distance for background parallax
  score: number;
  spawnAcc: number;
  overAt: number;
}

type Api = {
  start: () => void;
  pause: () => void;
  mute: () => void;
  flapInput: () => void;
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const Flappy = () => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [score, setScore] = useState(0);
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
    y: 0, vy: 0,
    pipes: [],
    dist: 0,
    score: 0,
    spawnAcc: 0,
    overAt: 0,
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

    const birdX = () => G.W * 0.28;
    const birdR = () => G.u * 0.04;
    const groundH = () => G.u * 0.09;
    const pipeW = () => G.u * 0.09;
    const gapH = () => G.u * 0.38;
    const spacing = () => G.u * 2.0;
    const pipeSpeed = () => G.u * (0.36 + Math.min(G.score, 40) * 0.003);

    const spawnPipe = (x?: number) => {
      // Gap must leave room for the bird (2*birdR = 0.08u) plus padding
      // above the ground strip and below the top edge
      const topMargin = G.u * 0.14;
      const botMargin = groundH() + G.u * 0.13;
      const lo = topMargin + gapH() / 2;
      const hi = G.H - botMargin - gapH() / 2;
      G.pipes.push({
        x: x ?? G.W + pipeW(),
        gapY: lo + Math.random() * Math.max(1, hi - lo),
        scored: false,
      });
    };

    const gameOver = () => {
      if (statusRef.current === 'over') return;
      G.overAt = performance.now();
      statusRef.current = 'over';
      setStatus('over');
      if (G.score > bestRef.current) {
        bestRef.current = G.score;
        setBest(G.score);
        try { localStorage.setItem(BEST_KEY, String(G.score)); } catch { /* ignore */ }
      }
      playTone(220, 60, 0.4, 'sawtooth', 0.06);
    };

    const flap = () => {
      if (statusRef.current !== 'playing') return;
      G.vy = -G.u * 0.92;
      playTone(500, 900, 0.08, 'triangle', 0.05);
    };

    const startGame = () => {
      ensureAudio();
      G.y = G.H / 2;
      G.vy = 0;
      G.pipes = [];
      G.dist = 0;
      G.score = 0;
      G.spawnAcc = 0;
      setScore(0);
      spawnPipe(G.W + pipeW());
      spawnPipe(G.W + pipeW() + spacing());
      statusRef.current = 'playing';
      setStatus('playing');
      flap();
      playTone(400, 800, 0.12, 'square', 0.05);
    };

    const onFlapInput = () => {
      if (statusRef.current === 'ready') {
        startGame();
        return;
      }
      if (statusRef.current === 'over') {
        if (performance.now() - G.overAt > RESPAWN_MS) startGame();
        return;
      }
      if (statusRef.current === 'paused') return;
      flap();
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

    apiRef.current = { start: startGame, pause: togglePause, mute: toggleMute, flapInput: onFlapInput };

    // ---------- update ----------
    const hitPipe = (px: number, top: number, bottom: number): boolean => {
      const bx = birdX();
      const by = G.y;
      const r = birdR();
      const cx = clamp(bx, px, px + pipeW());
      const cy = clamp(by, top, bottom);
      const dx = bx - cx;
      const dy = by - cy;
      return dx * dx + dy * dy < r * r;
    };

    const update = (dt: number) => {
      const speed = pipeSpeed();
      const gravity = G.u * 2.35;
      const maxFall = G.u * 1.9;

      // Bird physics
      G.vy = Math.min(G.vy + gravity * dt, maxFall);
      G.y += G.vy * dt;
      const r = birdR();
      if (G.y < r) { G.y = r; G.vy = Math.max(G.vy, 0); }

      // Ground collision
      if (G.y + r >= G.H - groundH()) {
        G.y = G.H - groundH() - r;
        gameOver();
        return;
      }

      // Pipes
      G.spawnAcc += speed * dt;
      while (G.spawnAcc >= spacing()) {
        G.spawnAcc -= spacing();
        spawnPipe();
      }

      const gh = gapH() / 2;
      for (const p of G.pipes) {
        p.x -= speed * dt;

        // Score when fully past the bird
        if (!p.scored && p.x + pipeW() < birdX() - r) {
          p.scored = true;
          G.score += 1;
          setScore(G.score);
          playTone(700, 1100, 0.09, 'square', 0.045);
        }

        // Collision: top pipe [0, gapY-gh], bottom pipe [gapY+gh, groundTop]
        if (hitPipe(p.x, 0, p.gapY - gh) || hitPipe(p.x, p.gapY + gh, G.H - groundH())) {
          gameOver();
          return;
        }
      }
      G.pipes = G.pipes.filter((p) => p.x > -pipeW() - 20);

      G.dist += speed * dt;
    };

    // ---------- draw ----------
    const draw = () => {
      if (!ctx || !G.W || !G.H) return;
      const { W, H, u } = G;
      const ground = groundH();
      const pw = pipeW();
      const gh = gapH() / 2;
      const r = birdR();
      const bx = birdX();

      // Sky
      ctx.fillStyle = '#0d1a2b';
      ctx.fillRect(0, 0, W, H);

      // Scrolling blueprint grid (parallax with distance)
      ctx.strokeStyle = 'rgba(92,200,255,0.06)';
      ctx.lineWidth = 1;
      const gridStep = u * 0.16;
      const off = G.dist % gridStep;
      ctx.beginPath();
      for (let x = -off; x < W; x += gridStep) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H - ground);
      }
      for (let y = gridStep; y < H - ground; y += gridStep) {
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
      }
      ctx.stroke();

      // Pipes
      for (const p of G.pipes) {
        const topH = p.gapY - gh;
        const botY = p.gapY + gh;
        const botH = H - ground - botY;

        ctx.fillStyle = '#0a1420';
        ctx.strokeStyle = 'rgba(92,200,255,0.55)';
        ctx.lineWidth = 1.5;

        ctx.fillRect(p.x, 0, pw, topH);
        ctx.strokeRect(p.x, 0, pw, topH);
        ctx.fillRect(p.x, botY, pw, botH);
        ctx.strokeRect(p.x, botY, pw, botH);

        // Caps (slightly wider at gap edges)
        const capH = u * 0.035;
        ctx.fillStyle = '#12304a';
        ctx.fillRect(p.x - 3, topH - capH, pw + 6, capH);
        ctx.fillRect(p.x - 3, botY, pw + 6, capH);
        ctx.strokeRect(p.x - 3, topH - capH, pw + 6, capH);
        ctx.strokeRect(p.x - 3, botY, pw + 6, capH);

        // Inner panel lines for blueprint feel
        ctx.strokeStyle = 'rgba(92,200,255,0.18)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let y = capH * 2; y < topH - capH; y += u * 0.09) {
          ctx.moveTo(p.x + 3, y);
          ctx.lineTo(p.x + pw - 3, y);
        }
        for (let y = botY + capH * 2; y < H - ground - capH; y += u * 0.09) {
          ctx.moveTo(p.x + 3, y);
          ctx.lineTo(p.x + pw - 3, y);
        }
        ctx.stroke();
      }

      // Ground strip with scrolling hatch
      ctx.fillStyle = '#0a1420';
      ctx.fillRect(0, H - ground, W, ground);
      ctx.strokeStyle = 'rgba(92,200,255,0.5)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, H - ground);
      ctx.lineTo(W, H - ground);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(92,200,255,0.15)';
      const hatch = u * 0.05;
      const hoff = G.dist % (hatch * 2);
      ctx.beginPath();
      for (let x = -hoff; x < W + hatch; x += hatch * 2) {
        ctx.moveTo(x, H - ground + 2);
        ctx.lineTo(x + hatch, H - 2);
      }
      ctx.stroke();

      // Bird — chevron dart, rotates with velocity
      const rot = clamp(G.vy / (u * 1.6), -0.45, 1.3);
      ctx.save();
      ctx.translate(bx, G.y);
      ctx.rotate(rot);
      ctx.fillStyle = '#4ade80';
      ctx.strokeStyle = 'rgba(10,20,32,0.9)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(r * 1.5, 0);
      ctx.lineTo(-r * 0.7, -r * 0.95);
      ctx.lineTo(-r * 0.25, 0);
      ctx.lineTo(-r * 0.7, r * 0.95);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#0a1420';
      ctx.beginPath();
      ctx.arc(r * 0.55, -r * 0.28, r * 0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    // ---------- input ----------
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const k = e.key;
      if (k === ' ' || k === 'ArrowUp' || k === 'w' || k === 'W') {
        e.preventDefault();
        if (statusRef.current === 'paused') togglePause();
        else onFlapInput();
      } else if (k === 'p' || k === 'P' || k === 'Escape') {
        if (statusRef.current === 'playing' || statusRef.current === 'paused') togglePause();
      } else if (k === 'm' || k === 'M') {
        toggleMute();
      }
    };

    const onVisibility = () => {
      if (document.hidden && statusRef.current === 'playing') togglePause();
    };

    const onPauseRequest = () => {
      if (statusRef.current === 'playing') togglePause();
    };

    const onPointer = (e: PointerEvent) => {
      e.preventDefault();
      onFlapInput();
    };

    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener(ARCADE_PAUSE_EVENT, onPauseRequest);
    const canvasEl = canvasRef.current;
    canvasEl?.addEventListener('pointerdown', onPointer);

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
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener(ARCADE_PAUSE_EVENT, onPauseRequest);
      canvasEl?.removeEventListener('pointerdown', onPointer);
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
        G.y = h / 2;
      } else {
        // Keep bird and pipe gaps inside the new bounds after resize/rotation
        const r = G.u * 0.04;
        const gh = (G.u * 0.38) / 2;
        const top = G.u * 0.14 + gh;
        const bot = h - (G.u * 0.09 + G.u * 0.13) - gh;
        for (const p of G.pipes) p.gapY = clamp(p.gapY, top, bot);
        G.y = clamp(G.y, r, h - G.u * 0.09 - r);
      }
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  const handleOverlayPointer = (e: React.PointerEvent) => {
    // Let buttons handle their own clicks without also triggering flap/start
    if ((e.target as HTMLElement).closest('button')) return;
    if (status === 'paused') apiRef.current.pause?.();
    else apiRef.current.flapInput?.();
  };

  return (
    <>
      <GameHud
        stats={[
          { id: 'score', label: 'SCORE', value: score, priority: 1 },
          { id: 'best', label: 'BEST', value: Math.max(best, score), priority: 1 },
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
          <div className={styles.overlay} onPointerDown={handleOverlayPointer}>
            {status === 'ready' && (
              <>
                <div className={styles.overlayTitle}>FLAPPY</div>
                <div className={styles.overlaySub}>Thread the gaps. Don&apos;t touch anything.</div>
                <div className={styles.overlayHint}>SPACE / CLICK / TAP to flap</div>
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
                <div className={styles.overlaySub}>Score {score} · Best {Math.max(best, score)}</div>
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

export default Flappy;
