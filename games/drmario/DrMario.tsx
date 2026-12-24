import React, { useEffect, useRef, useState } from 'react';
import { ARCADE_PAUSE_EVENT, bindGridGestures } from '@/components/arcade/mobile';
import { GameHud } from '@/components/arcade/hud';
import { describeDrMarioHint, findBestCapsulePlacement, type DrMarioHint } from './logic';
import styles from './DrMario.module.css';

type Status = 'ready' | 'playing' | 'paused' | 'over';

const BEST_KEY = 'arcade-best-drmario';
const COLS = 8;
const ROWS = 12;

const COLORS = ['#ff6b6b', '#5cc8ff', '#ffb454']; // red, blue, yellow

type Cell = { color: number; virus: boolean } | null;

interface Piece {
  // domino: two cells, orientation 0 = horizontal, 1 = vertical
  x: number; y: number; // grid coords of first cell
  color: number;
  rot: 0 | 1;
}

interface G {
  W: number; H: number; u: number;
  cellW: number; cellH: number;
  bottleX: number; bottleY: number;
  grid: Cell[][];
  piece: Piece | null;
  fallAcc: number;
  lockTimer: number;
  grounded: boolean;
  score: number;
  level: number;
  cleared: number; // viruses cleared this level
  seedTarget: number;
  keys: { left: boolean; right: boolean };
  moveDir: number;
  dasTimer: number;
  arrTimer: number;
  softDrop: boolean;
  particles: { x: number; y: number; vx: number; vy: number; life: number; color: string }[];
  popups: { x: number; y: number; text: string; life: number; color: string }[];
  animT: number;
  pieceSeq: number;
}

type Api = {
  start: () => void;
  pause: () => void;
  mute: () => void;
  left: (down: boolean) => void;
  right: (down: boolean) => void;
  rotate: () => void;
  softDrop: (down: boolean) => void;
  hardDrop: () => void;
  hint: () => void;
};

type ActiveHint = DrMarioHint & { pieceId: number };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const DrMario = () => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [score, setScore] = useState(0);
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
  const hintRef = useRef<ActiveHint | null>(null);

  const g = useRef<G>({
    W: 0, H: 0, u: 1,
    cellW: 0, cellH: 0, bottleX: 0, bottleY: 0,
    grid: [], piece: null,
    fallAcc: 0, lockTimer: 0, grounded: false,
    score: 0, level: 1, cleared: 0, seedTarget: 0,
    keys: { left: false, right: false },
    moveDir: 0, dasTimer: 0, arrTimer: 0,
    softDrop: false,
    particles: [], popups: [], animT: 0,
    pieceSeq: 0,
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

    const emptyGrid = (): Cell[][] =>
      Array.from({ length: ROWS }, () => Array<Cell>(COLS).fill(null));

    const pieceCells = (p: Piece): [number, number][] =>
      p.rot === 0 ? [[p.x, p.y], [p.x + 1, p.y]] : [[p.x, p.y], [p.x, p.y + 1]];

    const collides = (p: Piece): boolean => {
      for (const [cx, cy] of pieceCells(p)) {
        if (cx < 0 || cx >= COLS || cy >= ROWS) return true;
        if (cy >= 0 && G.grid[cy][cx]) return true;
      }
      return false;
    };

    const spawnPiece = () => {
      const p: Piece = {
        x: Math.floor(COLS / 2) - 1,
        y: -1,
        color: Math.floor(Math.random() * COLORS.length),
        rot: 0,
      };
      // try both rotations at spawn
      if (collides(p)) {
        p.rot = 1;
        if (collides(p)) { gameOver(); return; }
      }
      G.piece = p;
      G.pieceSeq += 1;
      G.grounded = false;
      G.lockTimer = 0;
    };

    const seedViruses = () => {
      // place seedTarget virus blocks in bottom rows without making matches
      let placed = 0, guard = 0;
      while (placed < G.seedTarget && guard++ < 500) {
        const col = Math.floor(Math.random() * COLS);
        const row = ROWS - 1 - Math.floor(Math.random() * 5); // bottom 5 rows
        if (G.grid[row][col]) continue;
        const color = Math.floor(Math.random() * COLORS.length);
        G.grid[row][col] = { color, virus: true };
        placed++;
      }
      resolveMatches();
    };

    // scan rows & cols for runs >= 4 of same color; clear & collapse
    const resolveMatches = (): number => {
      let cleared = 0;
      const kill = new Set<string>();
      // horizontal runs
      for (let r = 0; r < ROWS; r++) {
        let runStart = 0;
        for (let c = 1; c <= COLS; c++) {
          const same = c < COLS && G.grid[r][c] && G.grid[r][runStart] &&
            G.grid[r][c]!.color === G.grid[r][runStart]!.color;
          if (!same) {
            if (c - runStart >= 4) {
              for (let k = runStart; k < c; k++) kill.add(`${r},${k}`);
            }
            runStart = c;
          }
        }
      }
      // vertical runs
      for (let c = 0; c < COLS; c++) {
        let runStart = 0;
        for (let r = 1; r <= ROWS; r++) {
          const same = r < ROWS && G.grid[r][c] && G.grid[runStart][c] &&
            G.grid[r][c]!.color === G.grid[runStart][c]!.color;
          if (!same) {
            if (r - runStart >= 4) {
              for (let k = runStart; k < r; k++) kill.add(`${k},${c}`);
            }
            runStart = r;
          }
        }
      }
      if (kill.size === 0) return 0;

      // particles at each cleared cell
      for (const key of kill) {
        const [r, c] = key.split(',').map(Number);
        const cell = G.grid[r][c];
        if (!cell) continue;
        cleared++;
        const px = cellX(c), py = cellY(r);
        for (let i = 0; i < 4; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = G.u * (0.1 + Math.random() * 0.25);
          G.particles.push({
            x: px, y: py,
            vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - G.u * 0.1,
            life: 0.35 + Math.random() * 0.3,
            color: COLORS[cell.color],
          });
        }
        G.grid[r][c] = null;
      }

      // gravity: each column's cells fall to bottom
      for (let c = 0; c < COLS; c++) {
        let write = ROWS - 1;
        for (let r = ROWS - 1; r >= 0; r--) {
          if (G.grid[r][c]) {
            G.grid[write][c] = G.grid[r][c];
            if (write !== r) G.grid[r][c] = null;
            write--;
          }
        }
        for (let r = write; r >= 0; r--) G.grid[r][c] = null;
      }
      return cleared;
    };

    const lockPiece = () => {
      const p = G.piece;
      if (!p) return;
      let topped = false;
      for (const [cx, cy] of pieceCells(p)) {
        if (cy < 0) { topped = true; continue; }
        G.grid[cy][cx] = { color: p.color, virus: false };
      }
      G.piece = null;
      const cleared = resolveMatches();
      if (cleared > 0) {
        G.score += cleared * 10;
        setScore(G.score);
        playTone(500 + cleared * 60, 200, 0.18, 'triangle', 0.06);
        G.cleared += cleared;
        // level clear bonus
        const remaining = G.grid.flat().filter(Boolean).length;
        if (remaining === 0) {
          const bonus = 500 + G.level * 100;
          G.score += bonus;
          setScore(G.score);
          popup(G.W / 2, G.H * 0.45, `BOTTLE CLEAR +${bonus}`, '#4ade80');
          playTone(400, 1600, 0.5, 'triangle', 0.07);
          nextLevel();
          return;
        }
      } else {
        playTone(180, 120, 0.08, 'square', 0.04);
      }
      if (topped) { gameOver(); return; }
      spawnPiece();
    };

    const nextLevel = () => {
      G.level += 1;
      setLevel(G.level);
      G.cleared = 0;
      G.seedTarget = Math.min(8 + G.level * 3, 26);
      G.grid = emptyGrid();
      seedViruses();
      G.fallAcc = 0;
      G.lockTimer = 0;
      spawnPiece();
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

    const startGame = () => {
      ensureAudio();
      G.score = 0;
      G.level = 1;
      setScore(0);
      setLevel(1);
      G.grid = emptyGrid();
      G.particles = [];
      G.popups = [];
      G.cleared = 0;
      G.seedTarget = 11;
      G.keys.left = G.keys.right = false;
      G.moveDir = 0;
      G.softDrop = false;
      metrics();
      seedViruses();
      spawnPiece();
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

    const metrics = () => {
      // bottle occupies center of canvas
      G.cellW = Math.min((G.W * 0.86) / COLS, (G.H * 0.9) / ROWS);
      G.cellH = G.cellW;
      G.bottleX = (G.W - COLS * G.cellW) / 2;
      G.bottleY = (G.H - ROWS * G.cellW) / 2;
    };

    const tryMove = (dx: number): boolean => {
      const p = G.piece;
      if (!p) return false;
      const np = { ...p, x: p.x + dx };
      if (collides(np)) return false;
      G.piece = np;
      G.grounded = false;
      G.lockTimer = 0;
      return true;
    };

    const rotate = () => {
      const p = G.piece;
      if (!p) return;
      const np = { ...p, rot: (p.rot === 0 ? 1 : 0) as 0 | 1 };
      // simple wall kicks
      for (const kick of [0, -1, 1, -2, 2]) {
        const kp = { ...np, x: np.x + kick };
        if (!collides(kp)) {
          G.piece = kp;
          G.grounded = false;
          G.lockTimer = 0;
          playTone(600, 700, 0.05, 'square', 0.04);
          return;
        }
      }
      playTone(150, 120, 0.06, 'square', 0.03);
    };

    const hardDrop = () => {
      const p = G.piece;
      if (!p || statusRef.current !== 'playing') return;
      let dist = 0;
      while (true) {
        const np = { ...G.piece!, y: G.piece!.y + 1 };
        if (collides(np)) break;
        G.piece = np;
        dist++;
      }
      if (dist > 0) {
        G.score += dist * 2;
        setScore(G.score);
      }
      lockPiece();
    };

    const setKey = (which: 'left' | 'right', down: boolean) => {
      const was = G.keys[which];
      G.keys[which] = down;
      if (down && !was) {
        // immediate move on fresh press + reset DAS
        const dir = which === 'left' ? -1 : 1;
        G.moveDir = dir;
        G.dasTimer = 0.15;
        G.arrTimer = 0;
        if (tryMove(dir)) playTone(300, 350, 0.04, 'square', 0.025);
      } else if (!down && G.keys.left === G.keys.right) {
        G.moveDir = 0;
      } else if (!down) {
        G.moveDir = G.keys.left && !G.keys.right ? -1 : G.keys.right && !G.keys.left ? 1 : 0;
      }
    };

    const requestHint = () => {
      if (statusRef.current !== 'playing') return;
      const p = G.piece;
      if (!p) return;
      const gridCopy = G.grid.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
      const best = findBestCapsulePlacement(gridCopy, { ...p });
      if (!best) {
        hintRef.current = null;
        popup(G.W / 2, G.H * 0.4, 'NO SAFE PLACEMENT!', '#ff6b6b');
        return;
      }
      hintRef.current = { ...best, pieceId: G.pieceSeq };
      playTone(700, 1000, 0.08, 'triangle', 0.04);
    };

    apiRef.current = {
      start: startGame,
      pause: togglePause,
      mute: toggleMute,
      left: (down) => setKey('left', down),
      right: (down) => setKey('right', down),
      rotate,
      softDrop: (down) => { G.softDrop = down; },
      hardDrop,
      hint: requestHint,
    };

    const cellX = (c: number) => G.bottleX + c * G.cellW + G.cellW / 2;
    const cellY = (r: number) => G.bottleY + r * G.cellW + G.cellW / 2;
    const popup = (x: number, y: number, text: string, color: string) => {
      G.popups.push({ x, y, text, life: 1, color });
    };

    // ---------- update ----------
    const update = (dt: number) => {
      G.animT += dt;
      const p = G.piece;
      if (!p) return;

      // DAS auto-shift
      if (G.moveDir !== 0) {
        G.dasTimer -= dt;
        if (G.dasTimer <= 0) {
          G.arrTimer += dt;
          if (G.arrTimer >= 0.045) {
            G.arrTimer = 0;
            tryMove(G.moveDir);
          }
        }
      }

      // gravity — Dr. Mario falls fast
      const levelSpeed = Math.max(0.14, 0.55 - G.level * 0.035);
      const interval = G.softDrop ? levelSpeed * 0.08 : levelSpeed;
      const canFall = !collides({ ...p, y: p.y + 1 });

      if (canFall) {
        G.grounded = false;
        G.lockTimer = 0;
        G.fallAcc += dt;
        if (G.fallAcc >= interval) {
          G.fallAcc = 0;
          G.piece = { ...p, y: p.y + 1 };
          if (G.softDrop) {
            G.score += 1;
            setScore(G.score);
          }
        }
      } else {
        // grounded — lock delay then lock
        G.grounded = true;
        G.lockTimer += dt;
        if (G.lockTimer >= 0.28) {
          lockPiece();
          return;
        }
      }

      // particles & popups
      for (const pt of G.particles) {
        pt.life -= dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
      }
      G.particles = G.particles.filter((pt) => pt.life > 0);
      for (const pp of G.popups) {
        pp.life -= dt;
        pp.y -= G.u * 0.04 * dt;
      }
      G.popups = G.popups.filter((pp) => pp.life > 0);
    };

    // ---------- draw ----------
    const drawCell = (c: number, r: number, colorIdx: number, virus: boolean, alpha = 1) => {
      if (!ctx) return;
      const cx = cellX(c), cy = cellY(r);
      const s = G.cellW * 0.86;
      const x = cx - s / 2, y = cy - s / 2;
      const col = COLORS[colorIdx];
      ctx.globalAlpha = alpha;
      if (virus) {
        // virus: spiky ball
        ctx.fillStyle = col;
        ctx.beginPath();
        const spikes = 8;
        for (let i = 0; i <= spikes * 2; i++) {
          const a = (i / (spikes * 2)) * Math.PI * 2;
          const rr = i % 2 === 0 ? s * 0.5 : s * 0.36;
          const px = cx + Math.cos(a) * rr;
          const py = cy + Math.sin(a) * rr;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        // eyes
        ctx.fillStyle = '#081120';
        ctx.beginPath();
        ctx.arc(cx - s * 0.12, cy - s * 0.05, s * 0.07, 0, Math.PI * 2);
        ctx.arc(cx + s * 0.12, cy - s * 0.05, s * 0.07, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // capsule half: rounded square with highlight
        ctx.fillStyle = col;
        const rad = s * 0.22;
        ctx.beginPath();
        ctx.roundRect(x, y, s, s, rad);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.beginPath();
        ctx.roundRect(x + s * 0.1, y + s * 0.08, s * 0.8, s * 0.3, rad * 0.6);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    function draw() {
      if (!ctx || !G.W || !G.H) return;
      const { W, H, u } = G;

      ctx.fillStyle = '#081120';
      ctx.fillRect(0, 0, W, H);

      metrics();

      // bottle outline
      const bx = G.bottleX - u * 0.012;
      const by = G.bottleY - u * 0.012;
      const bw = COLS * G.cellW + u * 0.024;
      const bh = ROWS * G.cellW + u * 0.024;
      ctx.strokeStyle = 'rgba(92,200,255,0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, u * 0.02);
      ctx.stroke();
      // grid lines (subtle)
      ctx.strokeStyle = 'rgba(92,200,255,0.05)';
      ctx.lineWidth = 1;
      for (let c = 1; c < COLS; c++) {
        ctx.beginPath();
        ctx.moveTo(G.bottleX + c * G.cellW, G.bottleY);
        ctx.lineTo(G.bottleX + c * G.cellW, G.bottleY + ROWS * G.cellW);
        ctx.stroke();
      }
      for (let r = 1; r < ROWS; r++) {
        ctx.beginPath();
        ctx.moveTo(G.bottleX, G.bottleY + r * G.cellW);
        ctx.lineTo(G.bottleX + COLS * G.cellW, G.bottleY + r * G.cellW);
        ctx.stroke();
      }

      // settled blocks
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const cell = G.grid[r][c];
          if (cell) drawCell(c, r, cell.color, cell.virus);
        }
      }

      // active piece (ghost + piece)
      const p = G.piece;
      if (p && statusRef.current === 'playing') {
        const cells = pieceCells(p);
        // ghost
        let gy = p.y;
        while (true) {
          const np = { ...p, y: gy + 1 };
          if (collides(np)) break;
          gy++;
        }
        if (gy !== p.y) {
          for (const [cx, cy] of pieceCells({ ...p, y: gy })) {
            if (cy >= 0) drawCell(cx, cy, p.color, false, 0.18);
          }
        }
        for (const [cx, cy] of cells) {
          if (cy >= 0) drawCell(cx, cy, p.color, false);
        }
      }

      // Hint overlay: pulsing target cells + live directive pill
      const hint = hintRef.current;
      if (hint && p && hint.pieceId === G.pieceSeq && statusRef.current === 'playing') {
        const pulse = 0.42 + 0.3 * Math.sin(G.animT * 7);
        for (const [hx, hy] of hint.cells) {
          if (hy < 0) continue;
          drawCell(hx, hy, p.color, false, pulse);
          const cxp = cellX(hx);
          const cyp = cellY(hy);
          const s = G.cellW * 0.92;
          ctx.strokeStyle = '#5ce1e6';
          ctx.lineWidth = 2;
          ctx.globalAlpha = 0.9;
          ctx.strokeRect(cxp - s / 2, cyp - s / 2, s, s);
          ctx.globalAlpha = 1;
        }

        const directive = describeDrMarioHint(hint, p.rot, p.x);
        ctx.font = `700 ${Math.max(10, u * 0.016)}px ui-monospace, monospace`;
        const label = `HINT: ${directive}`;
        const tw = ctx.measureText(label).width;
        const pillW = tw + 16;
        const pillH = Math.max(18, u * 0.026);
        const centerX = G.bottleX + (COLS * G.cellW) / 2;
        const pillX = centerX - pillW / 2;
        const pillY = G.bottleY + 4;
        ctx.fillStyle = 'rgba(8, 17, 32, 0.85)';
        ctx.fillRect(pillX, pillY, pillW, pillH);
        ctx.strokeStyle = '#5ce1e6';
        ctx.lineWidth = 1;
        ctx.strokeRect(pillX + 0.5, pillY + 0.5, pillW - 1, pillH - 1);
        ctx.fillStyle = '#5ce1e6';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, centerX, pillY + pillH / 2 + 1);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
      }

      // particles
      for (const pt of G.particles) {
        ctx.globalAlpha = clamp(pt.life * 2, 0, 1);
        ctx.fillStyle = pt.color;
        const sz = u * 0.007;
        ctx.fillRect(pt.x - sz / 2, pt.y - sz / 2, sz, sz);
      }
      ctx.globalAlpha = 1;

      // popups
      ctx.font = `${Math.max(10, u * 0.018)}px monospace`;
      ctx.textAlign = 'center';
      for (const pp of G.popups) {
        ctx.globalAlpha = clamp(pp.life * 1.6, 0, 1);
        ctx.fillStyle = pp.color;
        ctx.fillText(pp.text, pp.x, pp.y);
      }
      ctx.globalAlpha = 1;
      ctx.textAlign = 'left';
    }

    // ---------- input ----------
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) {
        if (['ArrowLeft', 'ArrowRight', 'ArrowDown', ' '].includes(e.key)) e.preventDefault();
        return;
      }
      switch (e.key) {
        case 'ArrowLeft': case 'a': case 'A':
          e.preventDefault(); apiRef.current.left?.(true); break;
        case 'ArrowRight': case 'd': case 'D':
          e.preventDefault(); apiRef.current.right?.(true); break;
        case 'ArrowUp': case 'w': case 'W': case 'x': case 'X':
          e.preventDefault(); apiRef.current.rotate?.(); break;
        case 'ArrowDown': case 's': case 'S':
          e.preventDefault(); apiRef.current.softDrop?.(true); break;
        case ' ': case 'z': case 'Z':
          e.preventDefault();
          if (statusRef.current === 'paused') togglePause();
          else { apiRef.current.hardDrop?.(); if (statusRef.current === 'ready' || statusRef.current === 'over') startGame(); }
          break;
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
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') apiRef.current.left?.(false);
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') apiRef.current.right?.(false);
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') apiRef.current.softDrop?.(false);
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
        // pre-build a demo grid for the ready screen
        G.grid = Array.from({ length: ROWS }, () => Array<Cell>(COLS).fill(null));
        for (let i = 0; i < 14; i++) {
          const c = Math.floor(Math.random() * COLS);
          const r = ROWS - 1 - Math.floor(Math.random() * 4);
          if (!G.grid[r][c]) {
            G.grid[r][c] = { color: Math.floor(Math.random() * COLORS.length), virus: Math.random() < 0.6 };
          }
        }
        G.piece = { x: 3, y: 0, color: 1, rot: 0 };
      }
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    const unbind = bindGridGestures(wrap, {
      cellPx: () => g.current.cellW,
      enabled: () => statusRef.current === 'playing',
      onTap: () => apiRef.current.rotate?.(),
      onStep: (dir) => {
        const side = dir < 0 ? apiRef.current.left : apiRef.current.right;
        side?.(true);
        side?.(false);
      },
      onSoftDrop: (down) => apiRef.current.softDrop?.(down),
      onHardDrop: () => apiRef.current.hardDrop?.(),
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
          { id: 'level', label: 'LEVEL', value: level, priority: 1 },
          { id: 'hiscore', label: 'HI-SCORE', value: Math.max(best, score), priority: 2 },
        ]}
        primary={[
          { id: 'hint', label: 'HINT', onClick: () => apiRef.current.hint?.(), disabled: status !== 'playing', shortcut: 'H' },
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
                <div className={styles.overlayTitle}>DR. MARIO</div>
                <div className={styles.overlaySub}>Match 4 in a row or column to clear</div>
                <div className={styles.overlayHint}>←→ MOVE · ↑ ROTATE · ↓ SOFT DROP · SPACE HARD DROP · H HINT</div>
                <div className={styles.touchHint}>Tap to rotate · drag to move · flick down to drop</div>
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

export default DrMario;
