import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  applyMove,
  cloneGame,
  createInitialGame,
  findBestMove,
  isValidSavedState,
  type Direction,
  type GameState,
  type GridSize,
  type HintSuggestion,
  type Tile,
} from './logic';
import styles from './Game2048.module.css';

interface Saved2048 {
  version: number;
  game: GameState;
  history: GameState[];
}

interface BoardMetrics {
  boardPx: number;
  cellPx: number;
  gapPx: number;
  padPx: number;
}

const SAVE_KEY = 'arcade-2048-save-v1';
const SAVE_VERSION = 1;
const BEST_KEY = 'arcade-best-2048';
const MAX_HISTORY = 50;

const bestKeyForSize = (size: GridSize) => (size === 4 ? BEST_KEY : `${BEST_KEY}-${size}`);

const readBest = (size: GridSize): number => {
  if (typeof window === 'undefined') return 0;
  try {
    return Number(window.localStorage.getItem(bestKeyForSize(size))) || 0;
  } catch {
    return 0;
  }
};

const loadSaved2048 = (): Saved2048 | null => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Partial<Saved2048>;
    if (saved.version !== SAVE_VERSION || !isValidSavedState(saved.game)) return null;
    const history = Array.isArray(saved.history)
      ? saved.history.filter(isValidSavedState).slice(-MAX_HISTORY)
      : [];
    return {
      version: SAVE_VERSION,
      game: saved.game,
      history,
    };
  } catch {
    return null;
  }
};

const tileTierClass = (value: number): string => {
  if (value <= 2048) return styles[`tile${value}`] ?? styles.tileSuper;
  return styles.tileSuper;
};

const tileFontSize = (value: number, cellPx: number): number => {
  const digits = String(value).length;
  if (digits <= 2) return Math.round(cellPx * 0.44);
  if (digits === 3) return Math.round(cellPx * 0.37);
  if (digits === 4) return Math.round(cellPx * 0.3);
  return Math.round(cellPx * 0.24);
};

const DIR_ARROW: Record<Direction, string> = {
  up: '↑',
  down: '↓',
  left: '←',
  right: '→',
};

const KEY_TO_DIR: Record<string, Direction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'up',
  W: 'up',
  s: 'down',
  S: 'down',
  a: 'left',
  A: 'left',
  d: 'right',
  D: 'right',
};

const Game2048 = () => {
  const [boot] = useState(() => loadSaved2048());
  const [game, setGame] = useState<GameState>(() => boot?.game ?? createInitialGame(4));
  const [history, setHistory] = useState<GameState[]>(() => boot?.history ?? []);
  const [best, setBest] = useState<number>(() => readBest(boot?.game.size ?? 4));
  const [hint, setHint] = useState<HintSuggestion | null>(null);
  const [muted, setMuted] = useState(false);
  const [metrics, setMetrics] = useState<BoardMetrics>({
    boardPx: 416,
    cellPx: 91,
    gapPx: 10,
    padPx: 11,
  });

  const stageRef = useRef<HTMLDivElement>(null);
  const swipeRef = useRef<{ id: number; x: number; y: number; fired: boolean } | null>(null);
  const gameRef = useRef(game);
  const historyRef = useRef(history);
  const bestRef = useRef(best);
  const mutedRef = useRef(muted);
  const audioRef = useRef<AudioContext | null>(null);

  useEffect(() => { gameRef.current = game; }, [game]);
  useEffect(() => { historyRef.current = history; }, [history]);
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

  const playTone = useCallback((freqA: number, freqB: number, duration: number, type: OscillatorType = 'triangle', volume = 0.038) => {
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

  const syncBest = useCallback((size: GridSize, score: number) => {
    if (score <= bestRef.current) return;
    bestRef.current = score;
    setBest(score);
    try {
      window.localStorage.setItem(bestKeyForSize(size), String(score));
    } catch {
      // Continue if storage is unavailable.
    }
  }, []);

  useEffect(() => {
    try {
      const payload: Saved2048 = { version: SAVE_VERSION, game, history };
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    } catch {
      // Storage full or unavailable.
    }
  }, [game, history]);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const measure = () => {
      const size = gameRef.current.size;
      const gapPx = size === 5 ? 8 : 10;
      const padPx = size === 5 ? 9 : 11;
      const avail = Math.max(220, Math.min(stage.clientWidth - 4, stage.clientHeight - 4, 496));
      const cellPx = Math.max(36, Math.floor((avail - padPx * 2 - gapPx * (size - 1)) / size));
      const boardPx = cellPx * size + gapPx * (size - 1) + padPx * 2;
      setMetrics((prev) =>
        prev.boardPx === boardPx && prev.cellPx === cellPx && prev.gapPx === gapPx && prev.padPx === padPx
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
  }, [game.size]);

  const move = useCallback((direction: Direction) => {
    const current = gameRef.current;
    if (current.over || (current.won && !current.wonAcknowledged)) return;
    ensureAudio();

    const result = applyMove(current, direction);
    if (!result.moved) return;

    const nextHistory = [...historyRef.current.slice(-(MAX_HISTORY - 1)), cloneGame(current)];
    historyRef.current = nextHistory;
    setHistory(nextHistory);
    gameRef.current = result.game;
    setGame(result.game);
    setHint(null);
    syncBest(result.game.size, result.game.score);

    if (result.game.won && !current.won) {
      playTone(523, 880, 0.25, 'triangle', 0.05);
    } else if (result.highestMerge > 0) {
      const level = Math.min(11, Math.log2(result.highestMerge));
      const freq = 240 + level * 42;
      playTone(freq, freq * 1.18, 0.09, 'triangle', 0.04);
    } else {
      playTone(190, 220, 0.045, 'sine', 0.025);
    }
  }, [ensureAudio, playTone, syncBest]);

  const undo = useCallback(() => {
    const hist = historyRef.current;
    if (hist.length === 0) return;
    const prev = cloneGame(hist[hist.length - 1]);
    const nextHist = hist.slice(0, -1);
    historyRef.current = nextHist;
    setHistory(nextHist);
    gameRef.current = prev;
    setGame(prev);
    setHint(null);
  }, []);

  const startNewGame = useCallback((nextSize?: GridSize) => {
    const size = nextSize ?? gameRef.current.size;
    const fresh = createInitialGame(size);
    historyRef.current = [];
    setHistory([]);
    gameRef.current = fresh;
    setGame(fresh);
    setHint(null);
    const nextBest = readBest(size);
    bestRef.current = nextBest;
    setBest(nextBest);
  }, []);

  const continueEndless = useCallback(() => {
    const next = { ...cloneGame(gameRef.current), wonAcknowledged: true };
    gameRef.current = next;
    setGame(next);
  }, []);

  const showHint = useCallback(() => {
    const current = gameRef.current;
    if (current.over) return;
    const suggestion = findBestMove(current);
    setHint(suggestion);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest('button')) return;
      const dir = KEY_TO_DIR[event.key];
      if (dir) {
        event.preventDefault();
        move(dir);
        return;
      }
      const key = event.key.toLowerCase();
      if (key === 'z') {
        event.preventDefault();
        undo();
      } else if (key === 'h') {
        event.preventDefault();
        showHint();
      } else if (key === 'n') {
        event.preventDefault();
        startNewGame();
      } else if (key === 'm') {
        event.preventDefault();
        setMuted((v) => !v);
      } else if (key === 'escape') {
        setHint(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [move, showHint, startNewGame, undo]);

  const onBoardPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
    swipeRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY, fired: false };
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic pointer events may not support capture.
    }
  };

  const onBoardPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const swipe = swipeRef.current;
    if (!swipe || swipe.id !== event.pointerId || swipe.fired) return;
    const dx = event.clientX - swipe.x;
    const dy = event.clientY - swipe.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    swipe.fired = true;
    if (Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? 'right' : 'left');
    else move(dy > 0 ? 'down' : 'up');
  };

  const onBoardPointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    if (swipeRef.current?.id === event.pointerId) {
      swipeRef.current = null;
    }
  };

  const step = metrics.cellPx + metrics.gapPx;
  const renderedTiles: { tile: Tile; isGhostMerge: boolean }[] = [];
  for (const tile of game.tiles) {
    if (tile.mergedFrom) {
      renderedTiles.push({ tile: tile.mergedFrom[0], isGhostMerge: true });
      renderedTiles.push({ tile: tile.mergedFrom[1], isGhostMerge: true });
    }
    renderedTiles.push({ tile, isGhostMerge: false });
  }

  const showWinOverlay = game.won && !game.wonAcknowledged;
  const showLossOverlay = game.over && !showWinOverlay;

  return (
    <div className={styles.game}>
      <header className={styles.hud}>
        <div className={styles.stats}>
          <div className={styles.scoreWrap}>
            <span>SCORE</span>
            <strong>{game.score}</strong>
            {game.lastGain > 0 && (
              <em className={styles.scorePop} key={game.moves}>+{game.lastGain}</em>
            )}
          </div>
          <div><span>BEST</span><strong>{best}</strong></div>
          <div><span>MAX</span><strong>{game.maxTile}</strong></div>
          <div><span>MOVES</span><strong>{game.moves}</strong></div>
        </div>

        <div className={styles.controls}>
          <div className={styles.sizePicker} role="group" aria-label="Grid size">
            {([3, 4, 5] as GridSize[]).map((sz) => (
              <button
                className={game.size === sz ? styles.sizeActive : ''}
                key={sz}
                onClick={() => startNewGame(sz)}
                type="button"
              >
                {sz}×{sz}
              </button>
            ))}
          </div>
          <div className={styles.actions}>
            <button disabled={game.over || showWinOverlay} onClick={showHint} title="Suggest optimal slide (H)" type="button">HINT</button>
            <button disabled={history.length === 0} onClick={undo} title="Undo last move (Z)" type="button">UNDO</button>
            <button onClick={() => startNewGame()} title="Start new board (N)" type="button">NEW</button>
            <button onClick={() => setMuted((v) => !v)} type="button">{muted ? 'SND:OFF' : 'SND:ON'}</button>
          </div>
        </div>
      </header>

      <div className={styles.boardStage} ref={stageRef}>
        <div
          className={`${styles.board} ${hint ? styles[`hintEdge_${hint.direction}`] : ''}`}
          data-2048-board="true"
          onPointerCancel={onBoardPointerEnd}
          onPointerDown={onBoardPointerDown}
          onPointerMove={onBoardPointerMove}
          onPointerUp={onBoardPointerEnd}
          style={{
            width: `${metrics.boardPx}px`,
            height: `${metrics.boardPx}px`,
            padding: `${metrics.padPx}px`,
          }}
        >
          {/* Background empty grid cells */}
          <div
            className={styles.gridBg}
            style={{
              gridTemplateColumns: `repeat(${game.size}, ${metrics.cellPx}px)`,
              gridTemplateRows: `repeat(${game.size}, ${metrics.cellPx}px)`,
              gap: `${metrics.gapPx}px`,
            }}
          >
            {Array.from({ length: game.size * game.size }, (_, idx) => (
              <div className={styles.cell} key={idx} />
            ))}
          </div>

          {/* Sliding / merging tiles layer */}
          <div
            className={styles.tileLayer}
            style={{
              top: `${metrics.padPx}px`,
              left: `${metrics.padPx}px`,
              right: `${metrics.padPx}px`,
              bottom: `${metrics.padPx}px`,
            }}
          >
            {renderedTiles.map(({ tile, isGhostMerge }) => (
              <div
                className={styles.tileSlot}
                key={tile.id}
                style={{
                  width: `${metrics.cellPx}px`,
                  height: `${metrics.cellPx}px`,
                  transform: `translate3d(${tile.col * step}px, ${tile.row * step}px, 0)`,
                  zIndex: isGhostMerge ? 2 : tile.mergedFrom ? 4 : 3,
                }}
              >
                <div
                  className={[
                    styles.tileInner,
                    tileTierClass(tile.value),
                    tile.isNew ? styles.tileNew : '',
                    tile.mergedFrom ? styles.tileMerged : '',
                  ].join(' ')}
                  style={{ fontSize: `${tileFontSize(tile.value, metrics.cellPx)}px` }}
                >
                  {tile.value}
                </div>
              </div>
            ))}
          </div>

          {showWinOverlay && (
            <div className={styles.overlay} onPointerDown={(e) => e.stopPropagation()}>
              <span className={styles.overlayKicker}>TARGET REACHED</span>
              <h2>2048!</h2>
              <p>Score {game.score} in {game.moves} moves. Keep pushing toward 4096 or start fresh.</p>
              <div className={styles.overlayBtns}>
                <button className={styles.primaryBtn} onClick={continueEndless} type="button">KEEP GOING</button>
                <button onClick={() => startNewGame()} type="button">NEW GAME</button>
              </div>
            </div>
          )}

          {showLossOverlay && (
            <div className={styles.overlay} onPointerDown={(e) => e.stopPropagation()}>
              <span className={styles.overlayKicker}>NO MERGES LEFT</span>
              <h2>GAME OVER</h2>
              <p>Final Score {game.score} · Best Tile {game.maxTile} · {game.moves} moves</p>
              <div className={styles.overlayBtns}>
                {history.length > 0 && (
                  <button onClick={undo} type="button">UNDO LAST</button>
                )}
                <button className={styles.primaryBtn} onClick={() => startNewGame()} type="button">PLAY AGAIN</button>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className={`${styles.notice} ${hint ? styles.noticeHint : ''}`} role="status" aria-live="polite">
        {hint
          ? `${DIR_ARROW[hint.direction]} ${hint.reason}`
          : 'Arrow keys / WASD or swipe anywhere on the board to slide & merge tiles.'}
      </div>
    </div>
  );
};

export default Game2048;
