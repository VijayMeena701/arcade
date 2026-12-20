import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  applyMove,
  cloneVehicles,
  findOptimalHint,
  generateRandomPuzzle,
  getSlideBounds,
  GRID_SIZE,
  EXIT_ROW,
  isSolved,
  isValidSavedVehicles,
  starsForMoves,
  type PuzzleDef,
  type RushHourHint,
  type Vehicle,
} from './logic';
import { RUSH_HOUR_LEVELS } from './levels';
import styles from './RushHour.module.css';

interface LevelProgress {
  bestMoves: number;
  stars: 1 | 2 | 3;
}

interface SavedRushHour {
  version: number;
  levelIndex: number; // 0..23, or -1 for random puzzle
  customPuzzle: PuzzleDef | null;
  vehicles: Vehicle[];
  moves: number;
  history: Vehicle[][];
  progress: Record<number, LevelProgress>;
  randomSolved: number;
}

interface DragState {
  vehicleId: string;
  minDelta: number;
  maxDelta: number;
  offsetPx: number;
}

interface PointerDraft {
  pointerId: number;
  vehicleId: string;
  orientation: 'h' | 'v';
  startX: number;
  startY: number;
  minDelta: number;
  maxDelta: number;
  moved: boolean;
}

interface BoardMetrics {
  boardPx: number;
  cellPx: number;
  gapPx: number;
  padPx: number;
}

const SAVE_KEY = 'arcade-rushhour-save-v1';
const SAVE_VERSION = 1;
const BEST_KEY = 'arcade-best-rushhour';
const MAX_HISTORY = 120;

const computeScore = (progress: Record<number, LevelProgress>, randomSolved: number): number => {
  let stars = 0;
  let cleared = 0;
  for (const entry of Object.values(progress)) {
    stars += entry.stars;
    cleared += 1;
  }
  return stars * 100 + cleared * 50 + randomSolved * 150;
};

const readBest = (): number => {
  if (typeof window === 'undefined') return 0;
  try {
    return Number(window.localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
};

const loadSavedRushHour = (): SavedRushHour | null => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Partial<SavedRushHour>;
    if (saved.version !== SAVE_VERSION || !isValidSavedVehicles(saved.vehicles)) return null;
    const levelIndex = typeof saved.levelIndex === 'number' && saved.levelIndex >= -1 && saved.levelIndex < RUSH_HOUR_LEVELS.length
      ? saved.levelIndex
      : 0;
    const customPuzzle = levelIndex === -1 && saved.customPuzzle && isValidSavedVehicles(saved.customPuzzle.vehicles)
      ? saved.customPuzzle
      : null;
    return {
      version: SAVE_VERSION,
      levelIndex: levelIndex === -1 && !customPuzzle ? 0 : levelIndex,
      customPuzzle,
      vehicles: saved.vehicles,
      moves: Number.isInteger(saved.moves) && (saved.moves ?? 0) >= 0 ? (saved.moves as number) : 0,
      history: Array.isArray(saved.history) ? saved.history.filter(isValidSavedVehicles).slice(-MAX_HISTORY) : [],
      progress: saved.progress && typeof saved.progress === 'object' ? saved.progress : {},
      randomSolved: Number.isInteger(saved.randomSolved) ? (saved.randomSolved as number) : 0,
    };
  } catch {
    return null;
  }
};

const VehicleArt = ({ vehicle, width, height }: { vehicle: Vehicle; width: number; height: number }) => {
  const isHorizontal = vehicle.orientation === 'h';
  const isTruck = vehicle.length === 3;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      {/* Main body */}
      <rect
        x={2}
        y={2}
        width={width - 4}
        height={height - 4}
        rx={Math.min(width, height) * 0.22}
        fill={vehicle.color}
        stroke="rgba(8, 15, 24, 0.55)"
        strokeWidth={1.6}
      />
      {/* Top gloss sheen */}
      <rect
        x={4}
        y={4}
        width={width - 8}
        height={isHorizontal ? (height - 8) * 0.42 : height - 8}
        rx={Math.min(width, height) * 0.16}
        fill="rgba(255, 255, 255, 0.18)"
      />

      {isHorizontal ? (
        <>
          {/* Racing stripes on hero red car */}
          {vehicle.isTarget && (
            <>
              <rect x={6} y={height * 0.37} width={width - 12} height={height * 0.08} rx={2} fill="rgba(255,255,255,0.86)" />
              <rect x={6} y={height * 0.55} width={width - 12} height={height * 0.08} rx={2} fill="rgba(255,255,255,0.86)" />
            </>
          )}
          {/* Cabin / cargo roof */}
          <rect
            x={isTruck ? width * 0.1 : width * 0.2}
            y={height * 0.18}
            width={isTruck ? width * 0.6 : width * 0.52}
            height={height * 0.64}
            rx={6}
            fill="rgba(12, 22, 34, 0.34)"
          />
          {/* Front windshield (right side) */}
          <rect
            x={width * (isTruck ? 0.73 : 0.58)}
            y={height * 0.2}
            width={width * 0.16}
            height={height * 0.6}
            rx={3}
            fill="rgba(205, 236, 255, 0.72)"
          />
          {/* Headlights on right */}
          <rect x={width - 6} y={height * 0.22} width={3} height={height * 0.16} rx={1} fill="#fff7b8" />
          <rect x={width - 6} y={height * 0.62} width={3} height={height * 0.16} rx={1} fill="#fff7b8" />
          {/* Taillights on left */}
          <rect x={3} y={height * 0.22} width={2.5} height={height * 0.16} rx={1} fill="#ff9494" />
          <rect x={3} y={height * 0.62} width={2.5} height={height * 0.16} rx={1} fill="#ff9494" />
        </>
      ) : (
        <>
          <rect
            x={width * 0.18}
            y={isTruck ? height * 0.1 : height * 0.2}
            width={width * 0.64}
            height={isTruck ? height * 0.6 : height * 0.52}
            rx={6}
            fill="rgba(12, 22, 34, 0.34)"
          />
          {/* Front windshield (bottom side) */}
          <rect
            x={width * 0.2}
            y={height * (isTruck ? 0.73 : 0.58)}
            width={width * 0.6}
            height={height * 0.16}
            rx={3}
            fill="rgba(205, 236, 255, 0.72)"
          />
          {/* Headlights */}
          <rect x={width * 0.22} y={height - 6} width={width * 0.16} height={3} rx={1} fill="#fff7b8" />
          <rect x={width * 0.62} y={height - 6} width={width * 0.16} height={3} rx={1} fill="#fff7b8" />
          {/* Taillights */}
          <rect x={width * 0.22} y={3} width={width * 0.16} height={2.5} rx={1} fill="#ff9494" />
          <rect x={width * 0.62} y={3} width={width * 0.16} height={2.5} rx={1} fill="#ff9494" />
        </>
      )}
    </svg>
  );
};

const RushHour = () => {
  const [boot] = useState(() => loadSavedRushHour());
  const [levelIndex, setLevelIndex] = useState<number>(() => boot?.levelIndex ?? 0);
  const [customPuzzle, setCustomPuzzle] = useState<PuzzleDef | null>(() => boot?.customPuzzle ?? null);
  const [vehicles, setVehicles] = useState<Vehicle[]>(() =>
    boot?.vehicles ?? cloneVehicles(RUSH_HOUR_LEVELS[0].vehicles),
  );
  const [moves, setMoves] = useState<number>(() => boot?.moves ?? 0);
  const [history, setHistory] = useState<Vehicle[][]>(() => boot?.history ?? []);
  const [progress, setProgress] = useState<Record<number, LevelProgress>>(() => boot?.progress ?? {});
  const [randomSolved, setRandomSolved] = useState<number>(() => boot?.randomSolved ?? 0);
  const [best, setBest] = useState<number>(() => readBest());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [hint, setHint] = useState<RushHourHint | null>(null);
  const [levelsOpen, setLevelsOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [metrics, setMetrics] = useState<BoardMetrics>({
    boardPx: 416,
    cellPx: 60,
    gapPx: 6,
    padPx: 10,
  });

  const stageRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const pointerRef = useRef<PointerDraft | null>(null);
  const vehiclesRef = useRef(vehicles);
  const movesRef = useRef(moves);
  const historyRef = useRef(history);
  const levelIndexRef = useRef(levelIndex);
  const customPuzzleRef = useRef(customPuzzle);
  const progressRef = useRef(progress);
  const randomSolvedRef = useRef(randomSolved);
  const bestRef = useRef(best);
  const mutedRef = useRef(muted);
  const audioRef = useRef<AudioContext | null>(null);

  useEffect(() => { vehiclesRef.current = vehicles; }, [vehicles]);
  useEffect(() => { movesRef.current = moves; }, [moves]);
  useEffect(() => { historyRef.current = history; }, [history]);
  useEffect(() => { levelIndexRef.current = levelIndex; }, [levelIndex]);
  useEffect(() => { customPuzzleRef.current = customPuzzle; }, [customPuzzle]);
  useEffect(() => { progressRef.current = progress; }, [progress]);
  useEffect(() => { randomSolvedRef.current = randomSolved; }, [randomSolved]);
  useEffect(() => { mutedRef.current = muted; }, [muted]);

  const currentPuzzle: PuzzleDef = levelIndex >= 0
    ? RUSH_HOUR_LEVELS[levelIndex]
    : (customPuzzle ?? RUSH_HOUR_LEVELS[0]);

  const solved = isSolved(vehicles);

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

  const syncBest = useCallback((nextProgress: Record<number, LevelProgress>, nextRandomSolved: number) => {
    const score = computeScore(nextProgress, nextRandomSolved);
    if (score > bestRef.current) {
      bestRef.current = score;
      setBest(score);
      try {
        window.localStorage.setItem(BEST_KEY, String(score));
      } catch {
        // Ignore storage failure.
      }
    }
  }, []);

  useEffect(() => {
    try {
      const payload: SavedRushHour = {
        version: SAVE_VERSION,
        levelIndex,
        customPuzzle,
        vehicles,
        moves,
        history,
        progress,
        randomSolved,
      };
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage error.
    }
  }, [customPuzzle, history, levelIndex, moves, progress, randomSolved, vehicles]);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const measure = () => {
      const gapPx = 6;
      const padPx = 10;
      const avail = Math.max(220, Math.min(stage.clientWidth - 18, stage.clientHeight - 4, 480));
      const cellPx = Math.max(32, Math.floor((avail - padPx * 2 - gapPx * (GRID_SIZE - 1)) / GRID_SIZE));
      const boardPx = cellPx * GRID_SIZE + gapPx * (GRID_SIZE - 1) + padPx * 2;
      setMetrics((prev) =>
        prev.boardPx === boardPx && prev.cellPx === cellPx
          ? prev
          : { boardPx, cellPx, gapPx, padPx },
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(stage);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  const commitSlide = useCallback((vehicleId: string, delta: number): boolean => {
    if (delta === 0 || isSolved(vehiclesRef.current)) return false;
    const nextVehicles = applyMove(vehiclesRef.current, { vehicleId, delta });
    if (!nextVehicles) return false;

    ensureAudio();
    const nextMoves = movesRef.current + 1;
    const nextHist = [...historyRef.current.slice(-(MAX_HISTORY - 1)), cloneVehicles(vehiclesRef.current)];
    historyRef.current = nextHist;
    setHistory(nextHist);
    vehiclesRef.current = nextVehicles;
    setVehicles(nextVehicles);
    movesRef.current = nextMoves;
    setMoves(nextMoves);
    setHint(null);

    if (isSolved(nextVehicles)) {
      playTone(480, 920, 0.25, 'triangle', 0.05);
      setSelectedId(null);
      const lvlIdx = levelIndexRef.current;
      if (lvlIdx >= 0) {
        const lvl = RUSH_HOUR_LEVELS[lvlIdx];
        const earned = starsForMoves(nextMoves, lvl.optimalMoves);
        const existing = progressRef.current[lvl.id];
        const nextProg: Record<number, LevelProgress> = {
          ...progressRef.current,
          [lvl.id]: {
            bestMoves: existing ? Math.min(existing.bestMoves, nextMoves) : nextMoves,
            stars: existing ? (Math.max(existing.stars, earned) as 1 | 2 | 3) : earned,
          },
        };
        progressRef.current = nextProg;
        setProgress(nextProg);
        syncBest(nextProg, randomSolvedRef.current);
      } else {
        const nextRand = randomSolvedRef.current + 1;
        randomSolvedRef.current = nextRand;
        setRandomSolved(nextRand);
        syncBest(progressRef.current, nextRand);
      }
    } else {
      playTone(230, 310, 0.055, 'sine', 0.032);
    }
    return true;
  }, [ensureAudio, playTone, syncBest]);

  const loadLevel = useCallback((idx: number) => {
    const lvl = RUSH_HOUR_LEVELS[idx];
    if (!lvl) return;
    const next = cloneVehicles(lvl.vehicles);
    levelIndexRef.current = idx;
    setLevelIndex(idx);
    customPuzzleRef.current = null;
    setCustomPuzzle(null);
    vehiclesRef.current = next;
    setVehicles(next);
    movesRef.current = 0;
    setMoves(0);
    historyRef.current = [];
    setHistory([]);
    setSelectedId(null);
    setDrag(null);
    setHint(null);
    setLevelsOpen(false);
  }, []);

  const loadRandomLevel = useCallback(() => {
    const puzzle = generateRandomPuzzle(12);
    const next = cloneVehicles(puzzle.vehicles);
    levelIndexRef.current = -1;
    setLevelIndex(-1);
    customPuzzleRef.current = puzzle;
    setCustomPuzzle(puzzle);
    vehiclesRef.current = next;
    setVehicles(next);
    movesRef.current = 0;
    setMoves(0);
    historyRef.current = [];
    setHistory([]);
    setSelectedId(null);
    setDrag(null);
    setHint(null);
    setLevelsOpen(false);
  }, []);

  const resetLevel = useCallback(() => {
    const base = levelIndexRef.current >= 0
      ? RUSH_HOUR_LEVELS[levelIndexRef.current].vehicles
      : (customPuzzleRef.current?.vehicles ?? RUSH_HOUR_LEVELS[0].vehicles);
    const next = cloneVehicles(base);
    vehiclesRef.current = next;
    setVehicles(next);
    movesRef.current = 0;
    setMoves(0);
    historyRef.current = [];
    setHistory([]);
    setSelectedId(null);
    setDrag(null);
    setHint(null);
  }, []);

  const undo = useCallback(() => {
    if (historyRef.current.length === 0 || isSolved(vehiclesRef.current)) return;
    const prev = cloneVehicles(historyRef.current[historyRef.current.length - 1]);
    const nextHist = historyRef.current.slice(0, -1);
    historyRef.current = nextHist;
    setHistory(nextHist);
    vehiclesRef.current = prev;
    setVehicles(prev);
    const nextMoves = Math.max(0, movesRef.current - 1);
    movesRef.current = nextMoves;
    setMoves(nextMoves);
    setHint(null);
  }, []);

  const showHint = useCallback(() => {
    if (isSolved(vehiclesRef.current)) return;
    const suggestion = findOptimalHint(vehiclesRef.current);
    if (!suggestion) return;
    setHint(suggestion);
    setSelectedId(suggestion.vehicleId);
  }, []);

  const step = metrics.cellPx + metrics.gapPx;

  const onBoardPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || isSolved(vehiclesRef.current)) return;
    const target = event.target as HTMLElement;
    const vehicleEl = target.closest<HTMLElement>('[data-vehicle-id]');
    if (!vehicleEl) {
      // Check if user tapped a destination cell on the selected vehicle's lane
      const cellEl = target.closest<HTMLElement>('[data-cell-row]');
      if (cellEl && selectedId) {
        const r = Number(cellEl.dataset.cellRow);
        const c = Number(cellEl.dataset.cellCol);
        const sel = vehiclesRef.current.find((v) => v.id === selectedId);
        if (sel) {
          let delta = 0;
          if (sel.orientation === 'h' && r === sel.row) {
            if (c < sel.col) delta = c - sel.col;
            else if (c >= sel.col + sel.length) delta = c - (sel.col + sel.length - 1);
          } else if (sel.orientation === 'v' && c === sel.col) {
            if (r < sel.row) delta = r - sel.row;
            else if (r >= sel.row + sel.length) delta = r - (sel.row + sel.length - 1);
          }
          if (delta !== 0 && commitSlide(sel.id, delta)) return;
        }
      }
      setSelectedId(null);
      return;
    }

    const vehicleId = vehicleEl.dataset.vehicleId!;
    const v = vehiclesRef.current.find((item) => item.id === vehicleId);
    if (!v) return;
    const bounds = getSlideBounds(vehiclesRef.current, vehicleId);

    pointerRef.current = {
      pointerId: event.pointerId,
      vehicleId,
      orientation: v.orientation,
      startX: event.clientX,
      startY: event.clientY,
      minDelta: bounds.minDelta,
      maxDelta: bounds.maxDelta,
      moved: false,
    };
    event.preventDefault();
    try {
      boardRef.current?.setPointerCapture(event.pointerId);
    } catch {
      // Ignore synthetic events.
    }
  };

  const onBoardPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const draft = pointerRef.current;
    if (!draft || draft.pointerId !== event.pointerId) return;

    const deltaPx = draft.orientation === 'h'
      ? event.clientX - draft.startX
      : event.clientY - draft.startY;
    if (!draft.moved && Math.abs(deltaPx) < 6) return;
    draft.moved = true;

    const clamped = Math.max(draft.minDelta * step, Math.min(draft.maxDelta * step, deltaPx));
    setDrag({
      vehicleId: draft.vehicleId,
      minDelta: draft.minDelta,
      maxDelta: draft.maxDelta,
      offsetPx: clamped,
    });
  };

  const onBoardPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const draft = pointerRef.current;
    if (!draft || draft.pointerId !== event.pointerId) return;
    pointerRef.current = null;
    try {
      if (boardRef.current?.hasPointerCapture(event.pointerId)) {
        boardRef.current.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Ignore.
    }

    if (!draft.moved) {
      setDrag(null);
      setSelectedId((prev) => (prev === draft.vehicleId ? null : draft.vehicleId));
      return;
    }

    const deltaPx = draft.orientation === 'h'
      ? event.clientX - draft.startX
      : event.clientY - draft.startY;
    const clamped = Math.max(draft.minDelta * step, Math.min(draft.maxDelta * step, deltaPx));
    const snappedDelta = Math.round(clamped / step);
    setDrag(null);
    if (snappedDelta !== 0) {
      commitSlide(draft.vehicleId, snappedDelta);
      setSelectedId(draft.vehicleId);
    }
  };

  const onBoardPointerCancel = (event: React.PointerEvent<HTMLDivElement>) => {
    if (pointerRef.current?.pointerId !== event.pointerId) return;
    pointerRef.current = null;
    setDrag(null);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest('button')) return;
      const key = event.key.toLowerCase();
      if (key === 'escape') {
        if (levelsOpen) setLevelsOpen(false);
        else if (hint) setHint(null);
        else setSelectedId(null);
        return;
      }
      if (levelsOpen) return;

      if (isSolved(vehiclesRef.current)) {
        if (event.key === ' ' || event.key === 'Enter') {
          event.preventDefault();
          if (levelIndexRef.current >= 0 && levelIndexRef.current + 1 < RUSH_HOUR_LEVELS.length) {
            loadLevel(levelIndexRef.current + 1);
          } else {
            loadRandomLevel();
          }
        }
        return;
      }

      if (key === 'h') { event.preventDefault(); showHint(); return; }
      if (key === 'z') { event.preventDefault(); undo(); return; }
      if (key === 'r') { event.preventDefault(); resetLevel(); return; }
      if (key === 'l') { event.preventDefault(); setLevelsOpen((v) => !v); return; }
      if (key === 'm') { event.preventDefault(); setMuted((v) => !v); return; }

      if (selectedId) {
        const v = vehiclesRef.current.find((item) => item.id === selectedId);
        if (!v) return;
        if (v.orientation === 'h' && (event.key === 'ArrowLeft' || key === 'a')) {
          event.preventDefault();
          commitSlide(v.id, -1);
        } else if (v.orientation === 'h' && (event.key === 'ArrowRight' || key === 'd')) {
          event.preventDefault();
          commitSlide(v.id, 1);
        } else if (v.orientation === 'v' && (event.key === 'ArrowUp' || key === 'w')) {
          event.preventDefault();
          commitSlide(v.id, -1);
        } else if (v.orientation === 'v' && (event.key === 'ArrowDown' || key === 's')) {
          event.preventDefault();
          commitSlide(v.id, 1);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commitSlide, hint, levelsOpen, loadLevel, loadRandomLevel, resetLevel, selectedId, showHint, undo]);

  const totalStars = useMemo(
    () => Object.values(progress).reduce((sum, entry) => sum + entry.stars, 0),
    [progress],
  );
  const currentStars = solved ? starsForMoves(moves, currentPuzzle.optimalMoves) : 0;

  // Compute valid highlighted lane cells for selected vehicle or active hint
  const selectedBounds = useMemo(
    () => (selectedId ? getSlideBounds(vehicles, selectedId) : { minDelta: 0, maxDelta: 0 }),
    [selectedId, vehicles],
  );

  const hintTargetCells = useMemo(() => {
    const set = new Set<string>();
    if (!hint) return set;
    const v = vehicles.find((item) => item.id === hint.vehicleId);
    if (!v) return set;
    for (let k = 0; k < v.length; k++) {
      const r = v.orientation === 'h' ? v.row : v.row + hint.delta + k;
      const c = v.orientation === 'h' ? v.col + hint.delta + k : v.col;
      set.add(`${r},${c}`);
    }
    return set;
  }, [hint, vehicles]);

  const selectedReachableCells = useMemo(() => {
    const set = new Set<string>();
    if (!selectedId) return set;
    const v = vehicles.find((item) => item.id === selectedId);
    if (!v) return set;
    for (let d = selectedBounds.minDelta; d <= selectedBounds.maxDelta; d++) {
      if (d === 0) continue;
      const r = v.orientation === 'h' ? v.row : (d < 0 ? v.row + d : v.row + v.length - 1 + d);
      const c = v.orientation === 'h' ? (d < 0 ? v.col + d : v.col + v.length - 1 + d) : v.col;
      set.add(`${r},${c}`);
    }
    return set;
  }, [selectedBounds.maxDelta, selectedBounds.minDelta, selectedId, vehicles]);

  return (
    <div className={styles.game}>
      <header className={styles.hud}>
        <div className={styles.stats}>
          <div>
            <span>PUZZLE</span>
            <strong>
              {levelIndex >= 0 ? `${currentPuzzle.id}/${RUSH_HOUR_LEVELS.length}` : 'RANDOM'}
            </strong>
          </div>
          <div><span>TIER</span><strong>{currentPuzzle.tier}</strong></div>
          <div><span>MOVES</span><strong>{moves} / {currentPuzzle.optimalMoves}</strong></div>
          <div><span>STARS</span><strong>{totalStars}/72</strong></div>
          <div><span>BEST</span><strong>{best}</strong></div>
        </div>

        <div className={styles.actions}>
          <button disabled={solved} onClick={showHint} title="Optimal shortest-path move (H)" type="button">HINT</button>
          <button disabled={history.length === 0 || solved} onClick={undo} title="Undo last move (Z)" type="button">UNDO</button>
          <button disabled={moves === 0} onClick={resetLevel} title="Restart puzzle (R)" type="button">RESET</button>
          <button onClick={() => setLevelsOpen(true)} title="Select puzzle (L)" type="button">LEVELS</button>
          <button onClick={loadRandomLevel} title="Generate fresh random puzzle" type="button">RANDOM</button>
          <button onClick={() => setMuted((v) => !v)} type="button">{muted ? 'SND:OFF' : 'SND:ON'}</button>
        </div>
      </header>

      <div className={styles.stage} ref={stageRef}>
        <div className={styles.boardWrap}>
          <div
            className={styles.board}
            data-rushhour-board="true"
            onPointerCancel={onBoardPointerCancel}
            onPointerDown={onBoardPointerDown}
            onPointerMove={onBoardPointerMove}
            onPointerUp={onBoardPointerUp}
            ref={boardRef}
            style={{
              width: `${metrics.boardPx}px`,
              height: `${metrics.boardPx}px`,
              padding: `${metrics.padPx}px`,
            }}
          >
            {/* Background 6x6 cells */}
            <div
              className={styles.gridBg}
              style={{
                gridTemplateColumns: `repeat(${GRID_SIZE}, ${metrics.cellPx}px)`,
                gridTemplateRows: `repeat(${GRID_SIZE}, ${metrics.cellPx}px)`,
                gap: `${metrics.gapPx}px`,
              }}
            >
              {Array.from({ length: GRID_SIZE * GRID_SIZE }, (_, idx) => {
                const r = Math.floor(idx / GRID_SIZE);
                const c = idx % GRID_SIZE;
                const key = `${r},${c}`;
                const isExitLane = r === EXIT_ROW;
                const isHintCell = hintTargetCells.has(key);
                const isLaneStep = selectedReachableCells.has(key);
                return (
                  <div
                    className={[
                      styles.cell,
                      isExitLane ? styles.exitLaneCell : '',
                      isLaneStep ? styles.reachableCell : '',
                      isHintCell ? styles.hintTargetCell : '',
                    ].join(' ')}
                    data-cell-col={c}
                    data-cell-row={r}
                    key={idx}
                  />
                );
              })}
            </div>

            {/* Exit gate notch on Row 2 right border */}
            <div
              aria-hidden="true"
              className={styles.exitGate}
              style={{
                top: `${metrics.padPx + EXIT_ROW * step}px`,
                height: `${metrics.cellPx}px`,
              }}
            >
              <span>EXIT</span>
            </div>

            {/* Vehicles layer */}
            <div
              className={styles.vehicleLayer}
              style={{
                top: `${metrics.padPx}px`,
                left: `${metrics.padPx}px`,
              }}
            >
              {vehicles.map((v) => {
                const isHorizontal = v.orientation === 'h';
                const w = isHorizontal ? v.length * metrics.cellPx + (v.length - 1) * metrics.gapPx : metrics.cellPx;
                const h = !isHorizontal ? v.length * metrics.cellPx + (v.length - 1) * metrics.gapPx : metrics.cellPx;
                const isDragging = drag?.vehicleId === v.id;
                const extraExitPx = solved && v.isTarget ? step * 1.45 : 0;
                const tx = v.col * step + (isDragging && isHorizontal ? drag.offsetPx : 0) + extraExitPx;
                const ty = v.row * step + (isDragging && !isHorizontal ? drag.offsetPx : 0);
                const isSelected = selectedId === v.id;
                const isHintSource = hint?.vehicleId === v.id;

                return (
                  <div
                    className={[
                      styles.vehicle,
                      isDragging ? styles.vehicleDragging : '',
                      isSelected ? styles.vehicleSelected : '',
                      isHintSource ? styles.vehicleHint : '',
                    ].join(' ')}
                    data-vehicle-id={v.id}
                    key={v.id}
                    style={{
                      width: `${w}px`,
                      height: `${h}px`,
                      transform: `translate3d(${tx}px, ${ty}px, 0)`,
                      zIndex: isDragging ? 10 : v.isTarget ? 5 : 3,
                    }}
                  >
                    <VehicleArt vehicle={v} width={w} height={h} />
                  </div>
                );
              })}
            </div>

            {solved && (
              <div className={styles.overlay} onPointerDown={(e) => e.stopPropagation()}>
                <span className={styles.overlayKicker}>
                  {levelIndex >= 0 ? `LEVEL ${currentPuzzle.id} CLEARED` : 'RANDOM PUZZLE CLEARED'}
                </span>
                <h2>{'★'.repeat(currentStars)}{'☆'.repeat(3 - currentStars)}</h2>
                <p>
                  Escaped in {moves} {moves === 1 ? 'move' : 'moves'} (Par {currentPuzzle.optimalMoves}).
                </p>
                <div className={styles.overlayBtns}>
                  <button onClick={resetLevel} type="button">REPLAY</button>
                  {levelIndex >= 0 && levelIndex + 1 < RUSH_HOUR_LEVELS.length ? (
                    <button className={styles.primaryBtn} onClick={() => loadLevel(levelIndex + 1)} type="button">
                      NEXT LEVEL →
                    </button>
                  ) : (
                    <button className={styles.primaryBtn} onClick={loadRandomLevel} type="button">
                      NEW RANDOM →
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className={`${styles.notice} ${hint ? styles.noticeHint : ''}`} role="status" aria-live="polite">
        {hint
          ? hint.reason
          : `${currentPuzzle.name} — Drag vehicles along their lanes to guide the Red Car to EXIT.`}
      </div>

      {levelsOpen && (
        <div className={styles.modalOverlay} onClick={() => setLevelsOpen(false)}>
          <div className={styles.modalCard} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Rush Hour Levels">
            <div className={styles.modalHead}>
              <h3>SELECT PUZZLE ({Object.keys(progress).length}/{RUSH_HOUR_LEVELS.length} CLEARED)</h3>
              <button onClick={() => setLevelsOpen(false)} type="button">CLOSE</button>
            </div>
            <div className={styles.levelGrid}>
              {RUSH_HOUR_LEVELS.map((lvl, idx) => {
                const entry = progress[lvl.id];
                const isCurrent = idx === levelIndex;
                return (
                  <button
                    className={`${styles.levelBtn} ${isCurrent ? styles.levelCurrent : ''} ${entry ? styles.levelDone : ''}`}
                    key={lvl.id}
                    onClick={() => loadLevel(idx)}
                    type="button"
                  >
                    <span className={styles.lvlNum}>#{lvl.id} · {lvl.tier}</span>
                    <strong className={styles.lvlName}>{lvl.name}</strong>
                    <span className={styles.lvlStars}>
                      {entry ? `${'★'.repeat(entry.stars)}${'☆'.repeat(3 - entry.stars)} · ${entry.bestMoves}/${lvl.optimalMoves}` : `PAR ${lvl.optimalMoves}`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default RushHour;
