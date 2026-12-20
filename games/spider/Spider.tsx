import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ARCADE_PAUSE_EVENT } from '@/components/arcade/mobile';
import styles from './Spider.module.css';

type Suit = 'spades' | 'hearts' | 'clubs' | 'diamonds';
type SuitCount = 1 | 2 | 4;
type Status = 'ready' | 'playing' | 'paused' | 'won';
type AnimKind = 'move' | 'deal' | 'stock';

interface Card {
  id: string;
  suit: Suit;
  rank: number;
  faceUp: boolean;
}

interface GameState {
  stock: Card[];
  tableau: Card[][];
  completedSuits: Suit[];
  score: number;
  moves: number;
}

interface Selection {
  col: number;
  cardIndex: number;
}

interface PointerDraft {
  pointerId: number;
  pointerType: string;
  col: number;
  cardIndex: number;
  source: Selection | null;
  startX: number;
  startY: number;
  offsetX: number;
  offsetY: number;
  moved: boolean;
}

interface DragView {
  source: Selection;
  cards: Card[];
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
  isTouch: boolean;
  hoverCol: number | null;
}

interface LayoutMetrics {
  cardW: number;
  cardH: number;
  tableauH: number;
  isShortLandscape: boolean;
}

interface SavedGame {
  version: number;
  suitCount: SuitCount;
  game: GameState;
  elapsed: number;
  status: 'playing' | 'won';
}

interface CompletedClone {
  element: HTMLElement;
  fromRect: DOMRect;
  slotIndex: number;
  delay: number;
}

interface PendingAnim {
  kind: AnimKind;
  rects: Map<string, DOMRect>;
  faceUp: Map<string, boolean>;
  stockRect: DOMRect | null;
  newCardIds: Set<string>;
  completedClones: CompletedClone[];
  completedSlotIndices: number[];
  scoreChanged: boolean;
  wonNow: boolean;
}

const SUITS: Suit[] = ['spades', 'hearts', 'clubs', 'diamonds'];
const RANK_LABEL = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SAVE_KEY = 'arcade-spider-save-v1';
const SAVE_VERSION = 1;
const BEST_PREFIX = 'arcade-best-spider';
const COLUMN_COUNT = 10;
const COMPLETE_COUNT = 8;
const RANKS_IN_RUN = 13;

type PipPos = [number, number, boolean?];
const PIP_LAYOUTS: Record<number, PipPos[]> = {
  2: [[50, 20], [50, 80, true]],
  3: [[50, 20], [50, 50], [50, 80, true]],
  4: [[28, 20], [72, 20], [28, 80, true], [72, 80, true]],
  5: [[28, 20], [72, 20], [50, 50], [28, 80, true], [72, 80, true]],
  6: [[28, 20], [72, 20], [28, 50], [72, 50], [28, 80, true], [72, 80, true]],
  7: [[28, 17], [72, 17], [50, 34], [28, 50], [72, 50], [28, 83, true], [72, 83, true]],
  8: [[28, 17], [72, 17], [50, 34], [28, 50], [72, 50], [50, 66, true], [28, 83, true], [72, 83, true]],
  9: [
    [28, 15], [72, 15], [28, 38], [72, 38], [50, 50],
    [28, 62, true], [72, 62, true], [28, 85, true], [72, 85, true],
  ],
  10: [
    [28, 14], [72, 14], [50, 27], [28, 38], [72, 38],
    [28, 62, true], [72, 62, true], [50, 73, true], [28, 86, true], [72, 86, true],
  ],
};

const isSuit = (value: unknown): value is Suit =>
  typeof value === 'string' && SUITS.includes(value as Suit);

const isRed = (suit: Suit) => suit === 'hearts' || suit === 'diamonds';

const cloneGame = (game: GameState): GameState => ({
  stock: game.stock.map((card) => ({ ...card })),
  tableau: game.tableau.map((column) => column.map((card) => ({ ...card }))),
  completedSuits: [...game.completedSuits],
  score: game.score,
  moves: game.moves,
});

const flipExposedCards = (game: GameState) => {
  for (const column of game.tableau) {
    const exposed = column[column.length - 1];
    if (exposed && !exposed.faceUp) exposed.faceUp = true;
  }
};

const makeDeck = (suitCount: SuitCount): Card[] => {
  const suits: Suit[] = suitCount === 1 ? ['spades'] : suitCount === 2 ? ['spades', 'hearts'] : SUITS;
  const copiesPerSuit = 8 / suitCount;
  const deck: Card[] = [];

  suits.forEach((suit) => {
    for (let copy = 0; copy < copiesPerSuit; copy++) {
      for (let rank = 1; rank <= RANKS_IN_RUN; rank++) {
        deck.push({
          id: `${suit}-${rank}-${copy}`,
          suit,
          rank,
          faceUp: false,
        });
      }
    }
  });

  for (let index = deck.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [deck[index], deck[other]] = [deck[other], deck[index]];
  }
  return deck;
};

const dealGame = (suitCount: SuitCount): GameState => {
  const deck = makeDeck(suitCount);
  const tableau: Card[][] = Array.from({ length: COLUMN_COUNT }, () => []);
  let cursor = 0;

  for (let col = 0; col < COLUMN_COUNT; col++) {
    const count = col < 4 ? 6 : 5;
    for (let row = 0; row < count; row++) {
      const card = deck[cursor++];
      tableau[col].push({ ...card, faceUp: row === count - 1 });
    }
  }

  return {
    stock: deck.slice(cursor),
    tableau,
    completedSuits: [],
    score: 500,
    moves: 0,
  };
};

const isCard = (value: unknown): value is Card => {
  if (typeof value !== 'object' || value === null) return false;
  const card = value as Partial<Card>;
  return typeof card.id === 'string'
    && isSuit(card.suit)
    && Number.isInteger(card.rank)
    && (card.rank ?? 0) >= 1
    && (card.rank ?? 14) <= RANKS_IN_RUN
    && typeof card.faceUp === 'boolean';
};

const isValidGame = (value: unknown): value is GameState => {
  if (typeof value !== 'object' || value === null) return false;
  const game = value as Partial<GameState>;
  if (!Array.isArray(game.stock) || !game.stock.every(isCard)) return false;
  if (!Array.isArray(game.tableau) || game.tableau.length !== COLUMN_COUNT) return false;
  if (!game.tableau.every((column) => Array.isArray(column) && column.every(isCard))) return false;
  if (!Array.isArray(game.completedSuits) || !game.completedSuits.every(isSuit)) return false;
  if (game.completedSuits.length > COMPLETE_COUNT) return false;
  if (!Number.isFinite(game.score) || !Number.isInteger(game.moves) || (game.moves ?? -1) < 0) return false;

  const cards = [...game.stock, ...game.tableau.flat()];
  const ids = new Set(cards.map((card) => card.id));
  return ids.size === cards.length && cards.length + game.completedSuits.length * RANKS_IN_RUN === 104;
};

const loadSavedGame = (): SavedGame | null => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Partial<SavedGame>;
    const suitCount = saved.suitCount;
    if (
      saved.version !== SAVE_VERSION
      || (suitCount !== 1 && suitCount !== 2 && suitCount !== 4)
      || !isValidGame(saved.game)
      || (saved.status !== 'playing' && saved.status !== 'won')
    ) return null;

    const game = cloneGame(saved.game);
    flipExposedCards(game);

    return {
      version: SAVE_VERSION,
      suitCount,
      game,
      elapsed: typeof saved.elapsed === 'number' && Number.isFinite(saved.elapsed)
        ? Math.max(0, Math.floor(saved.elapsed))
        : 0,
      status: game.completedSuits.length === COMPLETE_COUNT ? 'won' : 'playing',
    };
  } catch {
    return null;
  }
};

const getBest = (suitCount: SuitCount): number => {
  try {
    return Number(window.localStorage.getItem(`${BEST_PREFIX}-${suitCount}`)) || 0;
  } catch {
    return 0;
  }
};

const movableRun = (column: Card[], cardIndex: number): Card[] | null => {
  if (cardIndex < 0 || cardIndex >= column.length || !column[cardIndex].faceUp) return null;
  const cards = column.slice(cardIndex);
  for (let index = 0; index < cards.length; index++) {
    const card = cards[index];
    if (!card.faceUp) return null;
    if (index > 0) {
      const previous = cards[index - 1];
      if (previous.suit !== card.suit || previous.rank !== card.rank + 1) return null;
    }
  }
  return cards;
};

const canMoveTo = (game: GameState, source: Selection, targetCol: number): boolean => {
  if (source.col === targetCol || targetCol < 0 || targetCol >= COLUMN_COUNT) return false;
  const run = movableRun(game.tableau[source.col], source.cardIndex);
  if (!run) return false;
  const target = game.tableau[targetCol];
  if (target.length === 0) return true;
  const top = target[target.length - 1];
  return top.faceUp && top.rank === run[0].rank + 1;
};

const clearCompletedRuns = (game: GameState): { cards: Card[]; slotIndex: number }[] => {
  const cleared: { cards: Card[]; slotIndex: number }[] = [];
  for (const column of game.tableau) {
    while (column.length >= RANKS_IN_RUN) {
      const run = column.slice(-RANKS_IN_RUN);
      const suit = run[0].suit;
      const complete = run.every(
        (card, index) =>
          card.faceUp && card.suit === suit && card.rank === RANKS_IN_RUN - index,
      );
      if (!complete) break;
      const slotIndex = game.completedSuits.length;
      game.completedSuits.push(suit);
      const removed = column.splice(-RANKS_IN_RUN);
      cleared.push({ cards: removed, slotIndex });
    }
  }
  return cleared;
};

const SuitIcon = ({ suit, size }: { suit: Suit; size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    {suit === 'spades' && (
      <path d="M12 2C9 6.2 4 10 4 14.2c0 2.5 2 4.3 4.3 4.3 1.4 0 2.5-.6 3.1-1.5-.2 1.8-.9 3.4-2.2 4.5h5.6c-1.3-1.1-2-2.7-2.2-4.5.6.9 1.7 1.5 3.1 1.5 2.3 0 4.3-1.8 4.3-4.3C20 10 15 6.2 12 2z" />
    )}
    {suit === 'hearts' && (
      <path d="M12 21.3s-8.5-5.6-8.5-11.6C3.5 6.5 6 4.2 8.7 4.2c1.6 0 2.8.8 3.3 2 .5-1.2 1.7-2 3.3-2 2.7 0 5.2 2.3 5.2 5.5 0 6-8.5 11.6-8.5 11.6z" />
    )}
    {suit === 'clubs' && (
      <path d="M12 2.5a4.2 4.2 0 0 0-3.4 6.7 4.3 4.3 0 0 0-5.1 4.2 4.2 4.2 0 0 0 4.2 4.2c1.4 0 2.6-.7 3.4-1.7-.2 1.9-.9 3.6-2.1 4.8h6c-1.2-1.2-1.9-2.9-2.1-4.8.8 1 2 1.7 3.4 1.7a4.2 4.2 0 0 0 4.2-4.2 4.3 4.3 0 0 0-5.1-4.2A4.2 4.2 0 0 0 12 2.5z" />
    )}
    {suit === 'diamonds' && (
      <path d="M12 2.2 20.2 12 12 21.8 3.8 12 12 2.2z" />
    )}
  </svg>
);

const CardFace = ({
  card,
  compact,
  className = '',
}: {
  card: Card;
  compact: boolean;
  className?: string;
}) => {
  const rank = RANK_LABEL[card.rank];
  const pips = PIP_LAYOUTS[card.rank];
  const suitSize = compact ? 8 : 10;
  return (
    <div className={`${styles.cardFace} ${isRed(card.suit) ? styles.cardRed : styles.cardBlack} ${compact ? styles.cardCompact : ''} ${className}`}>
      <div className={styles.cornerTop}>
        <span>{rank}</span>
        <SuitIcon suit={card.suit} size={suitSize} />
      </div>
      {card.rank === 1 && (
        <div className={styles.centerSuit}>
          <SuitIcon suit={card.suit} size={compact ? 16 : 31} />
        </div>
      )}
      {card.rank >= 2 && card.rank <= 10 && pips && !compact && (
        <div className={styles.pipField}>
          {pips.map(([left, top, flipped], index) => (
            <span
              className={`${styles.pip} ${flipped ? styles.pipFlipped : ''}`}
              key={index}
              style={{ left: `${left}%`, top: `${top}%` }}
            >
              <SuitIcon suit={card.suit} size={8} />
            </span>
          ))}
        </div>
      )}
      {card.rank >= 2 && card.rank <= 10 && compact && (
        <div className={styles.centerSuit}>
          <SuitIcon suit={card.suit} size={14} />
        </div>
      )}
      {card.rank >= 11 && (
        <div className={`${styles.courtFrame} ${isRed(card.suit) ? styles.courtRed : ''}`}>
          <span className={styles.courtRank}>{rank}</span>
          <SuitIcon suit={card.suit} size={compact ? 10 : 18} />
        </div>
      )}
      <div className={styles.cornerBottom}>
        <span>{rank}</span>
        <SuitIcon suit={card.suit} size={suitSize} />
      </div>
    </div>
  );
};

const CardBack = ({ className = '' }: { className?: string }) => (
  <div className={`${styles.cardBack} ${className}`} aria-hidden="true">
    <div className={styles.backPattern}>
      <div className={styles.backMedallion} />
    </div>
  </div>
);

const formatTime = (seconds: number) => {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
};

const getOffsets = (column: Card[], cardH: number, tableauH: number): number[] => {
  const downCount = column.slice(0, -1).filter((card) => !card.faceUp).length;
  const upCount = column.slice(0, -1).filter((card) => card.faceUp).length;
  const baseDown = Math.max(5, Math.round(cardH * 0.11));
  const baseUp = Math.max(17, Math.round(cardH * 0.24));
  const available = Math.max(16, tableauH - cardH - 4);
  const needed = downCount * baseDown + upCount * baseUp;
  const scale = needed > available ? available / needed : 1;
  const downStep = Math.max(3, baseDown * scale);
  const upStep = Math.max(8, baseUp * scale);
  const offsets: number[] = [];
  let top = 0;

  column.forEach((card, index) => {
    offsets.push(top);
    if (index < column.length - 1) top += card.faceUp ? upStep : downStep;
  });
  return offsets;
};

const Spider = () => {
  const [loaded] = useState(() => loadSavedGame());
  const [game, setGame] = useState<GameState>(() => loaded?.game ?? dealGame(1));
  const [suitCount, setSuitCount] = useState<SuitCount>(() => loaded?.suitCount ?? 1);
  const [status, setStatus] = useState<Status>(() => loaded?.status ?? 'ready');
  const [elapsed, setElapsed] = useState(() => loaded?.elapsed ?? 0);
  const [history, setHistory] = useState<GameState[]>([]);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [drag, setDrag] = useState<DragView | null>(null);
  const [notice, setNotice] = useState('');
  const [snapTick, setSnapTick] = useState(0);
  const [best, setBest] = useState(() => getBest(loaded?.suitCount ?? 1));
  const [layout, setLayout] = useState<LayoutMetrics>({
    cardW: 72,
    cardH: 101,
    tableauH: 400,
    isShortLandscape: false,
  });

  const gameRef = useRef(game);
  const statusRef = useRef(status);
  const suitCountRef = useRef(suitCount);
  const selectionRef = useRef(selection);
  const pointerRef = useRef<PointerDraft | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const flyLayerRef = useRef<HTMLDivElement>(null);
  const stockStackRef = useRef<HTMLSpanElement>(null);
  const stockButtonRef = useRef<HTMLButtonElement>(null);
  const scoreValueRef = useRef<HTMLElement>(null);
  const completedSlotRefs = useRef<(HTMLDivElement | null)[]>([]);
  const pendingAnimRef = useRef<PendingAnim | null>(null);
  const activeAnimsRef = useRef<Animation[]>([]);
  const animTimersRef = useRef<number[]>([]);
  const hiddenDuringFlightRef = useRef<HTMLElement[]>([]);
  const noticeTimerRef = useRef<number | null>(null);
  const bestRef = useRef(best);

  const cleanupAnimations = useCallback(() => {
    for (const timer of animTimersRef.current) {
      window.clearTimeout(timer);
    }
    animTimersRef.current = [];
    for (const anim of activeAnimsRef.current) {
      try { anim.cancel(); } catch { /* ignore */ }
    }
    activeAnimsRef.current = [];
    for (const el of hiddenDuringFlightRef.current) {
      el.style.visibility = '';
    }
    hiddenDuringFlightRef.current = [];
    flyLayerRef.current?.replaceChildren();
    boardRef.current?.querySelectorAll<HTMLElement>('[data-animating="true"]').forEach((el) => {
      delete el.dataset.animating;
    });
  }, []);

  const setGameSync = useCallback((next: GameState) => {
    gameRef.current = next;
    setGame(next);
  }, []);

  const setStatusSync = useCallback((next: Status) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const setSelectionSync = useCallback((next: Selection | null) => {
    selectionRef.current = next;
    setSelection(next);
  }, []);

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(''), 2000);
  }, []);

  const updateBest = useCallback((score: number) => {
    if (score <= bestRef.current) return;
    bestRef.current = score;
    setBest(score);
    try {
      window.localStorage.setItem(`${BEST_PREFIX}-${suitCountRef.current}`, String(score));
    } catch {
      // The run remains playable if storage is unavailable.
    }
  }, []);

  const captureSnapshot = useCallback((
    kind: AnimKind,
    next: GameState,
    newCardIds: Set<string> = new Set(),
    completedBatch: { cards: Card[]; slotIndex: number }[] = [],
  ) => {
    const board = boardRef.current;
    const rects = new Map<string, DOMRect>();
    const faceUp = new Map<string, boolean>();
    const cloneLookup = new Map<string, { el: HTMLElement; rect: DOMRect }>();

    if (board) {
      board.querySelectorAll<HTMLElement>('[data-card-id]').forEach((el) => {
        const id = el.dataset.cardId;
        if (!id) return;
        const rect = el.getBoundingClientRect();
        rects.set(id, rect);
        faceUp.set(id, el.dataset.faceUp === 'true');
        cloneLookup.set(id, { el, rect });
      });
    }

    document.querySelectorAll<HTMLElement>('[data-drag-card-id]').forEach((el) => {
      const id = el.dataset.dragCardId;
      if (!id) return;
      const rect = el.getBoundingClientRect();
      rects.set(id, rect);
      cloneLookup.set(id, { el, rect });
    });

    const completedClones: CompletedClone[] = [];
    for (const batch of completedBatch) {
      batch.cards.forEach((card, index) => {
        const entry = cloneLookup.get(card.id);
        if (!entry) return;
        const clone = entry.el.cloneNode(true) as HTMLElement;
        clone.style.position = 'fixed';
        clone.style.top = '0px';
        clone.style.left = '0px';
        clone.style.margin = '0';
        clone.style.width = `${entry.rect.width}px`;
        clone.style.height = `${entry.rect.height}px`;
        clone.style.transformOrigin = 'top left';
        clone.style.pointerEvents = 'none';
        clone.style.opacity = '1';
        clone.style.zIndex = String(100 + index);
        clone.removeAttribute('data-card-id');
        clone.removeAttribute('data-drag-card-id');
        clone.removeAttribute('data-card-index');
        clone.removeAttribute('data-column');
        clone.removeAttribute('data-animating');
        completedClones.push({
          element: clone,
          fromRect: entry.rect,
          slotIndex: batch.slotIndex,
          delay: (batch.cards.length - 1 - index) * 16,
        });
      });
    }

    pendingAnimRef.current = {
      kind,
      rects,
      faceUp,
      stockRect: stockStackRef.current?.getBoundingClientRect() ?? null,
      newCardIds,
      completedClones,
      completedSlotIndices: completedBatch.map((b) => b.slotIndex),
      scoreChanged: next.score !== gameRef.current.score && completedBatch.length > 0,
      wonNow: next.completedSuits.length === COMPLETE_COUNT,
    };
  }, []);

  useEffect(() => {
    gameRef.current = game;
  }, [game]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    suitCountRef.current = suitCount;
  }, [suitCount]);

  useEffect(() => {
    selectionRef.current = selection;
  }, [selection]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) cleanupAnimations();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      cleanupAnimations();
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    };
  }, [cleanupAnimations]);

  useEffect(() => {
    if (status !== 'playing') return;
    const timer = window.setInterval(() => setElapsed((seconds) => seconds + 1), 1000);
    return () => window.clearInterval(timer);
  }, [status]);

  useEffect(() => {
    if (status === 'ready') return;
    const saved: SavedGame = {
      version: SAVE_VERSION,
      suitCount,
      game,
      elapsed,
      status: status === 'won' ? 'won' : 'playing',
    };
    try {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(saved));
    } catch {
      // Do not block a game when local storage is full or disabled.
    }
  }, [elapsed, game, status, suitCount]);

  useLayoutEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const measure = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const isShortLandscape = vh <= 520 && vw > vh;
      const gap = vw <= 390 ? 3 : vw <= 640 ? 4 : isShortLandscape ? 5 : 7;
      const computed = window.getComputedStyle(board);
      const horizontalPadding = parseFloat(computed.paddingLeft) + parseFloat(computed.paddingRight);
      const verticalPadding = parseFloat(computed.paddingTop) + parseFloat(computed.paddingBottom);
      const availWidth = Math.max(240, board.clientWidth - horizontalPadding);
      const availHeight = Math.max(110, board.clientHeight - verticalPadding);
      const maxCardW = Math.floor((availWidth - gap * (COLUMN_COUNT - 1)) / COLUMN_COUNT);
      const maxCardHByWidth = Math.round(maxCardW * 1.4);
      const maxCardHByHeight = isShortLandscape
        ? Math.max(46, Math.floor(availHeight * 0.36))
        : Math.max(56, Math.floor(availHeight * 0.42));
      const cardH = Math.min(maxCardHByWidth, maxCardHByHeight);
      const cardW = Math.max(26, Math.floor(cardH * (5 / 7)));

      setLayout((current) => {
        const next: LayoutMetrics = {
          cardW,
          cardH,
          tableauH: availHeight,
          isShortLandscape,
        };
        return current.cardW === next.cardW
          && current.cardH === next.cardH
          && current.tableauH === next.tableauH
          && current.isShortLandscape === next.isShortLandscape
          ? current
          : next;
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(board);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  useLayoutEffect(() => {
    const pending = pendingAnimRef.current;
    if (!pending) return;
    pendingAnimRef.current = null;

    const board = boardRef.current;
    const flyLayer = flyLayerRef.current;
    if (!board || !flyLayer) return;

    cleanupAnimations();

    const registerAnim = (anim: Animation, maxMs: number, onDone?: () => void) => {
      activeAnimsRef.current.push(anim);
      let settled = false;
      let timer: number | null = null;
      const finish = () => {
        if (settled) return;
        settled = true;
        if (timer !== null) {
          window.clearTimeout(timer);
          animTimersRef.current = animTimersRef.current.filter((item) => item !== timer);
        }
        onDone?.();
        activeAnimsRef.current = activeAnimsRef.current.filter((item) => item !== anim);
      };
      timer = window.setTimeout(() => {
        try { anim.cancel(); } catch { /* ignore */ }
        finish();
      }, maxMs);
      animTimersRef.current.push(timer);
      anim.addEventListener('finish', finish, { once: true });
      anim.addEventListener('cancel', finish, { once: true });
    };

    if (pending.scoreChanged && scoreValueRef.current) {
      const anim = scoreValueRef.current.animate(
        [
          { transform: 'scale(1)' },
          { transform: 'scale(1.22)', filter: 'brightness(1.35)' },
          { transform: 'scale(1)' },
        ],
        { duration: 300, easing: 'ease-out' },
      );
      registerAnim(anim, 450);
    }

    for (const cloneInfo of pending.completedClones) {
      const slotEl = completedSlotRefs.current[cloneInfo.slotIndex];
      if (!slotEl) continue;
      const toRect = slotEl.getBoundingClientRect();
      const { element, fromRect, delay } = cloneInfo;
      const sx = toRect.width / Math.max(1, fromRect.width);
      const sy = toRect.height / Math.max(1, fromRect.height);
      const midX = (fromRect.left + toRect.left) * 0.5;
      const midY = Math.min(fromRect.top, toRect.top) - 18;
      flyLayer.appendChild(element);

      const anim = element.animate(
        [
          { transform: `translate(${fromRect.left}px, ${fromRect.top}px) scale(1)`, opacity: 1 },
          { transform: `translate(${midX}px, ${midY}px) scale(${(1 + sx) * 0.5})`, opacity: 0.96, offset: 0.55 },
          { transform: `translate(${toRect.left}px, ${toRect.top}px) scale(${sx}, ${sy})`, opacity: 0.25 },
        ],
        { duration: 320, delay, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' },
      );
      registerAnim(anim, 320 + delay + 140, () => element.remove());
    }

    for (const slotIndex of pending.completedSlotIndices) {
      const slotEl = completedSlotRefs.current[slotIndex];
      if (!slotEl) continue;
      const anim = slotEl.animate(
        [
          { transform: 'scale(0.82)', boxShadow: '0 0 0 rgba(104, 207, 183, 0)' },
          { transform: 'scale(1.12)', boxShadow: '0 0 22px rgba(104, 207, 183, 0.72)' },
          { transform: 'scale(1)', boxShadow: '0 0 13px rgba(104, 207, 183, 0.12)' },
        ],
        { duration: 360, delay: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' },
      );
      registerAnim(anim, 720);
    }

    if (pending.wonNow) {
      completedSlotRefs.current.forEach((slotEl, index) => {
        if (!slotEl) return;
        const anim = slotEl.animate(
          [
            { transform: 'translateY(0) scale(1)' },
            { transform: 'translateY(-4px) scale(1.08)' },
            { transform: 'translateY(0) scale(1)' },
          ],
          { duration: 380, delay: 360 + index * 45, easing: 'ease-out' },
        );
        registerAnim(anim, 900 + index * 45);
      });
    }

    const fallbackStockRect = board.getBoundingClientRect();
    const originRect = pending.stockRect ?? new DOMRect(fallbackStockRect.left + 14, fallbackStockRect.top - 36, 36, 50);

    board.querySelectorAll<HTMLElement>('[data-card-id]').forEach((el) => {
      const id = el.dataset.cardId;
      if (!id) return;
      const col = Number(el.dataset.column ?? 0);
      const row = Number(el.dataset.cardIndex ?? 0);
      const curRect = el.getBoundingClientRect();

      const flyFromOrigin = pending.kind === 'deal' || (pending.kind === 'stock' && pending.newCardIds.has(id));
      if (flyFromOrigin) {
        const clone = el.cloneNode(true) as HTMLElement;
        clone.style.position = 'fixed';
        clone.style.left = '0px';
        clone.style.top = '0px';
        clone.style.margin = '0';
        clone.style.width = `${curRect.width}px`;
        clone.style.height = `${curRect.height}px`;
        clone.style.opacity = '1';
        clone.style.zIndex = String(80 + row * 10 + col);
        clone.style.transformOrigin = 'top left';
        clone.style.pointerEvents = 'none';
        clone.removeAttribute('data-card-id');
        clone.removeAttribute('data-card-index');
        clone.removeAttribute('data-column');
        flyLayer.appendChild(clone);

        el.style.visibility = 'hidden';
        hiddenDuringFlightRef.current.push(el);

        const startScale = originRect.width / Math.max(1, curRect.width);
        const midX = (originRect.left + curRect.left) * 0.5;
        const midY = Math.min(originRect.top, curRect.top) - (pending.kind === 'stock' ? 16 : 8);
        const delay = pending.kind === 'deal' ? col * 14 + row * 15 : col * 34;
        const duration = pending.kind === 'deal' ? 230 : 250;

        const anim = clone.animate(
          [
            { transform: `translate(${originRect.left}px, ${originRect.top}px) scale(${startScale})`, opacity: 0.92 },
            { transform: `translate(${midX}px, ${midY}px) scale(${(startScale + 1.03) * 0.5})`, opacity: 1, offset: 0.55 },
            { transform: `translate(${curRect.left}px, ${curRect.top}px) scale(1)`, opacity: 1 },
          ],
          { duration, delay, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' },
        );
        registerAnim(anim, duration + delay + 140, () => {
          el.style.visibility = '';
          hiddenDuringFlightRef.current = hiddenDuringFlightRef.current.filter((node) => node !== el);
          clone.remove();
        });
        return;
      }

      const prevRect = pending.rects.get(id);
      if (prevRect) {
        const dx = prevRect.left - curRect.left;
        const dy = prevRect.top - curRect.top;
        if (Math.hypot(dx, dy) > 2) {
          el.dataset.animating = 'true';
          const anim = el.animate(
            [
              { transform: `translate(${dx}px, ${dy}px) scale(1.03)` },
              { transform: 'translate(0px, 0px) scale(1)' },
            ],
            { duration: 210, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
          );
          registerAnim(anim, 350, () => {
            delete el.dataset.animating;
          });
        }
      } else if (pending.kind === 'move') {
        const anim = el.animate(
          [
            { transform: 'scale(0.88)', opacity: 0.2 },
            { transform: 'scale(1)', opacity: 1 },
          ],
          { duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        );
        registerAnim(anim, 360);
      }

      if (pending.faceUp.get(id) === false && el.dataset.faceUp === 'true') {
        const faceEl = el.firstElementChild as HTMLElement | null;
        if (faceEl) {
          const anim = faceEl.animate(
            [
              { transform: 'perspective(520px) rotateY(88deg) scale(1.04)' },
              { transform: 'perspective(520px) rotateY(0deg) scale(1)' },
            ],
            { duration: 230, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
          );
          registerAnim(anim, 370);
        }
      }
    });
  }, [cleanupAnimations, game, snapTick]);

  const pulseBlockedDeal = useCallback(() => {
    stockButtonRef.current?.animate(
      [
        { transform: 'translateX(0)' },
        { transform: 'translateX(-5px)' },
        { transform: 'translateX(5px)' },
        { transform: 'translateX(-3px)' },
        { transform: 'translateX(0)' },
      ],
      { duration: 280, easing: 'ease-out' },
    );
    boardRef.current?.querySelectorAll<HTMLElement>('[data-empty-col="true"]').forEach((el) => {
      el.animate(
        [
          { borderColor: 'rgba(196, 231, 213, 0.2)', boxShadow: 'none' },
          { borderColor: '#ff9b7b', boxShadow: '0 0 14px rgba(255, 155, 123, 0.45)' },
          { borderColor: 'rgba(196, 231, 213, 0.2)', boxShadow: 'none' },
        ],
        { duration: 520, easing: 'ease-out' },
      );
    });
  }, []);

  const startNewGame = useCallback(() => {
    const next = dealGame(suitCountRef.current);
    captureSnapshot('deal', next);
    setGameSync(next);
    setHistory([]);
    setSelectionSync(null);
    setDrag(null);
    pointerRef.current = null;
    setElapsed(0);
    setNotice('');
    setStatusSync('playing');
  }, [captureSnapshot, setGameSync, setSelectionSync, setStatusSync]);

  const togglePause = useCallback(() => {
    if (statusRef.current === 'playing') {
      cleanupAnimations();
      setSelectionSync(null);
      setDrag(null);
      pointerRef.current = null;
      setStatusSync('paused');
    } else if (statusRef.current === 'paused') {
      setStatusSync('playing');
    }
  }, [cleanupAnimations, setSelectionSync, setStatusSync]);

  const commitMove = useCallback((
    previous: GameState,
    next: GameState,
    kind: AnimKind,
    newCardIds: Set<string> = new Set(),
    completedBatch: { cards: Card[]; slotIndex: number }[] = [],
  ) => {
    captureSnapshot(kind, next, newCardIds, completedBatch);
    setHistory((items) => [...items.slice(-99), cloneGame(previous)]);
    setGameSync(next);
    setSelectionSync(null);
    setDrag(null);
    updateBest(next.score);
    setStatusSync(next.completedSuits.length === COMPLETE_COUNT ? 'won' : 'playing');
  }, [captureSnapshot, setGameSync, setSelectionSync, setStatusSync, updateBest]);

  const moveCards = useCallback((source: Selection, targetCol: number): boolean => {
    if (statusRef.current !== 'playing') return false;
    const previous = gameRef.current;
    if (!canMoveTo(previous, source, targetCol)) return false;

    const next = cloneGame(previous);
    const moving = next.tableau[source.col].splice(source.cardIndex);
    next.tableau[targetCol].push(...moving);
    const completedBatch = clearCompletedRuns(next);
    flipExposedCards(next);
    next.moves++;
    next.score = Math.max(0, next.score - 1) + completedBatch.length * 100;
    commitMove(previous, next, 'move', new Set(), completedBatch);
    return true;
  }, [commitMove]);

  const dealStock = useCallback(() => {
    if (statusRef.current !== 'playing') return;
    const previous = gameRef.current;
    if (previous.stock.length < COLUMN_COUNT) {
      showNotice('No cards remain in the stock');
      pulseBlockedDeal();
      return;
    }
    if (previous.tableau.some((column) => column.length === 0)) {
      showNotice('Fill every empty column before dealing');
      pulseBlockedDeal();
      return;
    }

    const next = cloneGame(previous);
    const newCardIds = new Set<string>();
    for (const column of next.tableau) {
      const card = next.stock.pop();
      if (!card) break;
      card.faceUp = true;
      column.push(card);
      newCardIds.add(card.id);
    }
    const completedBatch = clearCompletedRuns(next);
    flipExposedCards(next);
    next.moves++;
    next.score = Math.max(0, next.score - 1) + completedBatch.length * 100;
    commitMove(previous, next, 'stock', newCardIds, completedBatch);
  }, [commitMove, pulseBlockedDeal, showNotice]);

  const handleTap = useCallback((col: number, cardIndex: number) => {
    if (statusRef.current !== 'playing') return;
    const current = gameRef.current;
    const selected = selectionRef.current;

    if (selected && canMoveTo(current, selected, col)) {
      if (moveCards(selected, col)) return;
    }

    if (cardIndex >= 0 && movableRun(current.tableau[col], cardIndex)) {
      if (selected?.col === col && selected.cardIndex === cardIndex) {
        setSelectionSync(null);
      } else {
        setSelectionSync({ col, cardIndex });
      }
      return;
    }
    setSelectionSync(null);
  }, [moveCards, setSelectionSync]);

  const undo = useCallback(() => {
    if (statusRef.current !== 'playing' || history.length === 0) return;
    const previous = history[history.length - 1];
    const restored = cloneGame(previous);
    captureSnapshot('move', restored);
    setHistory((items) => items.slice(0, -1));
    setGameSync(restored);
    setSelectionSync(null);
    setDrag(null);
    setStatusSync('playing');
  }, [captureSnapshot, history, setGameSync, setSelectionSync, setStatusSync]);

  const chooseSuitCount = (count: SuitCount) => {
    if (statusRef.current === 'playing' || statusRef.current === 'paused') return;
    suitCountRef.current = count;
    setSuitCount(count);
    const nextBest = getBest(count);
    bestRef.current = nextBest;
    setBest(nextBest);
    setGameSync(dealGame(count));
    setHistory([]);
    setSelectionSync(null);
    setElapsed(0);
    setStatusSync('ready');
    try {
      window.localStorage.removeItem(SAVE_KEY);
    } catch {
      // The selected mode still takes effect for this session.
    }
  };

  const onBoardPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (statusRef.current !== 'playing') return;
    const target = event.target as HTMLElement;
    const columnElement = target.closest<HTMLElement>('[data-column]');
    if (!columnElement) {
      setSelectionSync(null);
      return;
    }

    const col = Number(columnElement.dataset.column);
    const cardElement = target.closest<HTMLElement>('[data-card-index]');
    const cardIndex = cardElement ? Number(cardElement.dataset.cardIndex) : -1;
    const selected = selectionRef.current;
    const selectedCanDrop = selected !== null && canMoveTo(gameRef.current, selected, col);
    const source = !selectedCanDrop
      && cardIndex >= 0
      && movableRun(gameRef.current.tableau[col], cardIndex)
      ? { col, cardIndex }
      : null;

    if (source) cleanupAnimations();
    const rect = cardElement?.getBoundingClientRect();

    pointerRef.current = {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      col,
      cardIndex,
      source,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: rect ? event.clientX - rect.left : layout.cardW / 2,
      offsetY: rect ? event.clientY - rect.top : 8,
      moved: false,
    };
    event.preventDefault();
    try {
      boardRef.current?.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic pointer events do not support pointer capture.
    }
  };

  const onBoardPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const pending = pointerRef.current;
    if (!pending || pending.pointerId !== event.pointerId) return;

    if (!pending.moved && Math.hypot(event.clientX - pending.startX, event.clientY - pending.startY) < 6) {
      return;
    }
    pending.moved = true;
    if (!pending.source) return;

    const cards = movableRun(gameRef.current.tableau[pending.source.col], pending.source.cardIndex);
    if (!cards) return;

    const dropTarget = document.elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>('[data-column]');
    const targetCol = dropTarget ? Number(dropTarget.dataset.column) : -1;
    const hoverCol = targetCol >= 0 && canMoveTo(gameRef.current, pending.source, targetCol)
      ? targetCol
      : null;

    setDrag({
      source: pending.source,
      cards,
      x: event.clientX,
      y: event.clientY,
      offsetX: pending.offsetX,
      offsetY: pending.offsetY,
      isTouch: pending.pointerType === 'touch',
      hoverCol,
    });
  };

  const onBoardPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const pending = pointerRef.current;
    if (!pending || pending.pointerId !== event.pointerId) return;
    pointerRef.current = null;
    try {
      if (boardRef.current?.hasPointerCapture(event.pointerId)) {
        boardRef.current.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Ignore a pointer already released by the browser.
    }

    if (!pending.moved) {
      setDrag(null);
      handleTap(pending.col, pending.cardIndex);
      return;
    }
    if (!pending.source) {
      setDrag(null);
      return;
    }

    const dropTarget = document.elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>('[data-column]');
    const targetCol = dropTarget ? Number(dropTarget.dataset.column) : -1;
    if (!dropTarget || !moveCards(pending.source, targetCol)) {
      captureSnapshot('move', gameRef.current);
      setDrag(null);
      setSnapTick((tick) => tick + 1);
      setSelectionSync(pending.source);
    }
  };

  const onBoardPointerCancel = (event: React.PointerEvent<HTMLDivElement>) => {
    if (pointerRef.current?.pointerId !== event.pointerId) return;
    pointerRef.current = null;
    captureSnapshot('move', gameRef.current);
    setDrag(null);
    setSnapTick((tick) => tick + 1);
  };

  useEffect(() => {
    const onPauseRequest = () => {
      if (statusRef.current === 'playing') togglePause();
    };
    window.addEventListener(ARCADE_PAUSE_EVENT, onPauseRequest);
    return () => window.removeEventListener(ARCADE_PAUSE_EVENT, onPauseRequest);
  }, [togglePause]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest('button')) return;
      const key = event.key.toLowerCase();
      if (key === 'z') {
        event.preventDefault();
        undo();
      } else if (key === 'n') {
        event.preventDefault();
        startNewGame();
      } else if (key === 'p' || key === 'escape') {
        event.preventDefault();
        togglePause();
      } else if (key === ' ') {
        event.preventDefault();
        dealStock();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dealStock, startNewGame, togglePause, undo]);

  const canDeal = status === 'playing'
    && game.stock.length >= COLUMN_COUNT
    && game.tableau.every((column) => column.length > 0);
  const selectedCanMove = selection
    ? game.tableau.map((_, col) => canMoveTo(game, selection, col))
    : Array(COLUMN_COUNT).fill(false);
  const completedCount = game.completedSuits.length;
  const dragStep = Math.max(15, Math.round(layout.cardH * 0.24));
  const touchLift = drag?.isTouch ? 18 : 0;

  return (
    <div
      className={styles.game}
      style={{
        '--card-w': `${layout.cardW}px`,
        '--card-h': `${layout.cardH}px`,
      } as React.CSSProperties}
    >
      <header className={styles.hud}>
        <div className={styles.stats}>
          <div><span>SCORE</span><strong ref={scoreValueRef}>{game.score}</strong></div>
          <div><span>MOVES</span><strong>{game.moves}</strong></div>
          <div><span>TIME</span><strong>{formatTime(elapsed)}</strong></div>
          <div><span>BEST</span><strong>{best}</strong></div>
        </div>
        <div className={styles.actions}>
          <div className={styles.modePicker} aria-label="Spider difficulty">
            {([1, 2, 4] as SuitCount[]).map((count) => (
              <button
                className={suitCount === count ? styles.modeActive : ''}
                disabled={status === 'playing' || status === 'paused'}
                key={count}
                onClick={() => chooseSuitCount(count)}
                type="button"
              >
                {count} SUIT{count === 1 ? '' : 'S'}
              </button>
            ))}
          </div>
          <button disabled={history.length === 0 || status !== 'playing'} onClick={undo} type="button">UNDO</button>
          <button onClick={startNewGame} type="button">NEW</button>
          <button disabled={status === 'ready' || status === 'won'} onClick={togglePause} type="button">
            {status === 'paused' ? 'RESUME' : 'PAUSE'}
          </button>
        </div>
      </header>

      <div className={styles.supplyRow}>
        <button
          aria-disabled={!canDeal}
          className={`${styles.stockButton} ${canDeal ? styles.stockReady : ''}`}
          disabled={status !== 'playing' || game.stock.length < COLUMN_COUNT}
          onClick={dealStock}
          ref={stockButtonRef}
          title={game.tableau.some((column) => column.length === 0)
            ? 'Fill every empty column before dealing'
            : 'Deal one card to each column'}
          type="button"
        >
          <span className={styles.stockStack} data-stock-stack="true" ref={stockStackRef}>
            {game.stock.length > 0 ? <CardBack /> : <span className={styles.stockEmpty}>×</span>}
            {game.stock.length > 10 && <CardBack className={styles.stockBackTwo} />}
            {game.stock.length > 20 && <CardBack className={styles.stockBackThree} />}
            <span className={styles.stockCount}>{game.stock.length}</span>
          </span>
          <span className={styles.stockLabel}>
            {game.stock.length > 0 ? `DEAL 10 · ${Math.ceil(game.stock.length / 10)} LEFT` : 'STOCK EMPTY'}
          </span>
        </button>

        <div className={styles.completedArea}>
          <span className={styles.completedLabel}>COMPLETED SEQUENCES</span>
          <div className={styles.completedTray}>
            {Array.from({ length: COMPLETE_COUNT }, (_, index) => {
              const suit = game.completedSuits[index];
              return (
                <div
                  className={`${styles.completedSlot} ${suit ? styles.completedSlotDone : ''}`}
                  data-completed-slot={index}
                  key={index}
                  ref={(el) => {
                    completedSlotRefs.current[index] = el;
                  }}
                >
                  {suit ? (
                    <>
                      <span className={styles.completedKing}>K</span>
                      <SuitIcon suit={suit} size={layout.cardW < 44 ? 10 : 15} />
                      <span className={styles.completedAce}>A</span>
                    </>
                  ) : (
                    <span className={styles.slotNumber}>{String(index + 1).padStart(2, '0')}</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        <span className={styles.completedCount}>{completedCount}/8</span>
      </div>

      <div
        className={`${styles.board} ${selection ? styles.boardSelecting : ''}`}
        data-board-root="true"
        onPointerCancel={onBoardPointerCancel}
        onPointerDown={onBoardPointerDown}
        onPointerMove={onBoardPointerMove}
        onPointerUp={onBoardPointerUp}
        ref={boardRef}
      >
        {game.tableau.map((column, colIndex) => {
          const offsets = getOffsets(column, layout.cardH, layout.tableauH);
          const selectedSource = selection !== null && selection.col === colIndex;
          const dropTarget = selection !== null && selectedCanMove[colIndex];
          const dragHoverTarget = drag?.hoverCol === colIndex;
          return (
            <div
              className={`${styles.column} ${dropTarget ? styles.columnTarget : ''} ${dragHoverTarget ? styles.columnDragHover : ''}`}
              data-column={colIndex}
              key={colIndex}
            >
              {column.length === 0 && (
                <div
                  className={`${styles.emptyColumn} ${dropTarget || dragHoverTarget ? styles.emptyColumnTarget : ''}`}
                  data-empty-col="true"
                >
                  <span>MOVE</span>
                </div>
              )}
              {column.map((card, cardIndex) => {
                const inSelectedRun = selectedSource && selection !== null && cardIndex >= selection.cardIndex;
                const isTargetCard = (dropTarget || dragHoverTarget) && cardIndex === column.length - 1;
                const isHiddenForDrag = Boolean(
                  drag
                  && drag.source.col === colIndex
                  && drag.source.cardIndex <= cardIndex,
                );
                return (
                  <div
                    className={`${styles.cardStack} ${inSelectedRun ? styles.selectedStack : ''} ${isTargetCard ? styles.targetStack : ''}`}
                    data-card-id={card.id}
                    data-card-index={cardIndex}
                    data-column={colIndex}
                    data-face-up={card.faceUp ? 'true' : 'false'}
                    key={card.id}
                    style={{
                      top: `${offsets[cardIndex]}px`,
                      zIndex: cardIndex + 1,
                      opacity: isHiddenForDrag ? 0 : 1,
                    }}
                  >
                    {card.faceUp
                      ? <CardFace card={card} compact={layout.cardW < 48} />
                      : <CardBack />}
                  </div>
                );
              })}
            </div>
          );
        })}

        {drag && (
          <div
            className={styles.dragLayer}
            style={{
              left: `${drag.x - drag.offsetX}px`,
              top: `${drag.y - drag.offsetY - touchLift}px`,
              width: 'var(--card-w)',
              height: `${layout.cardH + Math.max(0, drag.cards.length - 1) * dragStep}px`,
            }}
          >
            {drag.cards.map((card, index) => (
              <div
                className={styles.dragCard}
                data-drag-card-id={card.id}
                key={card.id}
                style={{ top: `${index * dragStep}px`, zIndex: index + 1 }}
              >
                <CardFace card={card} compact={layout.cardW < 48} />
              </div>
            ))}
          </div>
        )}

        {layout.isShortLandscape && notice && (
          <div className={styles.floatingNotice} role="status" aria-live="polite">{notice}</div>
        )}

        {status !== 'playing' && (
          <div className={styles.overlay}>
            {status === 'ready' && (
              <>
                <span className={styles.overlayKicker}>TWO DECKS · TEN COLUMNS</span>
                <h2>SPIDER SOLITAIRE</h2>
                <p>Build eight same-suit sequences from King down to Ace.</p>
                <span className={styles.overlayHint}>DRAG OR TAP A RUN · SPACE DEAL · Z UNDO</span>
                <button onClick={startNewGame} type="button">DEAL THE CARDS</button>
              </>
            )}
            {status === 'paused' && (
              <>
                <span className={styles.overlayKicker}>TABLE PAUSED</span>
                <h2>TAKE YOUR TIME</h2>
                <button onClick={togglePause} type="button">RESUME</button>
                <span className={styles.overlayHint}>PRESS P OR ESC TO RESUME</span>
              </>
            )}
            {status === 'won' && (
              <>
                <span className={styles.overlayKicker}>ALL EIGHT SEQUENCES CLEARED</span>
                <h2>SPIDER SOLITAIRE</h2>
                <p>Score {game.score} · {game.moves} moves · {formatTime(elapsed)}</p>
                <button onClick={startNewGame} type="button">DEAL AGAIN</button>
              </>
            )}
          </div>
        )}
      </div>

      {!layout.isShortLandscape && (
        <div className={styles.notice} role="status" aria-live="polite">
          {notice || (selection ? 'Tap a highlighted column or drag the selected run.' : `${suitCount}-suit Spider · Move any descending same-suit run.`)}
        </div>
      )}

      <div aria-hidden="true" className={styles.flyLayer} ref={flyLayerRef} />
    </div>
  );
};

export default Spider;
