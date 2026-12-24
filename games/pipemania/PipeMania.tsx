import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ARCADE_PAUSE_EVENT } from '@/components/arcade/mobile';
import {
  canPlaceAt,
  createLevelState,
  findPipeManiaHint,
  GRID_COLS,
  GRID_ROWS,
  placePipe,
  stepPipeMania,
  type Cell,
  type Dir,
  type PipeEventKind,
  type PipeKind,
  type PipeManiaState,
} from './logic';
import styles from './PipeMania.module.css';
import { GameHud } from '@/components/arcade/hud';

type Status = 'ready' | 'playing' | 'paused' | 'cleared' | 'over';

const BEST_KEY = 'arcade-best-pipemania';

const readBest = (): number => {
  if (typeof window === 'undefined') return 0;
  try {
    return Number(window.localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
};

const portCoord = (dir: Dir, x: number, y: number, s: number): { x: number; y: number } => {
  const half = s / 2;
  if (dir === 'N') return { x: x + half, y };
  if (dir === 'S') return { x: x + half, y: y + s };
  if (dir === 'W') return { x, y: y + half };
  return { x: x + s, y: y + half };
};

const drawElbowArc = (
  ctx: CanvasRenderingContext2D,
  pipe: PipeKind,
  x: number,
  y: number,
  s: number,
) => {
  const half = s / 2;
  if (pipe === 'ne') {
    ctx.arc(x + s, y, half, Math.PI, Math.PI / 2, true);
  } else if (pipe === 'nw') {
    ctx.arc(x, y, half, 0, Math.PI / 2, false);
  } else if (pipe === 'sw') {
    ctx.arc(x, y + s, half, -Math.PI / 2, 0, false);
  } else if (pipe === 'se') {
    ctx.arc(x + s, y + s, half, Math.PI, Math.PI * 1.5, false);
  }
};

const drawPartialElbow = (
  ctx: CanvasRenderingContext2D,
  pipe: PipeKind,
  entry: Dir,
  progress: number,
  x: number,
  y: number,
  s: number,
) => {
  const half = s / 2;
  let cx = x;
  let cy = y;
  let startAngle = 0;
  let endAngle = 0;
  let ccw = false;

  if (pipe === 'ne') {
    cx = x + s;
    cy = y;
    if (entry === 'N') {
      startAngle = Math.PI;
      endAngle = Math.PI - progress * (Math.PI / 2);
      ccw = true;
    } else {
      startAngle = Math.PI / 2;
      endAngle = Math.PI / 2 + progress * (Math.PI / 2);
      ccw = false;
    }
  } else if (pipe === 'nw') {
    cx = x;
    cy = y;
    if (entry === 'N') {
      startAngle = 0;
      endAngle = progress * (Math.PI / 2);
      ccw = false;
    } else {
      startAngle = Math.PI / 2;
      endAngle = Math.PI / 2 - progress * (Math.PI / 2);
      ccw = true;
    }
  } else if (pipe === 'sw') {
    cx = x;
    cy = y + s;
    if (entry === 'S') {
      startAngle = 0;
      endAngle = -progress * (Math.PI / 2);
      ccw = true;
    } else {
      startAngle = -Math.PI / 2;
      endAngle = -Math.PI / 2 + progress * (Math.PI / 2);
      ccw = false;
    }
  } else if (pipe === 'se') {
    cx = x + s;
    cy = y + s;
    if (entry === 'S') {
      startAngle = Math.PI;
      endAngle = Math.PI + progress * (Math.PI / 2);
      ccw = false;
    } else {
      startAngle = Math.PI * 1.5;
      endAngle = Math.PI * 1.5 - progress * (Math.PI / 2);
      ccw = true;
    }
  }

  ctx.arc(cx, cy, half, startAngle, endAngle, ccw);
};

const strokePipeShape = (
  ctx: CanvasRenderingContext2D,
  pipe: PipeKind,
  x: number,
  y: number,
  s: number,
  width: number,
  color: string,
) => {
  const half = s / 2;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'butt';

  if (pipe === 'horiz') {
    ctx.beginPath();
    ctx.moveTo(x, y + half);
    ctx.lineTo(x + s, y + half);
    ctx.stroke();
  } else if (pipe === 'vert') {
    ctx.beginPath();
    ctx.moveTo(x + half, y);
    ctx.lineTo(x + half, y + s);
    ctx.stroke();
  } else if (pipe === 'cross') {
    ctx.beginPath();
    ctx.moveTo(x, y + half);
    ctx.lineTo(x + s, y + half);
    ctx.moveTo(x + half, y);
    ctx.lineTo(x + half, y + s);
    ctx.stroke();
  } else {
    ctx.beginPath();
    drawElbowArc(ctx, pipe, x, y, s);
    ctx.stroke();
  }
};

const drawFlange = (ctx: CanvasRenderingContext2D, dir: Dir, x: number, y: number, s: number, pipeW: number) => {
  const fw = pipeW + 6;
  const fh = 4;
  ctx.fillStyle = '#8aa4be';
  if (dir === 'N') ctx.fillRect(x + s / 2 - fw / 2, y, fw, fh);
  else if (dir === 'S') ctx.fillRect(x + s / 2 - fw / 2, y + s - fh, fw, fh);
  else if (dir === 'W') ctx.fillRect(x, y + s / 2 - fw / 2, fh, fw);
  else ctx.fillRect(x + s - fh, y + s / 2 - fw / 2, fh, fw);
};

const strokeOozeSegment = (
  ctx: CanvasRenderingContext2D,
  pipe: PipeKind,
  entry: Dir,
  progress: number,
  x: number,
  y: number,
  s: number,
  oozeW: number,
) => {
  const p = Math.max(0, Math.min(1, progress));
  const half = s / 2;

  const drawPass = (w: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (pipe === 'horiz' || (pipe === 'cross' && (entry === 'W' || entry === 'E'))) {
      const startX = entry === 'W' ? x : x + s;
      const endX = entry === 'W' ? x + s * p : x + s * (1 - p);
      ctx.moveTo(startX, y + half);
      ctx.lineTo(endX, y + half);
    } else if (pipe === 'vert' || (pipe === 'cross' && (entry === 'N' || entry === 'S'))) {
      const startY = entry === 'N' ? y : y + s;
      const endY = entry === 'N' ? y + s * p : y + s * (1 - p);
      ctx.moveTo(x + half, startY);
      ctx.lineTo(x + half, endY);
    } else {
      drawPartialElbow(ctx, pipe, entry, p, x, y, s);
    }
    ctx.stroke();
  };

  drawPass(oozeW, '#2ee88a');
  drawPass(Math.max(2, oozeW * 0.35), '#baffdc');
};

const renderBoard = (
  ctx: CanvasRenderingContext2D,
  state: PipeManiaState,
  cellPx: number,
  hoverCell: { row: number; col: number } | null,
  timeSec: number,
  hintCell: { row: number; col: number; action: string } | null = null,
) => {
  const W = state.cols * cellPx;
  const H = state.rows * cellPx;
  ctx.clearRect(0, 0, W, H);

  const pipeOuterW = Math.max(12, Math.round(cellPx * 0.42));
  const pipeInnerW = Math.max(7, Math.round(cellPx * 0.25));
  const oozeW = Math.max(6, Math.round(cellPx * 0.22));

  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      const x = c * cellPx;
      const y = r * cellPx;
      const cell: Cell = state.grid[r][c];

      // Tile plate
      ctx.fillStyle = (r + c) % 2 === 0 ? '#0d1b2b' : '#102033';
      ctx.fillRect(x + 1, y + 1, cellPx - 2, cellPx - 2);
      ctx.strokeStyle = 'rgba(92, 200, 255, 0.1)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 1.5, y + 1.5, cellPx - 3, cellPx - 3);

      // Wall obstacle
      if (cell.kind === 'wall') {
        ctx.fillStyle = '#253548';
        ctx.fillRect(x + 4, y + 4, cellPx - 8, cellPx - 8);
        ctx.strokeStyle = '#607a94';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x + 4.5, y + 4.5, cellPx - 9, cellPx - 9);
        ctx.beginPath();
        ctx.moveTo(x + 8, y + 8);
        ctx.lineTo(x + cellPx - 8, y + cellPx - 8);
        ctx.moveTo(x + cellPx - 8, y + 8);
        ctx.lineTo(x + 8, y + cellPx - 8);
        ctx.strokeStyle = 'rgba(255, 107, 107, 0.45)';
        ctx.stroke();
        continue;
      }

      // Start valve
      if (cell.kind === 'start' && cell.startDir) {
        const cx = x + cellPx / 2;
        const cy = y + cellPx / 2;
        const nozzle = portCoord(cell.startDir, x, y, cellPx);

        // Nozzle arm
        ctx.strokeStyle = '#536e8a';
        ctx.lineWidth = pipeOuterW;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(nozzle.x, nozzle.y);
        ctx.stroke();

        // Active ooze flowing out of start nozzle
        const activeStart = state.activeFlow && state.activeFlow.row === r && state.activeFlow.col === c;
        if (cell.filledMain || activeStart) {
          const p = cell.filledMain ? 1 : state.activeFlow!.progress;
          ctx.strokeStyle = '#2ee88a';
          ctx.lineWidth = oozeW;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + (nozzle.x - cx) * p, cy + (nozzle.y - cy) * p);
          ctx.stroke();
        }
        drawFlange(ctx, cell.startDir, x, y, cellPx, pipeOuterW);

        // Rotary valve wheel
        ctx.beginPath();
        ctx.arc(cx, cy, cellPx * 0.3, 0, Math.PI * 2);
        ctx.fillStyle = state.graceTimer > 0 ? '#ffb703' : '#2ee88a';
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#08131f';
        ctx.stroke();

        // Countdown ring while graceTimer > 0
        if (state.graceTimer > 0 && state.graceTotal > 0) {
          const frac = state.graceTimer / state.graceTotal;
          ctx.beginPath();
          ctx.arc(cx, cy, cellPx * 0.37, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
          ctx.strokeStyle = '#ffe08a';
          ctx.lineWidth = 3;
          ctx.stroke();
        }

        ctx.fillStyle = '#08131f';
        ctx.font = `800 ${Math.max(8, Math.round(cellPx * 0.19))}px ui-monospace, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(state.graceTimer > 0 ? String(Math.ceil(state.graceTimer)) : 'GO', cx, cy + 1);
        continue;
      }

      // Bonus End Reservoir
      if (cell.kind === 'end' && cell.endDir) {
        const cx = x + cellPx / 2;
        const cy = y + cellPx / 2;
        const port = portCoord(cell.endDir, x, y, cellPx);
        ctx.strokeStyle = '#4e6985';
        ctx.lineWidth = pipeOuterW;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(port.x, port.y);
        ctx.stroke();
        drawFlange(ctx, cell.endDir, x, y, cellPx, pipeOuterW);

        ctx.beginPath();
        ctx.arc(cx, cy, cellPx * 0.3, 0, Math.PI * 2);
        ctx.fillStyle = cell.filledMain ? '#2ee88a' : '#123340';
        ctx.fill();
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = '#64f0a3';
        ctx.stroke();
        ctx.fillStyle = cell.filledMain ? '#061a12' : '#9cf7c8';
        ctx.font = `800 ${Math.max(8, Math.round(cellPx * 0.18))}px ui-monospace, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('END', cx, cy + 1);
        continue;
      }

      // Placed pipe
      if (cell.kind === 'pipe' && cell.pipe) {
        const pipe = cell.pipe;
        // Casing & inner shadow channel
        strokePipeShape(ctx, pipe, x, y, cellPx, pipeOuterW, '#4a647f');
        strokePipeShape(ctx, pipe, x, y, cellPx, pipeInnerW, '#162739');

        // Completed ooze passes
        if (cell.filledMain && cell.entryDir) {
          strokeOozeSegment(ctx, pipe, cell.entryDir, 1, x, y, cellPx, oozeW);
        }
        if (cell.filledH && cell.entryDir) {
          const hEntry = cell.entryDir === 'W' || cell.entryDir === 'E' ? cell.entryDir : (cell.entryDir2 ?? 'W');
          strokeOozeSegment(ctx, 'horiz', hEntry, 1, x, y, cellPx, oozeW);
        }
        if (cell.filledV && cell.entryDir) {
          const vEntry = cell.entryDir === 'N' || cell.entryDir === 'S' ? cell.entryDir : (cell.entryDir2 ?? 'N');
          strokeOozeSegment(ctx, 'vert', vEntry, 1, x, y, cellPx, oozeW);
        }

        // Active partial ooze head
        if (state.activeFlow && state.activeFlow.row === r && state.activeFlow.col === c) {
          const head = state.activeFlow;
          strokeOozeSegment(ctx, pipe, head.entryDir, head.progress, x, y, cellPx, oozeW);
        }

        // Port flanges
        if (pipe === 'horiz' || pipe === 'cross') {
          drawFlange(ctx, 'W', x, y, cellPx, pipeOuterW);
          drawFlange(ctx, 'E', x, y, cellPx, pipeOuterW);
        }
        if (pipe === 'vert' || pipe === 'cross') {
          drawFlange(ctx, 'N', x, y, cellPx, pipeOuterW);
          drawFlange(ctx, 'S', x, y, cellPx, pipeOuterW);
        }
        if (pipe === 'ne') {
          drawFlange(ctx, 'N', x, y, cellPx, pipeOuterW);
          drawFlange(ctx, 'E', x, y, cellPx, pipeOuterW);
        } else if (pipe === 'nw') {
          drawFlange(ctx, 'N', x, y, cellPx, pipeOuterW);
          drawFlange(ctx, 'W', x, y, cellPx, pipeOuterW);
        } else if (pipe === 'sw') {
          drawFlange(ctx, 'S', x, y, cellPx, pipeOuterW);
          drawFlange(ctx, 'W', x, y, cellPx, pipeOuterW);
        } else if (pipe === 'se') {
          drawFlange(ctx, 'S', x, y, cellPx, pipeOuterW);
          drawFlange(ctx, 'E', x, y, cellPx, pipeOuterW);
        }

        // Cross hub collar
        if (pipe === 'cross') {
          ctx.fillStyle = cell.filledH && cell.filledV ? '#ffd447' : '#6f8ba8';
          ctx.fillRect(x + cellPx / 2 - 4, y + cellPx / 2 - 4, 8, 8);
        }

        if (cell.blastFlash && cell.blastFlash > 0) {
          ctx.fillStyle = `rgba(255, 183, 3, ${cell.blastFlash * 0.45})`;
          ctx.fillRect(x + 2, y + 2, cellPx - 4, cellPx - 4);
        }
      }

      // Cursor or hover highlight
      const isCursor = state.cursor.row === r && state.cursor.col === c;
      const isHover = hoverCell && hoverCell.row === r && hoverCell.col === c;
      if ((isCursor || isHover) && !state.over && !state.levelCleared) {
        const placeable = canPlaceAt(state, r, c);
        ctx.strokeStyle = placeable ? '#5ce1e6' : 'rgba(255, 107, 107, 0.65)';
        ctx.lineWidth = isHover ? 2.5 : 1.8;
        ctx.strokeRect(x + 3, y + 3, cellPx - 6, cellPx - 6);
      }

      // Hint highlight: pulsing ring + center pip on the recommended cell
      if (hintCell && hintCell.row === r && hintCell.col === c && !state.over && !state.levelCleared) {
        const pulse = 0.6 + 0.4 * Math.sin(timeSec * 6);
        const color = hintCell.action === 'replace' ? '#ffb703' : hintCell.action === 'info' ? '#9cf7c8' : '#5ce1e6';
        ctx.strokeStyle = color;
        ctx.globalAlpha = pulse;
        ctx.lineWidth = 3;
        ctx.strokeRect(x + 4, y + 4, cellPx - 8, cellPx - 8);
        ctx.globalAlpha = 1;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x + cellPx / 2, y + cellPx / 2, Math.max(3, cellPx * 0.08) * pulse + 2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Spill burst indicator
      if (state.spillAt && state.spillAt.row === r && state.spillAt.col === c) {
        const pulse = 0.7 + 0.3 * Math.sin(timeSec * 8);
        ctx.beginPath();
        ctx.arc(x + cellPx / 2, y + cellPx / 2, cellPx * 0.36 * pulse, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(46, 232, 138, 0.45)';
        ctx.fill();
        ctx.strokeStyle = '#ff6b6b';
        ctx.lineWidth = 2.4;
        ctx.stroke();
      }
    }
  }
};

const PipeSvg = ({ pipe, size }: { pipe: PipeKind; size: number }) => (
  <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
    <g stroke="#5d7c9c" strokeWidth="14" strokeLinecap="butt" fill="none">
      {(pipe === 'horiz' || pipe === 'cross') && <line x1="0" y1="20" x2="40" y2="20" />}
      {(pipe === 'vert' || pipe === 'cross') && <line x1="20" y1="0" x2="20" y2="40" />}
      {pipe === 'ne' && <path d="M20 0 A20 20 0 0 0 40 20" />}
      {pipe === 'nw' && <path d="M20 0 A20 20 0 0 1 0 20" />}
      {pipe === 'sw' && <path d="M20 40 A20 20 0 0 0 0 20" />}
      {pipe === 'se' && <path d="M20 40 A20 20 0 0 1 40 20" />}
    </g>
    <g stroke="#192c40" strokeWidth="8" strokeLinecap="butt" fill="none">
      {(pipe === 'horiz' || pipe === 'cross') && <line x1="0" y1="20" x2="40" y2="20" />}
      {(pipe === 'vert' || pipe === 'cross') && <line x1="20" y1="0" x2="20" y2="40" />}
      {pipe === 'ne' && <path d="M20 0 A20 20 0 0 0 40 20" />}
      {pipe === 'nw' && <path d="M20 0 A20 20 0 0 1 0 20" />}
      {pipe === 'sw' && <path d="M20 40 A20 20 0 0 0 0 20" />}
      {pipe === 'se' && <path d="M20 40 A20 20 0 0 1 40 20" />}
    </g>
    {pipe === 'cross' && <rect x="16" y="16" width="8" height="8" fill="#84a3c2" />}
  </svg>
);

const PipeMania = () => {
  const [status, setStatus] = useState<Status>('ready');
  const [level, setLevel] = useState(1);
  const [score, setScore] = useState(0);
  const [flowCount, setFlowCount] = useState(0);
  const [targetLength, setTargetLength] = useState(10);
  const [fastForward, setFastForward] = useState(false);
  const [queue, setQueue] = useState<PipeKind[]>(() => createLevelState(1).queue);
  const [banner, setBanner] = useState('Place pipes before the green ooze overflows.');
  const [best, setBest] = useState(() => readBest());
  const [muted, setMuted] = useState(false);
  const [cellPx, setCellPx] = useState(52);

  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<PipeManiaState>(createLevelState(1));
  const statusRef = useRef<Status>(status);
  const hoverRef = useRef<{ row: number; col: number } | null>(null);
  const hintRef = useRef<{ row: number; col: number; action: string } | null>(null);
  const hintTimerRef = useRef<number | null>(null);
  const bestRef = useRef(best);
  const mutedRef = useRef(muted);
  const bannerRef = useRef(banner);
  const audioRef = useRef<AudioContext | null>(null);
  const [hintText, setHintText] = useState('');

  useEffect(() => { statusRef.current = status; }, [status]);
  useEffect(() => { mutedRef.current = muted; }, [muted]);
  useEffect(() => { bannerRef.current = banner; }, [banner]);
  useEffect(() => () => {
    if (hintTimerRef.current !== null) window.clearTimeout(hintTimerRef.current);
  }, []);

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

  const playTone = useCallback((freqA: number, freqB: number, duration: number, type: OscillatorType = 'triangle', volume = 0.036) => {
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

  const playEvents = useCallback((events: PipeEventKind[]) => {
    for (const ev of events) {
      if (ev === 'place') playTone(320, 420, 0.05, 'sine', 0.032);
      else if (ev === 'replace') playTone(220, 140, 0.09, 'sawtooth', 0.03);
      else if (ev === 'flow') playTone(280, 330, 0.04, 'triangle', 0.02);
      else if (ev === 'cross') playTone(520, 860, 0.14, 'triangle', 0.045);
      else if (ev === 'bonus') playTone(600, 1120, 0.22, 'triangle', 0.05);
      else if (ev === 'clear') playTone(480, 960, 0.26, 'triangle', 0.05);
      else if (ev === 'spill') playTone(220, 95, 0.28, 'sawtooth', 0.04);
    }
  }, [playTone]);

  const syncBest = useCallback((val: number) => {
    if (val <= bestRef.current) return;
    bestRef.current = val;
    setBest(val);
    try {
      window.localStorage.setItem(BEST_KEY, String(val));
    } catch {
      // Ignore storage error.
    }
  }, []);

  const syncHudFromState = useCallback((cur: PipeManiaState) => {
    setLevel(cur.level);
    setScore(cur.score);
    setFlowCount(cur.flowCount);
    setTargetLength(cur.targetLength);
    setFastForward(cur.fastForward);
    setQueue(cur.queue);
    setBanner(cur.banner);
    if (cur.score > bestRef.current) syncBest(cur.score);
  }, [syncBest]);

  const clearHint = useCallback(() => {
    hintRef.current = null;
    setHintText('');
    if (hintTimerRef.current !== null) {
      window.clearTimeout(hintTimerRef.current);
      hintTimerRef.current = null;
    }
  }, []);

  const startLevel = useCallback((lvl: number, carryScore: number) => {
    ensureAudio();
    clearHint();
    const fresh = createLevelState(lvl, carryScore);
    stateRef.current = fresh;
    syncHudFromState(fresh);
    statusRef.current = 'playing';
    setStatus('playing');
  }, [ensureAudio, syncHudFromState, clearHint]);

  const startNewGame = useCallback(() => {
    startLevel(1, 0);
  }, [startLevel]);

  const togglePause = useCallback(() => {
    if (statusRef.current === 'playing') {
      statusRef.current = 'paused';
      setStatus('paused');
    } else if (statusRef.current === 'paused') {
      statusRef.current = 'playing';
      setStatus('playing');
    }
  }, []);

  const toggleFastForward = useCallback(() => {
    if (statusRef.current !== 'playing') return;
    const cur = stateRef.current;
    cur.fastForward = !cur.fastForward;
    setFastForward(cur.fastForward);
  }, []);

  const requestHint = useCallback(() => {
    if (statusRef.current !== 'playing') return;
    ensureAudio();
    const cur = stateRef.current;
    const hint = findPipeManiaHint(cur);
    if (!hint) {
      hintRef.current = null;
      setHintText('NO USEFUL PLACEMENT — PIPELINE IS FINISHED');
      playTone(200, 150, 0.1, 'sine', 0.03);
      return;
    }
    hintRef.current = { row: hint.row, col: hint.col, action: hint.action };
    setHintText(`HINT: ${hint.reason}`);
    playTone(700, 1000, 0.08, 'triangle', 0.04);
    if (hintTimerRef.current !== null) window.clearTimeout(hintTimerRef.current);
    hintTimerRef.current = window.setTimeout(() => {
      hintRef.current = null;
      setHintText('');
      hintTimerRef.current = null;
    }, 6000);
  }, [ensureAudio, playTone]);

  const handlePlaceAt = useCallback((row: number, col: number) => {
    if (statusRef.current !== 'playing') return;
    ensureAudio();
    const cur = stateRef.current;
    cur.events.length = 0;
    if (placePipe(cur, row, col)) {
      playEvents(cur.events);
      syncHudFromState(cur);
      // The frontier moved — any active hint is stale
      clearHint();
    }
  }, [ensureAudio, playEvents, syncHudFromState, clearHint]);

  // Synchronous pre-paint sizing via useLayoutEffect (0 CLS!)
  useLayoutEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(240, stage.clientWidth - 4);
      const h = Math.max(200, stage.clientHeight - 4);
      const cell = Math.max(28, Math.min(84, Math.floor(Math.min(w / GRID_COLS, h / GRID_ROWS))));
      const cssW = cell * GRID_COLS;
      const cssH = cell * GRID_ROWS;

      canvas.width = Math.floor(cssW * dpr);
      canvas.height = Math.floor(cssH * dpr);
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      setCellPx((prev) => (prev === cell ? prev : cell));
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(stage);
    window.addEventListener('resize', resize);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, []);

  // Main animation & flow loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let last = performance.now();

    const loop = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const cur = stateRef.current;

      if (statusRef.current === 'playing') {
        cur.events.length = 0;
        stepPipeMania(cur, dt);
        if (cur.events.length > 0) {
          playEvents(cur.events);
          syncHudFromState(cur);
        } else if (cur.banner !== bannerRef.current) {
          bannerRef.current = cur.banner;
          setBanner(cur.banner);
        }
        if (cur.levelCleared) {
          statusRef.current = 'cleared';
          setStatus('cleared');
        } else if (cur.over) {
          statusRef.current = 'over';
          setStatus('over');
        }
      }

      renderBoard(ctx, cur, cellPx, hoverRef.current, now / 1000, hintRef.current);
      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [cellPx, playEvents, syncHudFromState]);

  // Keyboard & pause integration
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('button')) return;
      const key = e.key.toLowerCase();
      const cur = stateRef.current;

      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (statusRef.current === 'ready' || statusRef.current === 'over') startNewGame();
        else if (statusRef.current === 'cleared') startLevel(cur.level + 1, cur.score);
        else if (statusRef.current === 'paused') togglePause();
        else handlePlaceAt(cur.cursor.row, cur.cursor.col);
        return;
      }

      if (statusRef.current === 'playing') {
        if (e.key === 'ArrowUp' || key === 'w') {
          e.preventDefault();
          cur.cursor.row = Math.max(0, cur.cursor.row - 1);
        } else if (e.key === 'ArrowDown' || key === 's') {
          e.preventDefault();
          cur.cursor.row = Math.min(cur.rows - 1, cur.cursor.row + 1);
        } else if (e.key === 'ArrowLeft' || key === 'a') {
          e.preventDefault();
          cur.cursor.col = Math.max(0, cur.cursor.col - 1);
        } else if (e.key === 'ArrowRight' || key === 'd') {
          e.preventDefault();
          cur.cursor.col = Math.min(cur.cols - 1, cur.cursor.col + 1);
        } else if (key === 'f') {
          e.preventDefault();
          toggleFastForward();
        } else if (key === 'h') {
          e.preventDefault();
          requestHint();
        }
      }

      if (key === 'p') {
        e.preventDefault();
        togglePause();
      } else if (key === 'n') {
        e.preventDefault();
        startNewGame();
      } else if (key === 'm') {
        e.preventDefault();
        setMuted((v) => !v);
      }
    };

    const onVisibility = () => {
      if (document.hidden && statusRef.current === 'playing') togglePause();
    };
    const onPauseRequest = () => {
      if (statusRef.current === 'playing') togglePause();
    };

    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener(ARCADE_PAUSE_EVENT, onPauseRequest);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener(ARCADE_PAUSE_EVENT, onPauseRequest);
    };
  }, [handlePlaceAt, requestHint, startLevel, startNewGame, toggleFastForward, togglePause]);

  const cellFromPointer = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (clientX < rect.left || clientX >= rect.right || clientY < rect.top || clientY >= rect.bottom) return null;
    const col = Math.min(GRID_COLS - 1, Math.max(0, Math.floor(((clientX - rect.left) / rect.width) * GRID_COLS)));
    const row = Math.min(GRID_ROWS - 1, Math.max(0, Math.floor(((clientY - rect.top) / rect.height) * GRID_ROWS)));
    return { row, col };
  };

  return (
    <div className={styles.game}>
      <GameHud
        stats={[
          { id: 'score', label: 'SCORE', value: score, priority: 1 },
          { id: 'flow', label: 'FLOW', value: `${flowCount}/${targetLength}`, priority: 1 },
          { id: 'level', label: 'LEVEL', value: level, priority: 2 },
          { id: 'best', label: 'BEST', value: Math.max(best, score), priority: 3 },
        ]}
        primary={[
          { id: 'hint', label: 'HINT', onClick: requestHint, disabled: status !== 'playing', shortcut: 'H' },
          { id: 'fast', label: fastForward ? 'FAST: ON' : 'FAST', onClick: toggleFastForward, disabled: status !== 'playing', active: fastForward, shortcut: 'F' },
        ]}
        secondary={[
          { id: 'pause', label: status === 'paused' ? 'RESUME' : 'PAUSE', onClick: togglePause, disabled: status !== 'playing' && status !== 'paused', shortcut: 'P' },
          { id: 'new', label: 'NEW', onClick: startNewGame, shortcut: 'N' },
          { id: 'sound', label: muted ? 'SOUND: OFF' : 'SOUND: ON', onClick: () => setMuted((v) => !v), shortcut: 'M' },
        ]}
        status={hintText
          ? { message: hintText, tone: 'hint' }
          : banner
            ? { message: banner, tone: 'info' }
            : null}
      />

      <div className={styles.workspace}>
        <aside className={styles.queuePanel} aria-label="Upcoming pipes">
          <span className={styles.queueTitle}>NEXT</span>
          <div className={styles.queueList}>
            {queue.map((pipe, idx) => (
              <div className={`${styles.queueItem} ${idx === 0 ? styles.queueHead : ''}`} key={`${idx}-${pipe}`}>
                <PipeSvg pipe={pipe} size={idx === 0 ? 38 : 30} />
              </div>
            ))}
          </div>
        </aside>

        <div className={styles.stage} ref={stageRef}>
          <div className={styles.boardBox}>
            <canvas
              className={styles.canvas}
              data-pipemania-canvas="true"
              onPointerDown={(e) => {
                if (e.button !== 0 || statusRef.current !== 'playing') return;
                const cell = cellFromPointer(e.clientX, e.clientY);
                if (cell) handlePlaceAt(cell.row, cell.col);
              }}
              onPointerLeave={() => { hoverRef.current = null; }}
              onPointerMove={(e) => {
                hoverRef.current = cellFromPointer(e.clientX, e.clientY);
              }}
              ref={canvasRef}
            />

            {status !== 'playing' && (
              <div
                className={styles.overlay}
                onPointerDown={(e) => {
                  if ((e.target as HTMLElement).closest('button')) return;
                  if (status === 'ready' || status === 'over') startNewGame();
                  else if (status === 'cleared') startLevel(stateRef.current.level + 1, stateRef.current.score);
                  else if (status === 'paused') togglePause();
                }}
              >
                {status === 'ready' && (
                  <>
                    <span className={styles.kicker}>CONTAIN THE OOZE · CROSS FOR 500</span>
                    <h2>PIPE MANIA</h2>
                    <p>Lay down pipes from the queue before the green ooze overflows. Cross both arms of a + pipe for bonus points and route to END for +1,500.</p>
                    <span className={styles.hint}>TAP/CLICK TO PLACE · ARROWS + SPACE · F FAST FLOW</span>
                    <button className={styles.primaryBtn} onClick={startNewGame} type="button">OPEN VALVE</button>
                  </>
                )}
                {status === 'paused' && (
                  <>
                    <span className={styles.kicker}>FLOW HALTED</span>
                    <h2>PAUSED</h2>
                    <button className={styles.primaryBtn} onClick={togglePause} type="button">RESUME</button>
                    <span className={styles.hint}>PRESS P OR SPACE TO RESUME</span>
                  </>
                )}
                {status === 'cleared' && (
                  <>
                    <span className={styles.kicker}>PIPELINE COMPLETE</span>
                    <h2>LEVEL {level} CLEARED</h2>
                    <p>Flowed through {flowCount} pipes (Target {targetLength}) · Score {score}</p>
                    <button
                      className={styles.primaryBtn}
                      onClick={() => startLevel(stateRef.current.level + 1, stateRef.current.score)}
                      type="button"
                    >
                      LEVEL {level + 1} →
                    </button>
                    <span className={styles.hint}>PRESS SPACE OR TAP TO CONTINUE</span>
                  </>
                )}
                {status === 'over' && (
                  <>
                    <span className={styles.kicker}>CONTAINMENT BREACH</span>
                    <h2>OOZE SPILLED</h2>
                    <p>Reached {flowCount}/{targetLength} pipes on Level {level} · Score {score}</p>
                    <button className={styles.primaryBtn} onClick={startNewGame} type="button">TRY AGAIN</button>
                    <span className={styles.hint}>PRESS SPACE OR TAP TO RETRY</span>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

    </div>
  );
};

export default PipeMania;
