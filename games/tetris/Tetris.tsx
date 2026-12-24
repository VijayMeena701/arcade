import React, { useEffect, useRef, useState } from 'react';
import { ARCADE_PAUSE_EVENT, bindGridGestures } from '@/components/arcade/mobile';
import { GameHud } from '@/components/arcade/hud';
import {
  COLS,
  ROWS,
  collides as gridCollides,
  describeTetrisHint,
  findBestTetrisPlacement,
  matOf,
  type TetrisHint,
} from './logic';
import styles from './Tetris.module.css';

type Status = 'ready' | 'playing' | 'paused' | 'over';

const BEST_KEY = 'arcade-best-tetris';
const LINE_SCORES = [0, 100, 300, 500, 800];
const LINES_PER_LEVEL = 10;

const COLORS: Record<string, string> = {
  I: '#5cc8ff',
  O: '#ffb454',
  T: '#b78cff',
  S: '#4ade80',
  Z: '#ff6b6b',
  J: '#60a5fa',
  L: '#fb923c',
};

const BAG = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
const DAS_DELAY = 0.17;  // s before auto-shift starts
const DAS_RATE = 0.05;   // s between auto-shifts
const LOCK_DELAY = 0.4;  // s a piece may rest before locking
const MAX_LOCK_RESETS = 12;

/** Board cell size for a canvas of W×H (shared by drawing and touch gestures). */
const cellSize = (W: number, H: number) => Math.min(W / (COLS + 0.5), H / ROWS);

interface Piece {
  t: string;
  rot: number;
  x: number;
  y: number;
}

interface G {
  W: number;
  H: number;
  grid: Uint8Array;
  piece: Piece | null;
  queue: string[];
  bag: string[];
  hold: string | null;
  canHold: boolean;
  score: number;
  lines: number;
  level: number;
  dropAcc: number;
  lockTimer: number;
  lockResets: number;
  softDrop: boolean;
  keys: { left: boolean; right: boolean };
  over: boolean;
}

type Api = {
  start: () => void;
  pause: () => void;
  mute: () => void;
  left: (down: boolean) => void;
  right: (down: boolean) => void;
  softDrop: (down: boolean) => void;
  rotateCW: () => void;
  rotateCCW: () => void;
  hardDrop: () => void;
  hold: () => void;
  hint: () => void;
};

type ActiveHint = TetrisHint & { piece: Piece };

const Preview = ({ type, label }: { type: string | null; label: string }) => {
  let minR = 9, maxR = -1, minC = 9, maxC = -1;
  const mat = type ? matOf(type, 0) : null;
  if (mat) {
    for (let r = 0; r < mat.length; r++)
      for (let c = 0; c < mat[r].length; c++)
        if (mat[r][c]) { minR = Math.min(minR, r); maxR = Math.max(maxR, r); minC = Math.min(minC, c); maxC = Math.max(maxC, c); }
  }
  const w = mat ? maxC - minC + 1 : 0;
  const h = mat ? maxR - minR + 1 : 0;
  return (
    <div className={styles.preview}>
      <span className={styles.previewLabel}>{label}</span>
      <div className={styles.previewBox} style={{ width: w * 16, height: h * 16 }}>
        {mat && Array.from({ length: h * w }, (_, i) => {
          const r = minR + Math.floor(i / w);
          const c = minC + (i % w);
          const filled = !!mat[r][c];
          return (
            <div
              key={i}
              style={{
                width: 16,
                height: 16,
                background: filled ? COLORS[type!] : 'transparent',
                boxShadow: filled ? 'inset 0 0 0 1px rgba(255,255,255,0.15)' : undefined,
              }}
            />
          );
        })}
      </div>
    </div>
  );
};

const levelInterval = (level: number) =>
  Math.max(0.06, 0.8 * Math.pow(0.85, level - 1));

const Tetris = () => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [score, setScore] = useState(0);
  const [lines, setLines] = useState(0);
  const [level, setLevel] = useState(1);
  const [next, setNext] = useState<string[]>([]);
  const [hold, setHold] = useState<string | null>(null);
  const [best, setBest] = useState(0);
  const [status, setStatus] = useState<Status>('ready');
  const [muted, setMuted] = useState(false);

  const statusRef = useRef<Status>('ready');
  const mutedRef = useRef(false);
  const bestRef = useRef(0);
  const audioRef = useRef<AudioContext | null>(null);
  const apiRef = useRef<Partial<Api>>({});
  const hintRef = useRef<ActiveHint | null>(null);

  const g = useRef<G>({
    W: 0, H: 0,
    grid: new Uint8Array(COLS * ROWS),
    piece: null,
    queue: [],
    bag: [],
    hold: null,
    canHold: true,
    score: 0,
    lines: 0,
    level: 1,
    dropAcc: 0,
    lockTimer: 0,
    lockResets: 0,
    softDrop: false,
    keys: { left: false, right: false },
    over: false,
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

    const collide = (mat: number[][], px: number, py: number): boolean =>
      gridCollides(G.grid, mat, px, py);

    const pullType = (): string => {
      if (!G.bag.length) {
        G.bag = [...BAG].sort(() => Math.random() - 0.5);
      }
      return G.bag.pop()!;
    };

    const syncHud = () => {
      setScore(G.score);
      setLines(G.lines);
      setLevel(G.level);
      setNext([...G.queue]);
      setHold(G.hold);
    };

    const gameOver = () => {
      if (statusRef.current === 'over') return;
      G.over = true;
      statusRef.current = 'over';
      setStatus('over');
      if (G.score > bestRef.current) {
        bestRef.current = G.score;
        setBest(G.score);
        try { localStorage.setItem(BEST_KEY, String(G.score)); } catch { /* ignore */ }
      }
      playTone(300, 60, 0.6, 'sawtooth', 0.06);
    };

    const spawn = () => {
      while (G.queue.length < 3) G.queue.push(pullType());
      const t = G.queue.shift()!;
      while (G.queue.length < 3) G.queue.push(pullType());
      G.piece = { t, rot: 0, x: 3, y: 0 };
      G.canHold = true;
      G.lockTimer = 0;
      G.lockResets = 0;
      syncHud();
      if (collide(matOf(t, 0), 3, 0)) gameOver();
    };

    const clearLines = () => {
      // Compact non-full rows to the bottom, counting cleared rows
      let write = ROWS - 1;
      let cleared = 0;
      for (let r = ROWS - 1; r >= 0; r--) {
        let full = true;
        for (let c = 0; c < COLS; c++) {
          if (!G.grid[r * COLS + c]) { full = false; break; }
        }
        if (full) {
          cleared++;
          continue;
        }
        if (write !== r) {
          G.grid.copyWithin(write * COLS, r * COLS, r * COLS + COLS);
        }
        write--;
      }
      // Zero out the vacated top rows
      for (let r = 0; r <= write; r++) {
        G.grid.fill(0, r * COLS, r * COLS + COLS);
      }
      if (cleared) {
        G.lines += cleared;
        G.score += LINE_SCORES[cleared] * G.level;
        const newLevel = Math.floor(G.lines / LINES_PER_LEVEL) + 1;
        if (newLevel !== G.level) {
          G.level = newLevel;
          playTone(600, 900, 0.15, 'triangle', 0.05);
        } else {
          playTone(cleared === 4 ? 500 : 400, cleared === 4 ? 1000 : 600, 0.12, 'square', 0.045);
        }
      }
    };

    const grounded = (): boolean => {
      const p = G.piece;
      if (!p) return true;
      return collide(matOf(p.t, p.rot), p.x, p.y + 1);
    };

    const resetLock = () => {
      if (G.lockResets < MAX_LOCK_RESETS) {
        G.lockTimer = 0;
        G.lockResets++;
      }
    };

    const merge = () => {
      const p = G.piece;
      if (!p) return;
      const mat = matOf(p.t, p.rot);
      let toppedOut = false;
      for (let r = 0; r < mat.length; r++) {
        for (let c = 0; c < mat[r].length; c++) {
          if (!mat[r][c]) continue;
          const nx = p.x + c;
          const ny = p.y + r;
          if (ny < 0) { toppedOut = true; continue; }
          G.grid[ny * COLS + nx] = p.t.charCodeAt(0);
        }
      }
      if (toppedOut) { gameOver(); return; }
      clearLines();
      spawn();
      syncHud();
    };

    const tryMove = (dx: number): boolean => {
      const p = G.piece;
      if (!p) return false;
      if (!collide(matOf(p.t, p.rot), p.x + dx, p.y)) {
        p.x += dx;
        if (grounded()) resetLock();
        return true;
      }
      return false;
    };

    const KICKS = [[0,0],[-1,0],[1,0],[0,-1],[-1,-1],[1,-1],[0,1],[-2,0],[2,0]];

    const tryRotate = (dir: number): boolean => {
      const p = G.piece;
      if (!p) return false;
      const nr = (p.rot + dir + 4) % 4;
      const mat = matOf(p.t, nr);
      for (const [kx, ky] of KICKS) {
        if (!collide(mat, p.x + kx, p.y + ky)) {
          p.x += kx;
          p.y += ky;
          p.rot = nr;
          if (grounded()) resetLock();
          return true;
        }
      }
      return false;
    };

    const hardDrop = () => {
      const p = G.piece;
      if (!p) return;
      const mat = matOf(p.t, p.rot);
      let dist = 0;
      while (!collide(mat, p.x, p.y + dist + 1)) dist++;
      p.y += dist;
      G.score += dist * 2;
      playTone(200, 400, 0.06, 'square', 0.04);
      merge();
      syncHud();
    };

    const holdPiece = () => {
      const p = G.piece;
      if (!p || !G.canHold) return;
      const cur = p.t;
      if (G.hold) {
        const nt = G.hold;
        G.hold = cur;
        G.piece = { t: nt, rot: 0, x: 3, y: 0 };
        G.canHold = false;
        G.lockTimer = 0;
        G.lockResets = 0;
        if (collide(matOf(nt, 0), 3, 0)) { gameOver(); return; }
      } else {
        G.hold = cur;
        spawn(); // spawn() sets canHold=true; override below
        G.canHold = false;
      }
      playTone(500, 700, 0.07, 'triangle', 0.04);
      syncHud();
    };

    const resetMatch = () => {
      G.grid.fill(0);
      G.queue = [];
      G.bag = [];
      G.hold = null;
      G.score = 0;
      G.lines = 0;
      G.level = 1;
      G.softDrop = false;
      G.keys.left = G.keys.right = false;
      G.over = false;
      spawn();
      syncHud();
    };

    const startGame = () => {
      ensureAudio();
      resetMatch();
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

    // ---------- input state ----------
    let moveTimer = 0;
    let moveAcc = 0;
    let moveDir = 0;

    const setKey = (which: 'left' | 'right', down: boolean) => {
      const was = G.keys[which];
      G.keys[which] = down;
      if (down && !was) {
        moveTimer = 0;
        moveAcc = 0;
        moveDir = which === 'left' ? -1 : 1;
        if (statusRef.current === 'playing') tryMove(moveDir);
      }
    };

    const requestHint = () => {
      if (statusRef.current !== 'playing') return;
      const p = G.piece;
      if (!p) return;
      const best = findBestTetrisPlacement(new Uint8Array(G.grid), p.t);
      if (!best) {
        hintRef.current = null;
        return;
      }
      hintRef.current = { ...best, piece: p };
      playTone(700, 1000, 0.08, 'triangle', 0.04);
    };

    apiRef.current = {
      start: startGame,
      pause: togglePause,
      mute: toggleMute,
      left: (down: boolean) => setKey('left', down),
      right: (down: boolean) => setKey('right', down),
      softDrop: (down: boolean) => { G.softDrop = down; },
      rotateCW: () => { if (statusRef.current === 'playing' && tryRotate(1)) playTone(350, 450, 0.04, 'square', 0.03); },
      rotateCCW: () => { if (statusRef.current === 'playing' && tryRotate(-1)) playTone(350, 450, 0.04, 'square', 0.03); },
      hardDrop: () => { if (statusRef.current === 'playing') hardDrop(); },
      hold: () => { if (statusRef.current === 'playing') holdPiece(); },
      hint: requestHint,
    };

    // ---------- input ----------
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) {
        if (['ArrowLeft','ArrowRight','ArrowDown',' '].includes(e.key)) e.preventDefault();
        return;
      }
      switch (e.key) {
        case 'ArrowLeft': case 'a': case 'A':
          e.preventDefault(); setKey('left', true); break;
        case 'ArrowRight': case 'd': case 'D':
          e.preventDefault(); setKey('right', true); break;
        case 'ArrowDown': case 's': case 'S':
          G.softDrop = true; e.preventDefault(); break;
        case 'ArrowUp': case 'x': case 'X': case 'w': case 'W':
          e.preventDefault(); apiRef.current.rotateCW?.(); break;
        case 'z': case 'Z':
          apiRef.current.rotateCCW?.(); break;
        case ' ':
          e.preventDefault();
          if (statusRef.current === 'playing') apiRef.current.hardDrop?.();
          else if (statusRef.current === 'paused') togglePause();
          else startGame();
          break;
        case 'c': case 'C':
          apiRef.current.hold?.(); break;
        case 'h': case 'H':
          apiRef.current.hint?.(); break;
        case 'p': case 'P': case 'Escape':
          if (statusRef.current === 'playing' || statusRef.current === 'paused') togglePause();
          break;
        case 'm': case 'M':
          toggleMute(); break;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') setKey('left', false);
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') setKey('right', false);
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') G.softDrop = false;
      if (!G.keys.left && !G.keys.right) { moveTimer = 0; moveAcc = 0; }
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

    // ---------- draw ----------
    const draw = () => {
      if (!ctx || !G.W || !G.H) return;
      const cell = cellSize(G.W, G.H);
      const boardW = cell * COLS;
      const boardH = cell * ROWS;
      const bx = (G.W - boardW) / 2;
      const by = (G.H - boardH) / 2;

      ctx.fillStyle = '#0d1a2b';
      ctx.fillRect(0, 0, G.W, G.H);

      ctx.fillStyle = '#0a1420';
      ctx.fillRect(bx, by, boardW, boardH);

      ctx.strokeStyle = 'rgba(92,200,255,0.07)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let c = 1; c < COLS; c++) {
        ctx.moveTo(bx + c * cell, by);
        ctx.lineTo(bx + c * cell, by + boardH);
      }
      for (let r = 1; r < ROWS; r++) {
        ctx.moveTo(bx, by + r * cell);
        ctx.lineTo(bx + boardW, by + r * cell);
      }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(92,200,255,0.4)';
      ctx.strokeRect(bx, by, boardW, boardH);

      const drawCell = (cx: number, cy: number, t: string, ghost = false) => {
        if (cy < 0) return;
        const px = bx + cx * cell;
        const py = by + cy * cell;
        if (ghost) {
          ctx.strokeStyle = COLORS[t];
          ctx.globalAlpha = 0.3;
          ctx.strokeRect(px + 1.5, py + 1.5, cell - 3, cell - 3);
          ctx.globalAlpha = 1;
          return;
        }
        ctx.fillStyle = COLORS[t];
        ctx.fillRect(px + 1, py + 1, cell - 2, cell - 2);
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        ctx.fillRect(px + 1, py + 1, cell - 2, Math.max(2, cell * 0.16));
      };

      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const v = G.grid[r * COLS + c];
          if (v) drawCell(c, r, String.fromCharCode(v));
        }
      }

      const p = G.piece;
      if (p) {
        const mat = matOf(p.t, p.rot);
        let gy = p.y;
        while (!collide(mat, p.x, gy + 1)) gy++;
        if (gy !== p.y) {
          for (let r = 0; r < mat.length; r++)
            for (let c = 0; c < mat[r].length; c++)
              if (mat[r][c]) drawCell(p.x + c, gy + r, p.t, true);
        }
        for (let r = 0; r < mat.length; r++)
          for (let c = 0; c < mat[r].length; c++)
            if (mat[r][c]) drawCell(p.x + c, p.y + r, p.t);
      }

      // Hint overlay: pulsing target placement + live directive
      const hint = hintRef.current;
      if (hint && p && hint.piece === p && statusRef.current === 'playing') {
        const pulse = 0.45 + 0.35 * Math.sin(performance.now() / 160);
        ctx.globalAlpha = pulse;
        ctx.fillStyle = '#5ce1e6';
        for (const cellPos of hint.cells) {
          if (cellPos.y < 0) continue;
          ctx.fillRect(bx + cellPos.x * cell + 2, by + cellPos.y * cell + 2, cell - 4, cell - 4);
        }
        ctx.globalAlpha = 1;
        ctx.strokeStyle = '#5ce1e6';
        ctx.lineWidth = 2;
        for (const cellPos of hint.cells) {
          if (cellPos.y < 0) continue;
          ctx.strokeRect(bx + cellPos.x * cell + 1.5, by + cellPos.y * cell + 1.5, cell - 3, cell - 3);
        }

        const directive = describeTetrisHint(hint, p.rot, p.x);
        ctx.font = `700 ${Math.max(10, cell * 0.42)}px ui-monospace, monospace`;
        const label = `HINT: ${directive}`;
        const tw = ctx.measureText(label).width;
        const pillW = tw + 16;
        const pillH = Math.max(18, cell * 0.62);
        const pillX = bx + boardW / 2 - pillW / 2;
        const pillY = by + 4;
        ctx.fillStyle = 'rgba(8, 17, 32, 0.85)';
        ctx.fillRect(pillX, pillY, pillW, pillH);
        ctx.strokeStyle = '#5ce1e6';
        ctx.lineWidth = 1;
        ctx.strokeRect(pillX + 0.5, pillY + 0.5, pillW - 1, pillH - 1);
        ctx.fillStyle = '#5ce1e6';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, bx + boardW / 2, pillY + pillH / 2 + 1);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
      }
    };

    // ---------- game loop ----------
    let raf = 0;
    let last = performance.now();
    let lastPushedScore = -1;

    const loop = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;

      if (statusRef.current === 'playing' && !G.over) {
        // DAS auto-shift — direction follows whichever key is held
        if (G.keys.left || G.keys.right) {
          moveTimer += dt;
          if (moveTimer > DAS_DELAY) {
            const dir = G.keys.left && !G.keys.right ? -1 : G.keys.right && !G.keys.left ? 1 : moveDir;
            moveAcc += dt;
            while (moveAcc >= DAS_RATE) {
              moveAcc -= DAS_RATE;
              if (G.piece) tryMove(dir);
            }
          }
        } else {
          moveTimer = 0;
          moveAcc = 0;
        }

        // Gravity
        const interval = levelInterval(G.level) / (G.softDrop ? 15 : 1);
        G.dropAcc += dt;
        while (G.dropAcc >= interval && G.piece) {
          G.dropAcc -= interval;
          const mat = matOf(G.piece.t, G.piece.rot);
          if (!collide(mat, G.piece.x, G.piece.y + 1)) {
            G.piece.y += 1;
            if (G.softDrop) {
              G.score += 1;
              if (G.score !== lastPushedScore) { lastPushedScore = G.score; setScore(G.score); }
            }
          } else {
            break;
          }
        }

        // Lock delay once grounded
        if (G.piece && grounded()) {
          G.lockTimer += dt;
          if (G.lockTimer >= LOCK_DELAY) {
            playTone(180, 140, 0.08, 'square', 0.04);
            merge();
          }
        } else {
          G.lockTimer = 0;
        }
      }

      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    // Prefill queue so NEXT shows on the ready screen
    while (G.queue.length < 3) G.queue.push(pullType());
    syncHud();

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
      g.current.W = w;
      g.current.H = h;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    const unbind = bindGridGestures(wrap, {
      cellPx: () => cellSize(g.current.W, g.current.H),
      enabled: () => statusRef.current === 'playing',
      onTap: () => apiRef.current.rotateCW?.(),
      onStep: (dir) => {
        const side = dir < 0 ? apiRef.current.left : apiRef.current.right;
        side?.(true);
        side?.(false);
      },
      onSoftDrop: (down) => apiRef.current.softDrop?.(down),
      onHardDrop: () => apiRef.current.hardDrop?.(),
      onSwipeUp: () => apiRef.current.hold?.(),
    });
    return () => {
      ro.disconnect();
      unbind();
    };
  }, []);

  const handleOverlayPointer = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if (status === 'ready' || status === 'over') apiRef.current.start?.();
    else if (status === 'paused') apiRef.current.pause?.();
  };

  return (
    <>
      <GameHud
        stats={[
          { id: 'score', label: 'SCORE', value: score, priority: 1 },
          { id: 'lines', label: 'LINES', value: lines, priority: 1 },
          { id: 'level', label: 'LEVEL', value: level, priority: 2 },
          { id: 'best', label: 'BEST', value: Math.max(best, score), priority: 2 },
        ]}
        primary={[
          { id: 'hint', label: 'HINT', onClick: () => apiRef.current.hint?.(), disabled: status !== 'playing', shortcut: 'H' },
          { id: 'pause', label: status === 'paused' ? 'RESUME' : 'PAUSE', onClick: () => apiRef.current.pause?.(), disabled: status === 'ready' || status === 'over', shortcut: 'P' },
        ]}
        secondary={[
          { id: 'sound', label: muted ? 'SOUND: OFF' : 'SOUND: ON', onClick: () => apiRef.current.mute?.(), shortcut: 'M' },
        ]}
      />

      <div className={styles.playArea}>
        <div className={styles.wrap} ref={wrapRef}>
          <canvas ref={canvasRef} className={styles.canvas} />
          {status !== 'playing' && (
            <div className={styles.overlay} onPointerDown={handleOverlayPointer}>
              {status === 'ready' && (
                <>
                  <div className={styles.overlayTitle}>TETRIS</div>
                  <div className={styles.overlaySub}>Stack. Clear. Survive.</div>
                  <div className={styles.overlayHint}>←→/AD move · ↑/W rotate · ↓/S soft drop · SPACE hard drop · C hold · H hint</div>
                  <div className={styles.touchHint}>Tap to rotate · drag to move · flick down to drop · flick up to hold</div>
                  <button className={styles.actionBtn} onClick={() => apiRef.current.start?.()}>Start</button>
                </>
              )}
              {status === 'paused' && (
                <>
                  <div className={styles.overlayTitle}>Paused</div>
                  <button className={styles.actionBtn} onClick={() => apiRef.current.pause?.()}>Resume</button>
                  <div className={styles.overlayHint}>Press P or tap Resume</div>
                </>
              )}
              {status === 'over' && (
                <>
                  <div className={styles.overlayTitle}>Game Over</div>
                  <div className={styles.overlaySub}>Score {score} · {lines} lines · Level {level}</div>
                  <button className={styles.actionBtn} onClick={() => apiRef.current.start?.()}>Play Again</button>
                  <div className={styles.overlayHint}>Press Space to restart</div>
                </>
              )}
            </div>
          )}
        </div>

        <aside className={styles.side}>
          <Preview type={hold} label="HOLD" />
          <Preview type={next[0] ?? null} label="NEXT" />
        </aside>
      </div>
    </>
  );
};

export default Tetris;
