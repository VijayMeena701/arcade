import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ARCADE_PAUSE_EVENT, HoldButton, PressButton } from '@/components/arcade/mobile';
import { GameHud } from '@/components/arcade/hud';
import {
  BALL_R,
  createPinballState,
  stepPinball,
  TABLE_H,
  TABLE_W,
  type Flipper,
  type PinballEventKind,
  type PinballState,
} from './physics';
import styles from './Pinball.module.css';

type Status = 'ready' | 'playing' | 'paused' | 'over';

const BEST_KEY = 'arcade-best-pinball';

const readBest = (): number => {
  if (typeof window === 'undefined') return 0;
  try {
    return Number(window.localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
};

const drawFlipper = (ctx: CanvasRenderingContext2D, f: Flipper, accent: string) => {
  const cos = Math.cos(f.angle);
  const sin = Math.sin(f.angle);
  const nx = -sin;
  const ny = cos;
  const ex = f.px + cos * f.length;
  const ey = f.py + sin * f.length;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(f.px + nx * f.rBase, f.py + ny * f.rBase);
  ctx.lineTo(ex + nx * f.rTip, ey + ny * f.rTip);
  ctx.arc(ex, ey, f.rTip, f.angle + Math.PI / 2, f.angle - Math.PI / 2, true);
  ctx.lineTo(f.px - nx * f.rBase, f.py - ny * f.rBase);
  ctx.arc(f.px, f.py, f.rBase, f.angle - Math.PI / 2, f.angle + Math.PI / 2, true);
  ctx.closePath();

  const grad = ctx.createLinearGradient(f.px, f.py - 12, ex, ey + 12);
  grad.addColorStop(0, f.pressed ? '#ffe8a3' : '#e2ebf4');
  grad.addColorStop(1, f.pressed ? accent : '#8ca0b5');
  ctx.fillStyle = grad;
  ctx.shadowColor = f.pressed ? accent : 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = f.pressed ? 14 : 6;
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = f.pressed ? '#ffffff' : '#263648';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(f.px, f.py, 4, 0, Math.PI * 2);
  ctx.fillStyle = '#182432';
  ctx.fill();
  ctx.restore();
};

const renderTable = (ctx: CanvasRenderingContext2D, state: PinballState, timeSec: number) => {
  ctx.clearRect(0, 0, TABLE_W, TABLE_H);

  ctx.save();
  if (state.shake > 0.1) {
    const sx = (Math.random() - 0.5) * state.shake * 1.4;
    const sy = (Math.random() - 0.5) * state.shake * 1.4;
    ctx.translate(sx, sy);
  }

  // Cabinet felt background
  const bg = ctx.createLinearGradient(0, 0, 0, TABLE_H);
  bg.addColorStop(0, '#071320');
  bg.addColorStop(0.55, '#0b1b2c');
  bg.addColorStop(1, '#07101b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, TABLE_W, TABLE_H);

  // Subtle blueprint grid
  ctx.strokeStyle = 'rgba(92, 200, 255, 0.05)';
  ctx.lineWidth = 1;
  for (let x = 20; x < TABLE_W; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, TABLE_H);
    ctx.stroke();
  }
  for (let y = 20; y < TABLE_H; y += 28) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(TABLE_W, y);
    ctx.stroke();
  }

  // Center table emblem & multiplier callout
  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255, 180, 84, 0.12)';
  ctx.font = '800 32px ui-monospace, monospace';
  ctx.fillText(`${state.multiplier}×`, 209, 430);
  ctx.font = '700 10px ui-monospace, monospace';
  ctx.fillStyle = 'rgba(195, 224, 245, 0.25)';
  ctx.fillText('BONUS MULTIPLIER', 209, 448);

  // Status banner etched on playfield
  if (state.messageTimer > 0 && state.statusMessage) {
    ctx.fillStyle = state.tilted ? '#ff6b6b' : '#ffe08a';
    ctx.font = '800 12px ui-monospace, monospace';
    ctx.fillText(state.statusMessage, 209, 535);
  }
  ctx.restore();

  // Ball save lamp between flippers
  const saveLit = state.ballSaveTimer > 0 && (state.ballSaveTimer > 3 || Math.floor(timeSec * 8) % 2 === 0);
  ctx.save();
  ctx.beginPath();
  ctx.arc(206, 704, 13, 0, Math.PI * 2);
  ctx.fillStyle = saveLit ? 'rgba(92, 225, 230, 0.3)' : 'rgba(255, 255, 255, 0.04)';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = saveLit ? '#5ce1e6' : 'rgba(92, 200, 255, 0.2)';
  ctx.stroke();
  ctx.fillStyle = saveLit ? '#c8fbff' : 'rgba(150, 178, 202, 0.35)';
  ctx.font = '800 7px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('SAVE', 206, 707);
  ctx.restore();

  // Left outlane kickback shield
  if (state.kickbackLit) {
    ctx.save();
    ctx.strokeStyle = '#5ce1e6';
    ctx.lineWidth = 3;
    ctx.shadowColor = '#5ce1e6';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(18, 610);
    ctx.lineTo(46, 610);
    ctx.stroke();
    ctx.restore();
  }

  // Rollover lanes (B · O · N)
  for (const lane of state.lanes) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(lane.x, lane.y, lane.r, 0, Math.PI * 2);
    ctx.fillStyle = lane.lit ? 'rgba(100, 240, 163, 0.28)' : 'rgba(14, 30, 48, 0.7)';
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = lane.lit ? '#64f0a3' : 'rgba(140, 180, 210, 0.35)';
    if (lane.lit) {
      ctx.shadowColor = '#64f0a3';
      ctx.shadowBlur = 12;
    }
    ctx.stroke();
    ctx.fillStyle = lane.lit ? '#e0ffef' : '#7896ad';
    ctx.font = '800 12px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lane.label, lane.x, lane.y + 1);
    ctx.restore();
  }

  // Left orbit spinner
  ctx.save();
  const spinScale = Math.cos(state.spinner.angle);
  ctx.strokeStyle = '#64f0a3';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(state.spinner.x - state.spinner.halfWidth, state.spinner.y);
  ctx.lineTo(state.spinner.x + state.spinner.halfWidth, state.spinner.y);
  ctx.stroke();
  ctx.fillStyle = 'rgba(100, 240, 163, 0.35)';
  ctx.fillRect(
    state.spinner.x - 16,
    state.spinner.y - Math.max(1.5, Math.abs(spinScale) * 8),
    32,
    Math.max(3, Math.abs(spinScale) * 16),
  );
  ctx.restore();

  // Table walls & slingshots
  for (const wall of state.walls) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(wall.x1, wall.y1);
    ctx.lineTo(wall.x2, wall.y2);
    if (wall.oneWayNormal) {
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(92, 225, 230, 0.55)';
      ctx.lineWidth = 2;
    } else if (wall.isSlingshot) {
      ctx.strokeStyle = '#ff9f43';
      ctx.lineWidth = 4;
      ctx.shadowColor = '#ff9f43';
      ctx.shadowBlur = 8;
    } else {
      ctx.strokeStyle = '#5ca7d8';
      ctx.lineWidth = 3;
    }
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }

  // Drop targets
  for (const target of state.targets) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(target.x1, target.y1);
    ctx.lineTo(target.x2, target.y2);
    ctx.lineCap = 'round';
    if (target.down) {
      ctx.strokeStyle = 'rgba(244, 114, 182, 0.18)';
      ctx.lineWidth = 2;
    } else {
      ctx.strokeStyle = target.flash > 0 ? '#ffffff' : '#f472b6';
      ctx.lineWidth = 5;
      ctx.shadowColor = '#f472b6';
      ctx.shadowBlur = 10;
    }
    ctx.stroke();
    ctx.restore();
  }

  // Pop bumpers
  for (const bumper of state.bumpers) {
    ctx.save();
    if (bumper.flash > 0) {
      ctx.beginPath();
      ctx.arc(bumper.x, bumper.y, bumper.r + (1 - bumper.flash) * 18, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 212, 71, ${bumper.flash * 0.7})`;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }

    const grad = ctx.createRadialGradient(
      bumper.x - 5,
      bumper.y - 5,
      3,
      bumper.x,
      bumper.y,
      bumper.r,
    );
    grad.addColorStop(0, bumper.flash > 0.1 ? '#ffffff' : '#ffe484');
    grad.addColorStop(0.65, bumper.flash > 0.1 ? '#ffb703' : '#d97706');
    grad.addColorStop(1, '#5a2b0c');

    ctx.beginPath();
    ctx.arc(bumper.x, bumper.y, bumper.r, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.shadowColor = '#ffb703';
    ctx.shadowBlur = bumper.flash > 0.1 ? 22 : 10;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#fff5cc';
    ctx.stroke();

    ctx.fillStyle = '#241103';
    ctx.font = '800 10px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(bumper.points), bumper.x, bumper.y + 1);
    ctx.restore();
  }

  // Plunger spring
  const plungerTop = state.plunger.yTop + state.plunger.pull * (state.plunger.yBottom - state.plunger.yTop);
  ctx.save();
  ctx.strokeStyle = '#9bb8d3';
  ctx.lineWidth = 2;
  ctx.beginPath();
  const coils = 7;
  const span = Math.max(8, 730 - plungerTop);
  for (let i = 0; i <= coils; i++) {
    const sy = plungerTop + (span * i) / coils;
    const sx = state.plunger.x + (i % 2 === 0 ? -7 : 7);
    if (i === 0) ctx.moveTo(state.plunger.x, sy);
    else ctx.lineTo(sx, sy);
  }
  ctx.stroke();
  ctx.fillStyle = state.plunger.pull > 0 ? '#ffb703' : '#e2ebf4';
  ctx.fillRect(state.plunger.x - 11, plungerTop - 5, 22, 7);
  ctx.restore();

  // Flippers
  drawFlipper(ctx, state.flippers[0], '#5ce1e6');
  drawFlipper(ctx, state.flippers[1], '#5ce1e6');

  // Balls & trails
  state.balls.forEach((ball, index) => {
    const isMulti = index > 0;
    for (let i = 0; i < ball.trail.length; i++) {
      const pt = ball.trail[i];
      const alpha = ((i + 1) / ball.trail.length) * 0.22;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, BALL_R * ((i + 1) / ball.trail.length) * 0.85, 0, Math.PI * 2);
      ctx.fillStyle = isMulti ? `rgba(92, 225, 230, ${alpha})` : `rgba(210, 230, 250, ${alpha})`;
      ctx.fill();
    }

    ctx.save();
    const sphere = ctx.createRadialGradient(
      ball.x - 3.5,
      ball.y - 3.5,
      1.5,
      ball.x,
      ball.y,
      BALL_R,
    );
    sphere.addColorStop(0, '#ffffff');
    sphere.addColorStop(0.5, isMulti ? '#80eef2' : '#d0dde8');
    sphere.addColorStop(1, isMulti ? '#227c88' : '#4a6075');
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, BALL_R, 0, Math.PI * 2);
    ctx.fillStyle = sphere;
    ctx.shadowColor = isMulti ? '#5ce1e6' : 'rgba(200, 230, 255, 0.55)';
    ctx.shadowBlur = 10;
    ctx.fill();
    ctx.restore();
  });

  // Sparks & score popups
  for (const spark of state.sparks) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, spark.life / spark.maxLife);
    ctx.fillStyle = spark.color;
    ctx.fillRect(spark.x - 1.5, spark.y - 1.5, 3, 3);
    ctx.restore();
  }

  for (const pop of state.popups) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, pop.life * 1.5);
    ctx.fillStyle = pop.color;
    ctx.font = '800 11px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(pop.text, pop.x, pop.y);
    ctx.restore();
  }

  ctx.restore();
};

const Pinball = () => {
  const [status, setStatus] = useState<Status>('ready');
  const [score, setScore] = useState(0);
  const [ballNumber, setBallNumber] = useState(1);
  const [multiplier, setMultiplier] = useState(1);
  const [best, setBest] = useState(() => readBest());
  const [muted, setMuted] = useState(false);
  const [ballWaitingLaunch, setBallWaitingLaunch] = useState(true);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef<PinballState>(createPinballState());
  const statusRef = useRef<Status>(status);
  const bestRef = useRef(best);
  const mutedRef = useRef(muted);
  const audioRef = useRef<AudioContext | null>(null);
  const inputRef = useRef({
    leftKey: false,
    rightKey: false,
    leftTouch: false,
    rightTouch: false,
    plungerKey: false,
    plungerTouch: false,
    nudgeQueued: false,
  });

  useEffect(() => { statusRef.current = status; }, [status]);
  useEffect(() => { mutedRef.current = muted; }, [muted]);

  const ensureAudio = useCallback(() => {
    if (typeof window === 'undefined') return;
    if (!audioRef.current) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (Ctx) audioRef.current = new Ctx();
    }
    if (audioRef.current?.state === 'suspended') {
      void audioRef.current.resume();
    }
  }, []);

  const playTone = useCallback((freqA: number, freqB: number, duration: number, type: OscillatorType = 'triangle', volume = 0.04) => {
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

  const playEvents = useCallback((events: PinballEventKind[]) => {
    if (events.length === 0) return;
    for (const ev of events) {
      if (ev === 'bumper') playTone(520, 820, 0.075, 'triangle', 0.045);
      else if (ev === 'slingshot') playTone(310, 480, 0.065, 'square', 0.03);
      else if (ev === 'flipper') playTone(220, 140, 0.04, 'triangle', 0.03);
      else if (ev === 'target') playTone(660, 920, 0.07, 'sine', 0.038);
      else if (ev === 'bank') playTone(540, 1080, 0.22, 'triangle', 0.05);
      else if (ev === 'lane') playTone(740, 880, 0.07, 'sine', 0.035);
      else if (ev === 'spinner') playTone(920, 980, 0.025, 'sine', 0.02);
      else if (ev === 'launch') playTone(180, 560, 0.16, 'triangle', 0.045);
      else if (ev === 'multiball') playTone(440, 1100, 0.28, 'triangle', 0.055);
      else if (ev === 'save') playTone(480, 760, 0.16, 'sine', 0.04);
      else if (ev === 'drain') playTone(260, 110, 0.24, 'sawtooth', 0.035);
      else if (ev === 'tilt') playTone(150, 95, 0.3, 'sawtooth', 0.045);
    }
  }, [playTone]);

  const syncBest = useCallback((val: number) => {
    if (val <= bestRef.current) return;
    bestRef.current = val;
    setBest(val);
    try {
      window.localStorage.setItem(BEST_KEY, String(val));
    } catch {
      // Ignore storage failures.
    }
  }, []);

  const startGame = useCallback(() => {
    ensureAudio();
    const fresh = createPinballState();
    stateRef.current = fresh;
    inputRef.current.leftKey = false;
    inputRef.current.rightKey = false;
    inputRef.current.leftTouch = false;
    inputRef.current.rightTouch = false;
    inputRef.current.plungerKey = false;
    inputRef.current.plungerTouch = false;
    inputRef.current.nudgeQueued = false;
    setScore(0);
    setBallNumber(1);
    setMultiplier(1);
    setBallWaitingLaunch(true);
    statusRef.current = 'playing';
    setStatus('playing');
  }, [ensureAudio]);

  const togglePause = useCallback(() => {
    if (statusRef.current === 'playing') {
      statusRef.current = 'paused';
      setStatus('paused');
    } else if (statusRef.current === 'paused') {
      statusRef.current = 'playing';
      setStatus('playing');
    }
  }, []);

  // Main animation & physics loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let last = performance.now();

    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const cur = stateRef.current;

      if (statusRef.current === 'playing') {
        const inp = inputRef.current;
        cur.events.length = 0;
        stepPinball(
          cur,
          {
            leftFlipper: inp.leftKey || inp.leftTouch,
            rightFlipper: inp.rightKey || inp.rightTouch,
            plungerHeld: inp.plungerKey || inp.plungerTouch,
            nudgeQueued: inp.nudgeQueued,
          },
          dt,
        );
        inp.nudgeQueued = false;

        if (cur.events.length > 0) playEvents(cur.events);

        setScore((prev) => (prev === cur.score ? prev : cur.score));
        setBallNumber((prev) => (prev === cur.ballNumber ? prev : cur.ballNumber));
        setMultiplier((prev) => (prev === cur.multiplier ? prev : cur.multiplier));
        const waiting = cur.balls.some((b) => b.inShooter && b.y > 600);
        setBallWaitingLaunch((prev) => (prev === waiting ? prev : waiting));
        if (cur.score > bestRef.current) syncBest(cur.score);

        if (cur.over) {
          statusRef.current = 'over';
          setStatus('over');
        }
      }

      renderTable(ctx, cur, now / 1000);
      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [playEvents, syncBest]);

  // Fit canvas cleanly preserving 460:760 aspect ratio before first paint
  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const availW = Math.max(200, wrap.clientWidth);
      const availH = Math.max(280, wrap.clientHeight);
      const scale = Math.min(availW / TABLE_W, availH / TABLE_H);
      const cssW = Math.floor(TABLE_W * scale);
      const cssH = Math.floor(TABLE_H * scale);

      canvas.width = Math.floor(cssW * dpr);
      canvas.height = Math.floor(cssH * dpr);
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;
      ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    window.addEventListener('resize', resize);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, []);

  // Keyboard & pause listeners
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (e.key === 'ArrowLeft' || key === 'a' || key === 'z' || e.code === 'ShiftLeft') {
        e.preventDefault();
        ensureAudio();
        inputRef.current.leftKey = true;
      } else if (e.key === 'ArrowRight' || key === 'd' || key === '/' || e.code === 'ShiftRight') {
        e.preventDefault();
        ensureAudio();
        inputRef.current.rightKey = true;
      } else if (e.key === ' ' || e.key === 'ArrowDown' || key === 's') {
        e.preventDefault();
        if (statusRef.current === 'ready' || statusRef.current === 'over') {
          startGame();
        } else if (statusRef.current === 'paused') {
          togglePause();
        } else {
          ensureAudio();
          inputRef.current.plungerKey = true;
        }
      } else if (e.key === 'Enter') {
        if (statusRef.current === 'ready' || statusRef.current === 'over') {
          e.preventDefault();
          startGame();
        } else if (statusRef.current === 'paused') {
          e.preventDefault();
          togglePause();
        }
      } else if (e.key === 'ArrowUp' || key === 'w') {
        e.preventDefault();
        if (statusRef.current === 'playing') inputRef.current.nudgeQueued = true;
      } else if (key === 'p') {
        e.preventDefault();
        togglePause();
      } else if (key === 'm') {
        e.preventDefault();
        setMuted((v) => !v);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (e.key === 'ArrowLeft' || key === 'a' || key === 'z' || e.code === 'ShiftLeft') {
        inputRef.current.leftKey = false;
      } else if (e.key === 'ArrowRight' || key === 'd' || key === '/' || e.code === 'ShiftRight') {
        inputRef.current.rightKey = false;
      } else if (e.key === ' ' || e.key === 'ArrowDown' || key === 's') {
        inputRef.current.plungerKey = false;
      }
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
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener(ARCADE_PAUSE_EVENT, onPauseRequest);
    };
  }, [ensureAudio, startGame, togglePause]);

  // Direct canvas left/right tap-hold flipper control
  const canvasPointerSides = useRef<Map<number, 'left' | 'right'>>(new Map());
  const syncCanvasTouches = () => {
    let l = false;
    let r = false;
    for (const side of canvasPointerSides.current.values()) {
      if (side === 'left') l = true;
      if (side === 'right') r = true;
    }
    inputRef.current.leftTouch = l;
    inputRef.current.rightTouch = r;
  };

  const onCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (statusRef.current !== 'playing') return;
    ensureAudio();
    const rect = e.currentTarget.getBoundingClientRect();
    const side = e.clientX - rect.left < rect.width / 2 ? 'left' : 'right';
    canvasPointerSides.current.set(e.pointerId, side);
    syncCanvasTouches();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
  };

  const onCanvasPointerRelease = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (canvasPointerSides.current.delete(e.pointerId)) {
      syncCanvasTouches();
    }
  };

  return (
    <div className={styles.game}>
      <GameHud
        stats={[
          { id: 'score', label: 'SCORE', value: score.toLocaleString(), priority: 1 },
          { id: 'ball', label: 'BALL', value: `${ballNumber}/3`, priority: 1 },
          { id: 'bonus', label: 'BONUS', value: `${multiplier}×`, priority: 2 },
          { id: 'best', label: 'BEST', value: Math.max(best, score).toLocaleString(), priority: 2 },
        ]}
        primary={[
          { id: 'pause', label: status === 'paused' ? 'RESUME' : 'PAUSE', onClick: togglePause, disabled: status === 'ready' || status === 'over', shortcut: 'P' },
        ]}
        secondary={[
          { id: 'new', label: 'NEW', onClick: startGame },
          { id: 'sound', label: muted ? 'SOUND: OFF' : 'SOUND: ON', onClick: () => setMuted((v) => !v), shortcut: 'M' },
        ]}
      />

      <div className={styles.stage} ref={wrapRef}>
        <canvas
          className={styles.canvas}
          data-pinball-canvas="true"
          onContextMenu={(e) => e.preventDefault()}
          onPointerCancel={onCanvasPointerRelease}
          onPointerDown={onCanvasPointerDown}
          onPointerUp={onCanvasPointerRelease}
          ref={canvasRef}
        />

        {status !== 'playing' && (
          <div
            className={styles.overlay}
            onPointerDown={(e) => {
              if ((e.target as HTMLElement).closest('button')) return;
              if (status === 'ready' || status === 'over') startGame();
              else if (status === 'paused') togglePause();
            }}
          >
            {status === 'ready' && (
              <>
                <span className={styles.kicker}>3 BALLS · MULTIBALL · BALL SAVE</span>
                <h2>PINBALL</h2>
                <p>Pull the spring plunger, light the B·O·N lanes to build a 6× bonus, knock down the drop targets for 2-ball Multiball, and keep the ball alive.</p>
                <span className={styles.hint}>←→ / A·D FLIP · HOLD SPACE LAUNCH · ↑ NUDGE</span>
                <button className={styles.primaryBtn} onClick={startGame} type="button">INSERT COIN &amp; PLAY</button>
              </>
            )}
            {status === 'paused' && (
              <>
                <span className={styles.kicker}>CABINET PAUSED</span>
                <h2>PAUSED</h2>
                <button className={styles.primaryBtn} onClick={togglePause} type="button">RESUME</button>
                <span className={styles.hint}>PRESS P OR SPACE TO RESUME</span>
              </>
            )}
            {status === 'over' && (
              <>
                <span className={styles.kicker}>ALL BALLS DRAINED</span>
                <h2>GAME OVER</h2>
                <p>Final Score {score.toLocaleString()} · Best {Math.max(best, score).toLocaleString()}</p>
                <button className={styles.primaryBtn} onClick={startGame} type="button">PLAY AGAIN</button>
                <span className={styles.hint}>PRESS SPACE OR TAP TO RETRY</span>
              </>
            )}
          </div>
        )}
      </div>

      <div className={styles.padBar}>
        <HoldButton
          className={styles.flipBtn}
          label="Left Flipper"
          onHold={(down) => {
            ensureAudio();
            inputRef.current.leftTouch = down;
          }}
        >
          ◀ LEFT
        </HoldButton>

        {ballWaitingLaunch ? (
          <HoldButton
            className={`${styles.centerBtn} ${styles.launchBtn}`}
            label="Hold to pull plunger, release to launch"
            onHold={(down) => {
              ensureAudio();
              inputRef.current.plungerTouch = down;
            }}
          >
            HOLD LAUNCH
          </HoldButton>
        ) : (
          <PressButton
            className={styles.centerBtn}
            label="Nudge table"
            onPress={() => {
              if (statusRef.current === 'playing') inputRef.current.nudgeQueued = true;
            }}
          >
            NUDGE ▲
          </PressButton>
        )}

        <HoldButton
          className={styles.flipBtn}
          label="Right Flipper"
          onHold={(down) => {
            ensureAudio();
            inputRef.current.rightTouch = down;
          }}
        >
          RIGHT ▶
        </HoldButton>
      </div>
    </div>
  );
};

export default Pinball;
