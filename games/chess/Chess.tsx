import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ARCADE_PAUSE_EVENT } from '@/components/arcade/mobile';
import {
  chooseBestMove,
  getHintMove,
  type Difficulty,
} from './ai';
import {
  applyMove,
  createInitialGame,
  generateLegalMoves,
  inCheck,
  isValidSavedState,
  oppositeColor,
  PIECE_VALUES,
  replayFromMoves,
  resignGame,
  squareCol,
  squareRow,
  squareToAlgebraic,
  timeoutGame,
  type Color,
  type GameState,
  type Move,
  type Piece,
  type PieceType,
  type PromotionType,
} from './logic';
import styles from './Chess.module.css';

type PlayMode = 'cpu' | 'local';
type TimeControl = 'untimed' | 'blitz5' | 'rapid10';

interface ChessSettings {
  mode: PlayMode;
  difficulty: Difficulty;
  playerColor: Color;
  timeControl: TimeControl;
  autoFlipLocal: boolean;
}

interface ChessStats {
  rating: number;
  games: number;
  wins: number;
  draws: number;
  losses: number;
}

interface SavedChess {
  version: number;
  game: GameState;
  settings: ChessSettings;
  clocks: { w: number; b: number };
  stats: ChessStats;
}

interface DragState {
  from: number;
  piece: Piece;
  x: number;
  y: number;
  hoverSq: number | null;
  isTouch: boolean;
}

interface PointerDraft {
  pointerId: number;
  pointerType: string;
  from: number;
  startX: number;
  startY: number;
  moved: boolean;
}

interface HintHighlight {
  from: number;
  to: number;
  label: string;
}

const SAVE_KEY = 'arcade-chess-save-v1';
const SAVE_VERSION = 1;
const BEST_KEY = 'arcade-best-chess';

const DEFAULT_SETTINGS: ChessSettings = {
  mode: 'cpu',
  difficulty: 'club',
  playerColor: 'w',
  timeControl: 'untimed',
  autoFlipLocal: false,
};

const DEFAULT_STATS: ChessStats = {
  rating: 1200,
  games: 0,
  wins: 0,
  draws: 0,
  losses: 0,
};

const CLOCK_SECONDS: Record<TimeControl, number> = {
  untimed: 0,
  blitz5: 300,
  rapid10: 600,
};

const PIECE_SORT_ORDER: Record<PieceType, number> = {
  q: 0,
  r: 1,
  b: 2,
  n: 3,
  p: 4,
  k: 5,
};

const PieceSvg = ({ color, type, size }: { color: Color; type: PieceType; size: number }) => {
  const isWhite = color === 'w';
  const fill = isWhite ? '#fbf4e2' : '#222a34';
  const stroke = isWhite ? '#1a2029' : '#0b0e13';
  const detail = isWhite ? '#2c3542' : '#d2dbe6';

  return (
    <svg width={size} height={size} viewBox="0 0 45 45" aria-hidden="true">
      {type === 'p' && (
        <path
          d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38-1.95 1.12-3.28 3.21-3.28 5.62 0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      )}

      {type === 'r' && (
        <g fill={fill} stroke={stroke} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5" />
          <path d="M34 14l-3 3H14l-3-3" />
          <path d="M31 17v12.5H14V17" />
          <path d="M31 29.5l1.5 2.5h-20l1.5-2.5" />
          {!isWhite && (
            <>
              <path d="M14 17h17" stroke={detail} strokeWidth="1.1" />
              <path d="M14 29.5h17" stroke={detail} strokeWidth="1.1" />
              <path d="M12.5 32h20" stroke={detail} strokeWidth="1.1" />
            </>
          )}
        </g>
      )}

      {type === 'n' && (
        <g fill={fill} stroke={stroke} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" />
          <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" />
          <circle cx="15" cy="15.5" r="0.9" fill={detail} stroke="none" />
          <path d="M9.5 25.5a0.6 0.6 0 1 1-1.2 0 0.6 0.6 0 1 1 1.2 0z" fill={detail} stroke="none" />
          {!isWhite && (
            <path d="M24.55 10.4 24.1 11.85 24.6 12c3.15 1 5.65 2.49 7.9 6.75S35.75 29.06 35.25 38l-.05.5h2.25l.05-.5c.5-10.06-.88-16.85-3.25-21.34-2.37-4.49-5.79-6.64-9.19-7.16l-.51.9z" fill={detail} stroke="none" opacity="0.65" />
          )}
        </g>
      )}

      {type === 'b' && (
        <g fill={fill} stroke={stroke} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z" />
          <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z" />
          <circle cx="22.5" cy="8" r="2.4" />
          <path d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5" stroke={detail} strokeWidth="1.4" fill="none" />
        </g>
      )}

      {type === 'q' && (
        <g fill={fill} stroke={stroke} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="6" cy="12" r="2.2" />
          <circle cx="14" cy="9" r="2.2" />
          <circle cx="22.5" cy="8" r="2.2" />
          <circle cx="31" cy="9" r="2.2" />
          <circle cx="39" cy="12" r="2.2" />
          <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z" />
          <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" />
          <path d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0" stroke={detail} strokeWidth="1.2" fill="none" />
        </g>
      )}

      {type === 'k' && (
        <g fill={fill} stroke={stroke} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22.5 11.63V6M20 8h5" fill="none" />
          <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" />
          <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" />
          <path d="M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0" stroke={detail} strokeWidth="1.2" fill="none" />
        </g>
      )}
    </svg>
  );
};

const formatClock = (seconds: number): string => {
  const safe = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

const readBest = (): number => {
  if (typeof window === 'undefined') return 0;
  try {
    return Number(window.localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
};

const loadSavedChess = (): SavedChess | null => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Partial<SavedChess>;
    if (saved.version !== SAVE_VERSION || !isValidSavedState(saved.game) || !saved.settings) {
      return null;
    }
    return {
      version: SAVE_VERSION,
      game: saved.game,
      settings: { ...DEFAULT_SETTINGS, ...saved.settings },
      clocks: saved.clocks && typeof saved.clocks.w === 'number' && typeof saved.clocks.b === 'number'
        ? saved.clocks
        : { w: CLOCK_SECONDS[saved.settings.timeControl ?? 'untimed'], b: CLOCK_SECONDS[saved.settings.timeControl ?? 'untimed'] },
      stats: saved.stats ? { ...DEFAULT_STATS, ...saved.stats } : { ...DEFAULT_STATS },
    };
  } catch {
    return null;
  }
};

const describeEndReason = (game: GameState): string => {
  if (game.status === 'playing') return '';
  if (game.status === 'won') {
    const who = game.winner === 'w' ? 'WHITE WINS' : 'BLACK WINS';
    if (game.endReason === 'checkmate') return `${who} BY CHECKMATE`;
    if (game.endReason === 'timeout') return `${who} ON TIME`;
    if (game.endReason === 'resign') return `${who} BY RESIGNATION`;
    return who;
  }
  if (game.endReason === 'stalemate') return 'DRAW · STALEMATE';
  if (game.endReason === 'insufficient') return 'DRAW · INSUFFICIENT MATERIAL';
  if (game.endReason === 'threefold') return 'DRAW · THREEFOLD REPETITION';
  if (game.endReason === 'fifty-move') return 'DRAW · 50-MOVE RULE';
  return 'DRAW';
};

const Chess = () => {
  const [boot] = useState(() => loadSavedChess());
  const [game, setGame] = useState<GameState>(() => boot?.game ?? createInitialGame());
  const [settings, setSettings] = useState<ChessSettings>(() => boot?.settings ?? DEFAULT_SETTINGS);
  const [clocks, setClocks] = useState<{ w: number; b: number }>(() => boot?.clocks ?? { w: 0, b: 0 });
  const [stats, setStats] = useState<ChessStats>(() => boot?.stats ?? DEFAULT_STATS);
  const [best, setBest] = useState<number>(() => readBest());
  const [flipped, setFlipped] = useState<boolean>(() => (boot?.settings.mode === 'cpu' && boot.settings.playerColor === 'b'));
  const [selectedSq, setSelectedSq] = useState<number | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{ from: number; to: number } | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [hint, setHint] = useState<HintHighlight | null>(null);
  const [paused, setPaused] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [boardSize, setBoardSize] = useState(448);

  const stageRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const pointerRef = useRef<PointerDraft | null>(null);
  const gameRef = useRef(game);
  const settingsRef = useRef(settings);
  const statsRef = useRef(stats);
  const bestRef = useRef(best);
  const mutedRef = useRef(muted);
  const pausedRef = useRef(paused);
  const audioRef = useRef<AudioContext | null>(null);

  useEffect(() => { gameRef.current = game; }, [game]);
  useEffect(() => { settingsRef.current = settings; }, [settings]);
  useEffect(() => { statsRef.current = stats; }, [stats]);
  useEffect(() => { mutedRef.current = muted; }, [muted]);
  useEffect(() => { pausedRef.current = paused; }, [paused]);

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

  const playSoundForState = useCallback((next: GameState, move?: Move) => {
    if (next.status === 'won') {
      playTone(460, 740, 0.22, 'triangle', 0.05);
      return;
    }
    if (next.status === 'draw') {
      playTone(340, 340, 0.16, 'sine', 0.04);
      return;
    }
    if (inCheck(next.board, next.turn)) {
      playTone(540, 690, 0.12, 'triangle', 0.045);
      return;
    }
    if (move?.captured) {
      playTone(250, 170, 0.08, 'triangle', 0.04);
    } else if (move?.isCastle) {
      playTone(320, 460, 0.1, 'sine', 0.035);
    } else {
      playTone(280, 360, 0.055, 'sine', 0.03);
    }
  }, [playTone]);

  const recordFinishedGame = useCallback((finished: GameState) => {
    if (finished.status === 'playing') return;
    const cfg = settingsRef.current;
    if (cfg.mode !== 'cpu') return;

    const prev = statsRef.current;
    const won = finished.status === 'won' && finished.winner === cfg.playerColor;
    const drew = finished.status === 'draw';
    const delta = won
      ? (cfg.difficulty === 'master' ? 60 : cfg.difficulty === 'club' ? 40 : 25)
      : drew
        ? 5
        : -15;
    const nextRating = Math.max(800, prev.rating + delta);
    const nextStats: ChessStats = {
      rating: nextRating,
      games: prev.games + 1,
      wins: prev.wins + (won ? 1 : 0),
      draws: prev.draws + (drew ? 1 : 0),
      losses: prev.losses + (!won && !drew ? 1 : 0),
    };
    statsRef.current = nextStats;
    setStats(nextStats);

    if (nextRating > bestRef.current) {
      bestRef.current = nextRating;
      setBest(nextRating);
      try {
        window.localStorage.setItem(BEST_KEY, String(nextRating));
      } catch {
        // Continue if storage is unavailable.
      }
    }
  }, []);

  const commitMove = useCallback((move: Move): boolean => {
    const current = gameRef.current;
    const next = applyMove(current, move);
    if (!next) return false;

    gameRef.current = next;
    setGame(next);
    setSelectedSq(null);
    setPendingPromo(null);
    setDrag(null);
    setHint(null);
    playSoundForState(next, move);
    if (settingsRef.current.mode === 'local' && settingsRef.current.autoFlipLocal && next.status === 'playing') {
      setFlipped(next.turn === 'b');
    }
    if (next.status !== 'playing') {
      recordFinishedGame(next);
    }
    return true;
  }, [playSoundForState, recordFinishedGame]);

  // Save to localStorage
  useEffect(() => {
    try {
      const payload: SavedChess = { version: SAVE_VERSION, game, settings, clocks, stats };
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage errors.
    }
  }, [clocks, game, settings, stats]);

  // Responsive integer multiple-of-8 board size before first paint
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const measure = () => {
      const w = Math.max(220, stage.clientWidth - 4);
      const h = Math.max(200, stage.clientHeight - 96);
      const raw = Math.min(w, h, 592);
      const snapped = Math.max(200, Math.floor(raw / 8) * 8);
      setBoardSize((prev) => (prev === snapped ? prev : snapped));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  // CPU Turn trigger
  const isHumanTurn = settings.mode === 'local' || game.turn === settings.playerColor;
  const thinking = settings.mode === 'cpu' && game.status === 'playing' && game.turn !== settings.playerColor && !paused && !setupOpen;

  useEffect(() => {
    if (!thinking) return;

    const timer = window.setTimeout(() => {
      const current = gameRef.current;
      if (current.status === 'playing' && !pausedRef.current) {
        const aiMove = chooseBestMove(current, settingsRef.current.difficulty);
        if (aiMove) commitMove(aiMove);
      }
    }, 220);

    return () => {
      window.clearTimeout(timer);
    };
  }, [commitMove, thinking]);

  // Chess clocks
  useEffect(() => {
    if (settings.timeControl === 'untimed' || game.status !== 'playing' || paused || setupOpen) return;
    if (game.history.length === 0) return; // Clock begins ticking after White's first move
    const timer = window.setInterval(() => {
      const turn = gameRef.current.turn;
      setClocks((prev) => {
        const remaining = Math.max(0, prev[turn] - 1);
        const nextClocks = { ...prev, [turn]: remaining };
        if (remaining === 0 && gameRef.current.status === 'playing') {
          const flagged = timeoutGame(gameRef.current, turn);
          gameRef.current = flagged;
          setGame(flagged);
          recordFinishedGame(flagged);
        }
        return nextClocks;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [game.history.length, game.status, paused, recordFinishedGame, settings.timeControl, setupOpen]);

  // Pause on tab hidden & ARCADE_PAUSE_EVENT when clock is running
  useEffect(() => {
    const pauseIfTimed = () => {
      if (settingsRef.current.timeControl !== 'untimed' && gameRef.current.status === 'playing') {
        setPaused(true);
      }
    };
    const onVisibility = () => {
      if (document.hidden) pauseIfTimed();
    };
    window.addEventListener(ARCADE_PAUSE_EVENT, pauseIfTimed);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener(ARCADE_PAUSE_EVENT, pauseIfTimed);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const startNewGame = useCallback((overrideSettings?: ChessSettings) => {
    const cfg = overrideSettings ?? settingsRef.current;
    const fresh = createInitialGame();
    const initialSec = CLOCK_SECONDS[cfg.timeControl];
    gameRef.current = fresh;
    setGame(fresh);
    setSettings(cfg);
    setClocks({ w: initialSec, b: initialSec });
    setSelectedSq(null);
    setPendingPromo(null);
    setDrag(null);
    setHint(null);
    setPaused(false);
    setSetupOpen(false);
    setFlipped(cfg.mode === 'cpu' && cfg.playerColor === 'b');
  }, []);

  const undoMove = useCallback(() => {
    const current = gameRef.current;
    if (current.history.length === 0 || thinking) return;

    const cfg = settingsRef.current;
    let popCount = 1;
    if (cfg.mode === 'cpu' && current.history.length >= 2 && current.turn === cfg.playerColor) {
      popCount = 2;
    } else if (cfg.mode === 'cpu' && current.status !== 'playing' && current.turn === cfg.playerColor && current.history.length >= 2) {
      popCount = 2;
    }

    const keptMoves = current.history.slice(0, Math.max(0, current.history.length - popCount)).map((r) => r.move);
    const restored = replayFromMoves(keptMoves);
    if (!restored) return;

    gameRef.current = restored;
    setGame(restored);
    setSelectedSq(null);
    setPendingPromo(null);
    setDrag(null);
    setHint(null);
    if (cfg.mode === 'local' && cfg.autoFlipLocal) {
      setFlipped(restored.turn === 'b');
    }
  }, [thinking]);

  const showHint = useCallback(() => {
    const current = gameRef.current;
    if (current.status !== 'playing' || paused || !isHumanTurn) return;
    const suggestion = getHintMove(current);
    if (!suggestion) return;
    const nextSim = applyMove(current, suggestion.move);
    const san = nextSim?.history[nextSim.history.length - 1]?.san ?? squareToAlgebraic(suggestion.move.to);
    setHint({
      from: suggestion.move.from,
      to: suggestion.move.to,
      label: `Suggested: ${san}`,
    });
    setSelectedSq(suggestion.move.from);
  }, [isHumanTurn, paused]);

  const legalMoves = useMemo(() => generateLegalMoves(game), [game]);

  const movesFromSquare = useCallback(
    (fromSq: number) => legalMoves.filter((m) => m.from === fromSq),
    [legalMoves],
  );

  const selectedTargets = useMemo(() => {
    if (selectedSq === null) return new Map<number, Move[]>();
    const map = new Map<number, Move[]>();
    for (const m of legalMoves) {
      if (m.from !== selectedSq) continue;
      const list = map.get(m.to) ?? [];
      list.push(m);
      map.set(m.to, list);
    }
    return map;
  }, [legalMoves, selectedSq]);

  const tryMoveSquares = useCallback((from: number, to: number): boolean => {
    const matching = legalMoves.filter((m) => m.from === from && m.to === to);
    if (matching.length === 0) return false;
    if (matching.length > 1 && matching.some((m) => Boolean(m.promotion))) {
      setPendingPromo({ from, to });
      setDrag(null);
      return true;
    }
    return commitMove(matching[0]);
  }, [commitMove, legalMoves]);

  const squareFromClientPoint = (clientX: number, clientY: number): number | null => {
    const boardEl = boardRef.current;
    if (!boardEl) return null;
    const rect = boardEl.getBoundingClientRect();
    if (clientX < rect.left || clientX >= rect.right || clientY < rect.top || clientY >= rect.bottom) {
      return null;
    }
    const visualCol = Math.min(7, Math.max(0, Math.floor(((clientX - rect.left) / rect.width) * 8)));
    const visualRow = Math.min(7, Math.max(0, Math.floor(((clientY - rect.top) / rect.height) * 8)));
    const row = flipped ? 7 - visualRow : visualRow;
    const col = flipped ? 7 - visualCol : visualCol;
    return (row << 3) | col;
  };

  const onBoardPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (gameRef.current.status !== 'playing' || paused || !isHumanTurn || pendingPromo || event.button !== 0) return;
    ensureAudio();
    const sq = squareFromClientPoint(event.clientX, event.clientY);
    if (sq === null) return;

    const current = gameRef.current;
    const piece = current.board[sq];
    const canPickPiece = Boolean(piece && piece.color === current.turn && movesFromSquare(sq).length > 0);
    const selectedCanMoveHere = selectedSq !== null && selectedTargets.has(sq);

    pointerRef.current = {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      from: !selectedCanMoveHere && canPickPiece ? sq : -1,
      startX: event.clientX,
      startY: event.clientY,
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
    if (!draft.moved && Math.hypot(event.clientX - draft.startX, event.clientY - draft.startY) < 6) return;
    draft.moved = true;
    if (draft.from < 0) return;

    const piece = gameRef.current.board[draft.from];
    if (!piece) return;
    if (selectedSq !== draft.from) setSelectedSq(draft.from);
    const hoverSq = squareFromClientPoint(event.clientX, event.clientY);
    setDrag({
      from: draft.from,
      piece,
      x: event.clientX,
      y: event.clientY,
      hoverSq,
      isTouch: draft.pointerType === 'touch',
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

    const targetSq = squareFromClientPoint(event.clientX, event.clientY);
    if (draft.moved) {
      setDrag(null);
      if (draft.from >= 0 && targetSq !== null && targetSq !== draft.from) {
        tryMoveSquares(draft.from, targetSq);
      }
      return;
    }

    if (targetSq === null) return;
    if (selectedSq !== null) {
      if (targetSq === selectedSq) {
        setSelectedSq(null);
        return;
      }
      if (tryMoveSquares(selectedSq, targetSq)) return;
    }

    const clickedPiece = gameRef.current.board[targetSq];
    if (clickedPiece && clickedPiece.color === gameRef.current.turn) {
      setSelectedSq(targetSq);
      setHint(null);
    } else {
      setSelectedSq(null);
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
      if (pendingPromo) {
        const map: Record<string, PromotionType> = { '1': 'q', q: 'q', '2': 'r', r: 'r', '3': 'b', b: 'b', '4': 'n', n: 'n' };
        if (map[key]) {
          event.preventDefault();
          commitMove({ from: pendingPromo.from, to: pendingPromo.to, piece: 'p', promotion: map[key] });
        } else if (key === 'escape') {
          event.preventDefault();
          setPendingPromo(null);
        }
        return;
      }
      if (key === 'z') {
        event.preventDefault();
        undoMove();
      } else if (key === 'h') {
        event.preventDefault();
        showHint();
      } else if (key === 'f') {
        event.preventDefault();
        setFlipped((v) => !v);
      } else if (key === 'n') {
        event.preventDefault();
        startNewGame();
      } else if (key === 'p' && settingsRef.current.timeControl !== 'untimed') {
        event.preventDefault();
        setPaused((v) => !v);
      } else if (key === 'escape') {
        if (setupOpen) setSetupOpen(false);
        else if (hint) setHint(null);
        else if (selectedSq !== null) setSelectedSq(null);
        else if (paused) setPaused(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commitMove, hint, paused, pendingPromo, selectedSq, setupOpen, showHint, startNewGame, undoMove]);

  const sqSize = Math.floor(boardSize / 8);
  const pieceSize = Math.max(20, Math.round(sqSize * 0.8));
  const checkColor = game.status === 'playing' && inCheck(game.board, game.turn) ? game.turn : null;

  const whiteMat = game.capturedByWhite.reduce((sum, p) => sum + PIECE_VALUES[p], 0);
  const blackMat = game.capturedByBlack.reduce((sum, p) => sum + PIECE_VALUES[p], 0);
  const topColor: Color = flipped ? 'w' : 'b';
  const bottomColor: Color = flipped ? 'b' : 'w';

  const renderPlayerStrip = (color: Color) => {
    const captured = color === 'w'
      ? [...game.capturedByWhite].sort((a, b) => PIECE_SORT_ORDER[a] - PIECE_SORT_ORDER[b])
      : [...game.capturedByBlack].sort((a, b) => PIECE_SORT_ORDER[a] - PIECE_SORT_ORDER[b]);
    const matLead = color === 'w' ? whiteMat - blackMat : blackMat - whiteMat;
    const isTurn = game.status === 'playing' && game.turn === color;
    const label = settings.mode === 'cpu'
      ? (color === settings.playerColor ? `YOU · ${color === 'w' ? 'WHITE' : 'BLACK'}` : `CPU (${settings.difficulty.toUpperCase()})`)
      : (color === 'w' ? 'PLAYER 1 · WHITE' : 'PLAYER 2 · BLACK');

    return (
      <div className={`${styles.playerBar} ${isTurn ? styles.playerBarActive : ''}`}>
        <div className={styles.playerIdentity}>
          <span className={`${styles.colorDot} ${color === 'w' ? styles.dotWhite : styles.dotBlack}`} />
          <strong>{label}</strong>
          {isTurn && settings.mode === 'cpu' && thinking && color !== settings.playerColor && (
            <span className={styles.thinkingTag}>THINKING…</span>
          )}
        </div>
        <div className={styles.capturedRow}>
          {captured.map((type, idx) => (
            <PieceSvg key={`${type}-${idx}`} color={oppositeColor(color)} type={type} size={16} />
          ))}
          {matLead > 0 && <span className={styles.matLead}>+{matLead}</span>}
        </div>
        {settings.timeControl !== 'untimed' && (
          <div className={`${styles.clock} ${isTurn ? styles.clockActive : ''} ${clocks[color] <= 30 ? styles.clockLow : ''}`}>
            {formatClock(clocks[color])}
          </div>
        )}
      </div>
    );
  };

  // Pair up moves for algebraic move list display: 1. e4 e5
  const moveRows = useMemo(() => {
    const rows: { num: number; w?: string; b?: string }[] = [];
    for (let i = 0; i < game.history.length; i += 2) {
      rows.push({
        num: Math.floor(i / 2) + 1,
        w: game.history[i]?.san,
        b: game.history[i + 1]?.san,
      });
    }
    return rows;
  }, [game.history]);

  const statusText = useMemo(() => {
    if (game.status !== 'playing') return describeEndReason(game);
    if (hint) return hint.label;
    if (checkColor) return `${checkColor === 'w' ? 'WHITE' : 'BLACK'} IS IN CHECK!`;
    if (settings.mode === 'cpu' && thinking) return 'CPU IS CALCULATING…';
    return `${game.turn === 'w' ? 'WHITE' : 'BLACK'} TO MOVE`;
  }, [checkColor, game, hint, settings.mode, thinking]);

  const visualSquares = useMemo(() => {
    const out: number[] = [];
    for (let vr = 0; vr < 8; vr++) {
      for (let vc = 0; vc < 8; vc++) {
        const r = flipped ? 7 - vr : vr;
        const c = flipped ? 7 - vc : vc;
        out.push((r << 3) | c);
      }
    }
    return out;
  }, [flipped]);

  return (
    <div className={styles.game} style={{ '--board-size': `${boardSize}px` } as React.CSSProperties}>
      <header className={styles.hud}>
        <div className={styles.stats}>
          <div><span>MODE</span><strong>{settings.mode === 'cpu' ? `CPU · ${settings.difficulty.toUpperCase()}` : '2P LOCAL'}</strong></div>
          <div><span>RATING</span><strong>{stats.rating}</strong></div>
          <div><span>BEST</span><strong>{best || stats.rating}</strong></div>
          <div><span>W/D/L</span><strong>{stats.wins}/{stats.draws}/{stats.losses}</strong></div>
        </div>

        <div className={styles.actions}>
          <button disabled={game.status !== 'playing' || !isHumanTurn || paused} onClick={showHint} title="Suggest best move (H)" type="button">HINT</button>
          <button disabled={game.history.length === 0 || thinking} onClick={undoMove} title="Undo move (Z)" type="button">UNDO</button>
          <button onClick={() => setFlipped((v) => !v)} title="Flip board (F)" type="button">FLIP</button>
          <button onClick={() => setSetupOpen(true)} type="button">SETUP</button>
          <button onClick={() => startNewGame()} type="button">NEW</button>
          <button onClick={() => setMuted((m) => !m)} type="button">{muted ? 'SND:OFF' : 'SND:ON'}</button>
        </div>
      </header>

      <div className={styles.workspace}>
        <div className={styles.boardColumn}>
          <div className={styles.boardStage} ref={stageRef}>
            <div className={styles.boardFrame} style={{ width: `${boardSize}px` }}>
              {renderPlayerStrip(topColor)}

              <div
                className={styles.board}
                data-chess-board="true"
                onPointerCancel={onBoardPointerCancel}
                onPointerDown={onBoardPointerDown}
                onPointerMove={onBoardPointerMove}
                onPointerUp={onBoardPointerUp}
                ref={boardRef}
                style={{ width: `${boardSize}px`, height: `${boardSize}px` }}
              >
              {visualSquares.map((sq, visualIndex) => {
                const vr = Math.floor(visualIndex / 8);
                const vc = visualIndex % 8;
                const r = squareRow(sq);
                const c = squareCol(sq);
                const isLight = ((r + c) & 1) === 0;
                const piece = game.board[sq];
                const isSelected = selectedSq === sq;
                const isLast = game.lastMove && (game.lastMove.from === sq || game.lastMove.to === sq);
                const isTarget = selectedTargets.has(sq);
                const isDragHover = drag?.hoverSq === sq && selectedTargets.has(sq);
                const isKingInCheck = checkColor !== null && piece?.color === checkColor && piece.type === 'k';
                const isHintFrom = hint?.from === sq;
                const isHintTo = hint?.to === sq;
                const isHiddenByDrag = drag?.from === sq;

                return (
                  <div
                    className={[
                      styles.square,
                      isLight ? styles.sqLight : styles.sqDark,
                      isLast ? styles.sqLast : '',
                      isSelected ? styles.sqSelected : '',
                      isDragHover ? styles.sqDragHover : '',
                      isKingInCheck ? styles.sqCheck : '',
                      isHintFrom ? styles.sqHintFrom : '',
                      isHintTo ? styles.sqHintTo : '',
                    ].join(' ')}
                    data-square={squareToAlgebraic(sq)}
                    key={sq}
                  >
                    {vc === 0 && (
                      <span className={`${styles.coordRank} ${isLight ? styles.coordOnLight : styles.coordOnDark}`}>
                        {8 - r}
                      </span>
                    )}
                    {vr === 7 && (
                      <span className={`${styles.coordFile} ${isLight ? styles.coordOnLight : styles.coordOnDark}`}>
                        {String.fromCharCode(97 + c)}
                      </span>
                    )}

                    {piece && !isHiddenByDrag && (
                      <div className={styles.pieceWrap}>
                        <PieceSvg color={piece.color} type={piece.type} size={pieceSize} />
                      </div>
                    )}

                    {isTarget && !piece && <span className={styles.legalDot} />}
                    {isTarget && piece && <span className={styles.legalRing} />}
                  </div>
                );
              })}

              {pendingPromo && (
                <div className={styles.boardModal} onPointerDown={(e) => e.stopPropagation()}>
                  <div className={styles.promoCard}>
                    <span className={styles.promoTitle}>PROMOTE PAWN</span>
                    <div className={styles.promoChoices}>
                      {(['q', 'r', 'b', 'n'] as PromotionType[]).map((promo) => (
                        <button
                          key={promo}
                          onClick={() => commitMove({
                            from: pendingPromo.from,
                            to: pendingPromo.to,
                            piece: 'p',
                            promotion: promo,
                          })}
                          type="button"
                        >
                          <PieceSvg color={game.turn} type={promo} size={42} />
                          <span>{promo.toUpperCase()}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {paused && game.status === 'playing' && (
                <div className={styles.boardModal}>
                  <div className={styles.endCard}>
                    <span className={styles.endKicker}>CLOCK PAUSED</span>
                    <h3>GAME PAUSED</h3>
                    <button onClick={() => setPaused(false)} type="button">RESUME</button>
                  </div>
                </div>
              )}

              {game.status !== 'playing' && (
                <div className={styles.boardModal}>
                  <div className={styles.endCard}>
                    <span className={styles.endKicker}>{game.status === 'won' ? 'GAME OVER' : 'DRAWN GAME'}</span>
                    <h3>{describeEndReason(game)}</h3>
                    <p>{game.history.length} half-moves · {settings.mode === 'cpu' ? `Rating ${stats.rating}` : 'Pass & Play'}</p>
                    <div className={styles.endActions}>
                      <button onClick={() => startNewGame()} type="button">PLAY AGAIN</button>
                      <button className={styles.ghostBtn} onClick={() => setSetupOpen(true)} type="button">CHANGE SETUP</button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {renderPlayerStrip(bottomColor)}
          </div>

          {drag && (
            <div
              className={styles.dragPiece}
              style={{
                left: `${drag.x}px`,
                top: `${drag.y - (drag.isTouch ? 24 : 0)}px`,
              }}
            >
              <PieceSvg color={drag.piece.color} type={drag.piece.type} size={Math.round(pieceSize * 1.12)} />
            </div>
          )}
        </div>
      </div>

        <aside className={styles.sidePanel}>
          <div className={`${styles.statusBox} ${checkColor ? styles.statusCheck : ''} ${hint ? styles.statusHint : ''}`} role="status" aria-live="polite">
            {statusText}
          </div>

          <div className={styles.movesPanel}>
            <div className={styles.movesHeader}>
              <span>MOVES</span>
              <span>{game.history.length} PLY</span>
            </div>
            <div className={styles.movesList}>
              {moveRows.length === 0 ? (
                <div className={styles.movesEmpty}>Tap or drag a piece to start playing.</div>
              ) : (
                moveRows.map((row) => (
                  <div className={styles.moveRow} key={row.num}>
                    <span className={styles.moveNum}>{row.num}.</span>
                    <span className={styles.moveSan}>{row.w ?? ''}</span>
                    <span className={styles.moveSan}>{row.b ?? ''}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className={styles.sideActions}>
            <button
              disabled={game.status !== 'playing' || !isHumanTurn}
              onClick={() => {
                const resigned = resignGame(game, game.turn);
                gameRef.current = resigned;
                setGame(resigned);
                recordFinishedGame(resigned);
              }}
              type="button"
            >
              RESIGN
            </button>
            {settings.timeControl !== 'untimed' && (
              <button disabled={game.status !== 'playing'} onClick={() => setPaused((v) => !v)} type="button">
                {paused ? 'RESUME' : 'PAUSE'}
              </button>
            )}
          </div>
        </aside>
      </div>

      {setupOpen && (
        <div className={styles.setupOverlay} onClick={() => setSetupOpen(false)}>
          <div className={styles.setupCard} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Chess Setup">
            <div className={styles.setupHead}>
              <h3>NEW MATCH SETUP</h3>
              <button onClick={() => setSetupOpen(false)} type="button">CLOSE</button>
            </div>

            <div className={styles.setupGroup}>
              <span>OPPONENT</span>
              <div className={styles.choiceRow}>
                <button
                  className={settings.mode === 'cpu' ? styles.choiceActive : ''}
                  onClick={() => setSettings((s) => ({ ...s, mode: 'cpu' }))}
                  type="button"
                >
                  VS CPU
                </button>
                <button
                  className={settings.mode === 'local' ? styles.choiceActive : ''}
                  onClick={() => setSettings((s) => ({ ...s, mode: 'local' }))}
                  type="button"
                >
                  2P PASS &amp; PLAY
                </button>
              </div>
            </div>

            {settings.mode === 'cpu' ? (
              <>
                <div className={styles.setupGroup}>
                  <span>CPU STRENGTH</span>
                  <div className={styles.choiceRow}>
                    {(['casual', 'club', 'master'] as Difficulty[]).map((diff) => (
                      <button
                        className={settings.difficulty === diff ? styles.choiceActive : ''}
                        key={diff}
                        onClick={() => setSettings((s) => ({ ...s, difficulty: diff }))}
                        type="button"
                      >
                        {diff.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>
                <div className={styles.setupGroup}>
                  <span>PLAY AS</span>
                  <div className={styles.choiceRow}>
                    <button
                      className={settings.playerColor === 'w' ? styles.choiceActive : ''}
                      onClick={() => setSettings((s) => ({ ...s, playerColor: 'w' }))}
                      type="button"
                    >
                      WHITE
                    </button>
                    <button
                      className={settings.playerColor === 'b' ? styles.choiceActive : ''}
                      onClick={() => setSettings((s) => ({ ...s, playerColor: 'b' }))}
                      type="button"
                    >
                      BLACK
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className={styles.setupGroup}>
                <span>BOARD ROTATION</span>
                <div className={styles.choiceRow}>
                  <button
                    className={!settings.autoFlipLocal ? styles.choiceActive : ''}
                    onClick={() => setSettings((s) => ({ ...s, autoFlipLocal: false }))}
                    type="button"
                  >
                    STATIC
                  </button>
                  <button
                    className={settings.autoFlipLocal ? styles.choiceActive : ''}
                    onClick={() => setSettings((s) => ({ ...s, autoFlipLocal: true }))}
                    type="button"
                  >
                    AUTO-FLIP EACH TURN
                  </button>
                </div>
              </div>
            )}

            <div className={styles.setupGroup}>
              <span>CLOCK</span>
              <div className={styles.choiceRow}>
                <button
                  className={settings.timeControl === 'untimed' ? styles.choiceActive : ''}
                  onClick={() => setSettings((s) => ({ ...s, timeControl: 'untimed' }))}
                  type="button"
                >
                  UNTIMED
                </button>
                <button
                  className={settings.timeControl === 'blitz5' ? styles.choiceActive : ''}
                  onClick={() => setSettings((s) => ({ ...s, timeControl: 'blitz5' }))}
                  type="button"
                >
                  5+0 BLITZ
                </button>
                <button
                  className={settings.timeControl === 'rapid10' ? styles.choiceActive : ''}
                  onClick={() => setSettings((s) => ({ ...s, timeControl: 'rapid10' }))}
                  type="button"
                >
                  10+0 RAPID
                </button>
              </div>
            </div>

            <button className={styles.startMatchBtn} onClick={() => startNewGame(settings)} type="button">
              START NEW MATCH
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default Chess;
