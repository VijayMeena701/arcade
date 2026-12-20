import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ARCADE_PAUSE_EVENT } from '@/components/arcade/mobile';
import {
  applyMove,
  buildSolutionMap,
  canMove,
  cloneGame,
  collectSafeFoundationMoves,
  countEmptyColumns,
  countEmptyFreeCells,
  dealSolvableGame,
  findFoundationDestination,
  findHintMoves,
  findLastSolvableOffset,
  findSafeFoundationMove,
  gameFingerprint,
  isGameWon,
  isOrderedSequence,
  isRed,
  isValidGame,
  movableCards,
  moveBlockReason,
  sameDestination,
  sameSource,
  solveFreeCell,
  sourceAsDestination,
  COLUMN_COUNT,
  TOTAL_CARDS,
  type Card,
  type Destination,
  type GameState,
  type HintMove,
  type Source,
  type Suit,
} from './logic';
import styles from './FreeCell.module.css';

type Status = 'ready' | 'playing' | 'paused' | 'won';

interface Selection {
  source: Source;
}

interface HintState {
  move: HintMove;
  index: number;
  total: number;
}

interface DragView {
  source: Source;
  cards: Card[];
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
  isTouch: boolean;
  hover: Destination | null;
}

type TapTarget =
  | { kind: 'card'; source: Source; dest: Destination }
  | { kind: 'tableau'; col: number }
  | { kind: 'freeCell'; index: number }
  | { kind: 'foundation'; index: number }
  | { kind: 'board' };

interface PointerDraft {
  pointerId: number;
  pointerType: string;
  target: TapTarget;
  source: Source | null;
  startX: number;
  startY: number;
  offsetX: number;
  offsetY: number;
  moved: boolean;
}

interface LayoutMetrics {
  cardW: number;
  cardH: number;
  tableauH: number;
  gap: number;
  rowGap: number;
  isShortLandscape: boolean;
}

interface SavedGame {
  version: number;
  game: GameState;
  elapsed: number;
  status: 'playing' | 'won';
}

interface PendingAnim {
  rects: Map<string, DOMRect>;
}

const RANK_LABEL = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SAVE_KEY = 'arcade-freecell-save-v1';
const SAVE_VERSION = 1;
const BEST_KEY = 'arcade-best-freecell';

type PipPos = [number, number, boolean?];
const PIP_LAYOUTS: Record<number, PipPos[]> = {
  2: [[50, 20], [50, 80, true]],
  3: [[50, 18], [50, 50], [50, 82, true]],
  4: [[29, 20], [71, 20], [29, 80, true], [71, 80, true]],
  5: [[29, 20], [71, 20], [50, 50], [29, 80, true], [71, 80, true]],
  6: [[29, 18], [71, 18], [29, 50], [71, 50], [29, 82, true], [71, 82, true]],
  7: [[29, 18], [71, 18], [50, 34], [29, 50], [71, 50], [29, 82, true], [71, 82, true]],
  8: [[29, 18], [71, 18], [50, 34], [29, 50], [71, 50], [50, 66, true], [29, 82, true], [71, 82, true]],
  9: [
    [29, 15], [71, 15], [29, 38], [71, 38], [50, 50],
    [29, 62, true], [71, 62, true], [29, 85, true], [71, 85, true],
  ],
  10: [
    [29, 15], [71, 15], [50, 27], [29, 38], [71, 38],
    [29, 62, true], [71, 62, true], [50, 73, true], [29, 85, true], [71, 85, true],
  ],
};

const SuitIcon = ({ suit, size }: { suit: Suit; size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    {suit === 'spades' && (
      <path d="M12 1.8C8.4 6.2 3.2 10 3.2 14.3c0 2.7 2.1 4.6 4.6 4.6 1.5 0 2.7-.6 3.3-1.6-.2 2-.9 3.6-2.4 4.9h6.6c-1.5-1.3-2.2-2.9-2.4-4.9.6 1 1.8 1.6 3.3 1.6 2.5 0 4.6-1.9 4.6-4.6C20.8 10 15.6 6.2 12 1.8z" />
    )}
    {suit === 'hearts' && (
      <path d="M12 21.6S3 15.7 3 9.3C3 5.8 5.7 3.4 8.7 3.4c1.7 0 3 .9 3.3 2.1.3-1.2 1.6-2.1 3.3-2.1 3 0 5.7 2.4 5.7 5.9 0 6.4-9 12.3-9 12.3z" />
    )}
    {suit === 'clubs' && (
      <>
        <circle cx="12" cy="7" r="4.3" />
        <circle cx="7" cy="13.6" r="4.3" />
        <circle cx="17" cy="13.6" r="4.3" />
        <path d="M10.4 13.2h3.2c-.3 3.3.3 6.2 2.4 8.6H8c2.1-2.4 2.7-5.3 2.4-8.6z" />
      </>
    )}
    {suit === 'diamonds' && (
      <path d="M12 1.8 21.2 12 12 22.2 2.8 12z" />
    )}
  </svg>
);

const AceGraphic = ({ suit, size }: { suit: Suit; size: number }) => {
  const accent = isRed(suit) ? '#dfaa38' : '#d4a338';
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <circle cx="32" cy="32" r="26" stroke={accent} strokeOpacity="0.48" strokeWidth="1.4" strokeDasharray="2.5 3.5" />
      <path
        d="M32 4 56 32 32 60 8 32Z"
        stroke="currentColor"
        strokeOpacity="0.14"
        strokeWidth="1.2"
      />
      {suit === 'spades' && (
        <g>
          <path
            d="M32 10C23.5 20.6 13.5 29 13.5 38.2c0 5.9 4.5 10 9.9 10 3.3 0 6-1.4 7.3-3.7-.4 4.1-2 7.5-5.1 10.1h12.8c-3.1-2.6-4.7-6-5.1-10.1 1.3 2.3 4 3.7 7.3 3.7 5.4 0 9.9-4.1 9.9-10C50.5 29 40.5 20.6 32 10Z"
            fill="currentColor"
          />
          <path
            d="M32 23.5 36.6 33 32 41.5 27.4 33Z"
            fill={accent}
          />
          <circle cx="32" cy="32.8" r="1.8" fill="#fffdf7" />
        </g>
      )}
      {suit === 'hearts' && (
        <g>
          <path
            d="M32 53.5S12 40.8 12 26.2C12 18.6 17.8 13.2 24.4 13.2c3.8 0 6.5 2 7.6 4.7 1.1-2.7 3.8-4.7 7.6-4.7C46.2 13.2 52 18.6 52 26.2 52 40.8 32 53.5 32 53.5Z"
            fill="currentColor"
          />
          <path
            d="M21 21c-2.6 1.5-3.9 4.1-3.6 7.4"
            stroke="#fffdf7"
            strokeOpacity="0.55"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path d="M32 26.5 35.5 32 32 37.5 28.5 32Z" fill={accent} fillOpacity="0.72" />
        </g>
      )}
      {suit === 'clubs' && (
        <g fill="currentColor">
          <circle cx="32" cy="20.5" r="9.4" />
          <circle cx="21" cy="34.5" r="9.4" />
          <circle cx="43" cy="34.5" r="9.4" />
          <path d="M28.6 33.8h6.8c-.6 7.1.7 13.2 5.4 18.4H23.2c4.7-5.2 6-11.3 5.4-18.4Z" />
          <circle cx="32" cy="31.5" r="3.4" fill={accent} />
        </g>
      )}
      {suit === 'diamonds' && (
        <g>
          <path d="M32 9 52 32 32 55 12 32Z" fill="currentColor" />
          <path d="M32 15.5 45.5 32 32 48.5 18.5 32Z" stroke="#fffdf7" strokeOpacity="0.45" strokeWidth="1.4" />
          <path d="M32 22.5 39.5 32 32 41.5 24.5 32Z" fill={accent} fillOpacity="0.75" />
        </g>
      )}
    </svg>
  );
};

const CourtGraphic = ({
  suit,
  rank,
  width,
  height,
}: {
  suit: Suit;
  rank: number;
  width: number;
  height: number;
}) => {
  const red = isRed(suit);
  const cloth = red ? '#9f1d2c' : '#1f3b57';
  const gold = '#daa428';
  const goldLight = '#f6da84';
  const goldDeep = '#8a610c';

  return (
    <svg width={width} height={height} viewBox="0 0 64 76" fill="none" aria-hidden="true">
      {rank === 13 && (
        <g>
          {/* Crossed royal sword & scepter behind shield */}
          <path d="M14 58 50 20" stroke="#536679" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M50 58 14 20" stroke={goldDeep} strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="14" cy="20" r="3.2" fill={gold} stroke={goldDeep} strokeWidth="1" />
          <path d="M11.5 52.5 19.5 60.5" stroke={gold} strokeWidth="2.8" strokeLinecap="round" />
          {/* Imperial 5-point crown */}
          <path
            d="M15 26 12 13l11 7 9-12 9 12 11-7-3 13H15Z"
            fill={gold}
            stroke={goldDeep}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <rect x="15" y="25.5" width="34" height="4.8" rx="1.5" fill={goldLight} stroke={goldDeep} strokeWidth="1.2" />
          <circle cx="32" cy="7" r="2.2" fill="currentColor" />
          <circle cx="22" cy="27.9" r="1.4" fill="currentColor" />
          <circle cx="32" cy="27.9" r="1.7" fill={cloth} />
          <circle cx="42" cy="27.9" r="1.4" fill="currentColor" />
          {/* Royal mantle & chest crest */}
          <path
            d="M14 35h36l-3.5 23.5c-1.4 7.4-8.2 12-14.5 13.5-6.3-1.5-13.1-6.1-14.5-13.5L14 35Z"
            fill={cloth}
            stroke={gold}
            strokeWidth="2"
          />
          <path d="M17.5 38.5h29L43.5 57C42.3 62.6 37 66.4 32 67.8 27 66.4 21.7 62.6 20.5 57l-3-18.5Z" fill="#fffdf7" />
        </g>
      )}
      {rank === 12 && (
        <g>
          {/* Regal twin laurel arcs */}
          <path d="M14 54C9 42 10 29 17 22" stroke={gold} strokeWidth="1.8" strokeLinecap="round" strokeDasharray="3 2.5" />
          <path d="M50 54c5-12 4-25-3-32" stroke={gold} strokeWidth="1.8" strokeLinecap="round" strokeDasharray="3 2.5" />
          {/* Jeweled Queen coronet */}
          <path
            d="M17 27 15 15l9.5 6.5L32 9l7.5 12.5L49 15l-2 12H17Z"
            fill={goldLight}
            stroke={goldDeep}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <circle cx="15" cy="14" r="2" fill={gold} stroke={goldDeep} strokeWidth="0.9" />
          <circle cx="32" cy="8" r="2.4" fill="currentColor" />
          <circle cx="49" cy="14" r="2" fill={gold} stroke={goldDeep} strokeWidth="0.9" />
          <rect x="17" y="26.5" width="30" height="4.2" rx="2" fill={gold} stroke={goldDeep} strokeWidth="1.1" />
          {/* Sovereign rosette medallion */}
          <circle cx="32" cy="51.5" r="18" fill={cloth} stroke={gold} strokeWidth="2" />
          <circle cx="32" cy="51.5" r="13.8" fill="#fffdf7" stroke={goldLight} strokeWidth="1.2" />
        </g>
      )}
      {rank === 11 && (
        <g>
          {/* Diagonal halberd / knight lance */}
          <path d="M15 62 49 13" stroke="#536679" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M46 11 54 9l-2 9-6-7Z" fill={gold} stroke={goldDeep} strokeWidth="1.1" strokeLinejoin="round" />
          {/* Plumed cavalier beret */}
          <path
            d="M20 22c3-8 14-12 24-8 2 4-3 9-12 9H20Z"
            fill={cloth}
            stroke={goldDeep}
            strokeWidth="1.3"
          />
          <path d="M22 15c-5-2-9 1-10 6 4-1 8 0 11 2" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          <rect x="19" y="22.5" width="26" height="4.2" rx="2" fill={gold} stroke={goldDeep} strokeWidth="1.1" />
          {/* Heraldic knight shield */}
          <path
            d="M17 33h30v17c0 10.5-6.8 17.4-15 20.5C23.8 67.4 17 60.5 17 50V33Z"
            fill="#fffdf7"
            stroke={cloth}
            strokeWidth="2.4"
          />
          <path d="M19 35.5h26V40H19z" fill={gold} fillOpacity="0.4" />
        </g>
      )}
      {/* Center suit inlay inside all three court crests */}
      <g transform="translate(22 42) scale(0.8333)" fill="currentColor">
        {suit === 'spades' && (
          <path d="M12 1.8C8.4 6.2 3.2 10 3.2 14.3c0 2.7 2.1 4.6 4.6 4.6 1.5 0 2.7-.6 3.3-1.6-.2 2-.9 3.6-2.4 4.9h6.6c-1.5-1.3-2.2-2.9-2.4-4.9.6 1 1.8 1.6 3.3 1.6 2.5 0 4.6-1.9 4.6-4.6C20.8 10 15.6 6.2 12 1.8z" />
        )}
        {suit === 'hearts' && (
          <path d="M12 21.6S3 15.7 3 9.3C3 5.8 5.7 3.4 8.7 3.4c1.7 0 3 .9 3.3 2.1.3-1.2 1.6-2.1 3.3-2.1 3 0 5.7 2.4 5.7 5.9 0 6.4-9 12.3-9 12.3z" />
        )}
        {suit === 'clubs' && (
          <>
            <circle cx="12" cy="7" r="4.3" />
            <circle cx="7" cy="13.6" r="4.3" />
            <circle cx="17" cy="13.6" r="4.3" />
            <path d="M10.4 13.2h3.2c-.3 3.3.3 6.2 2.4 8.6H8c2.1-2.4 2.7-5.3 2.4-8.6z" />
          </>
        )}
        {suit === 'diamonds' && (
          <path d="M12 1.8 21.2 12 12 22.2 2.8 12z" />
        )}
      </g>
    </svg>
  );
};

const CardFace = ({
  card,
  cardW,
  cardH,
  className = '',
}: {
  card: Card;
  cardW: number;
  cardH: number;
  className?: string;
}) => {
  const rank = RANK_LABEL[card.rank];
  const pips = PIP_LAYOUTS[card.rank];
  const red = isRed(card.suit);
  const compact = cardW < 60;
  const ultraCompact = cardW < 48;
  const rankNeedsUnderline = card.rank === 6 || card.rank === 9;
  const cornerSuitSize = ultraCompact ? 8 : compact ? 9 : Math.max(9, Math.min(12, Math.round(cardW * 0.135)));
  const pipSize = Math.max(8, Math.min(14, Math.round(cardW * 0.155)));
  const insetY = compact ? Math.max(15, Math.round(cardH * 0.24)) : Math.max(18, Math.round(cardH * 0.185));
  const insetX = compact ? 3 : Math.max(6, Math.round(cardW * 0.085));

  return (
    <div
      className={`${styles.cardFace} ${red ? styles.cardRed : styles.cardBlack} ${compact ? styles.cardCompact : ''} ${ultraCompact ? styles.cardUltraCompact : ''} ${className}`}
      style={{
        '--card-inset-y': `${insetY}px`,
        '--card-inset-x': `${insetX}px`,
      } as React.CSSProperties}
    >
      <div className={styles.cornerTop}>
        <span className={`${styles.rankText} ${card.rank === 10 ? styles.rankTen : ''} ${rankNeedsUnderline ? styles.rankUnderlined : ''}`}>
          {rank}
        </span>
        {!ultraCompact && <SuitIcon suit={card.suit} size={cornerSuitSize} />}
      </div>
      <div className={styles.cornerTopSuit}>
        <SuitIcon suit={card.suit} size={ultraCompact ? 9 : cornerSuitSize} />
      </div>

      {card.rank === 1 && (
        <div className={styles.cardBodyFrame}>
          <div className={styles.centerSuit}>
            <AceGraphic
              suit={card.suit}
              size={Math.max(20, Math.min(48, Math.round(cardW * 0.56)))}
            />
          </div>
        </div>
      )}

      {card.rank >= 2 && card.rank <= 10 && pips && !compact && (
        <div className={styles.cardBodyFrame}>
          <div className={styles.pipField}>
            {pips.map(([left, top, flipped], index) => (
              <span
                className={`${styles.pip} ${flipped ? styles.pipFlipped : ''}`}
                key={index}
                style={{ left: `${left}%`, top: `${top}%` }}
              >
                <SuitIcon suit={card.suit} size={pipSize} />
              </span>
            ))}
          </div>
        </div>
      )}

      {card.rank >= 2 && card.rank <= 10 && compact && (
        <div className={styles.cardBodyFrame}>
          <div className={styles.compactCenterBadge}>
            <span className={`${styles.compactCenterRank} ${rankNeedsUnderline ? styles.rankUnderlined : ''}`}>{rank}</span>
            <SuitIcon suit={card.suit} size={Math.max(10, Math.round(cardW * 0.27))} />
          </div>
        </div>
      )}

      {card.rank >= 11 && (
        <div className={`${styles.courtFrame} ${red ? styles.courtRed : ''}`}>
          <CourtGraphic
            suit={card.suit}
            rank={card.rank}
            width={Math.max(22, Math.min(54, Math.round(cardW * 0.62)))}
            height={Math.max(26, Math.min(64, Math.round(cardH * 0.54)))}
          />
          {!compact && <span className={styles.courtBadge}>{rank}</span>}
        </div>
      )}

      {!compact && (
        <div className={styles.cornerBottom}>
          <span className={`${styles.rankText} ${card.rank === 10 ? styles.rankTen : ''} ${rankNeedsUnderline ? styles.rankUnderlined : ''}`}>
            {rank}
          </span>
          <SuitIcon suit={card.suit} size={cornerSuitSize} />
        </div>
      )}
    </div>
  );
};

const formatTime = (seconds: number) => {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
};

const getOffsets = (column: Card[], cardH: number, tableauH: number): number[] => {
  const visibleBeforeEnd = Math.max(0, column.length - 1);
  const baseStep = Math.max(19, Math.round(cardH * 0.26));
  const available = Math.max(16, tableauH - cardH - 4);
  const needed = visibleBeforeEnd * baseStep;
  const scale = needed > available ? available / needed : 1;
  const step = Math.max(8, baseStep * scale);
  const offsets: number[] = [];
  let top = 0;

  column.forEach((_, index) => {
    offsets.push(top);
    if (index < column.length - 1) top += step;
  });
  return offsets;
};

const readBest = (): number => {
  if (typeof window === 'undefined') return 0;
  try {
    return Number(window.localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
};

const loadSavedGame = (): SavedGame | null => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Partial<SavedGame>;
    if (
      saved.version !== SAVE_VERSION
      || !isValidGame(saved.game)
      || (saved.status !== 'playing' && saved.status !== 'won')
    ) return null;

    const game = cloneGame(saved.game);
    game.score = Math.max(0, Math.floor(game.score));
    game.moves = Math.max(0, Math.floor(game.moves));
    return {
      version: SAVE_VERSION,
      game,
      elapsed: typeof saved.elapsed === 'number' && Number.isFinite(saved.elapsed)
        ? Math.max(0, Math.floor(saved.elapsed))
        : 0,
      status: isGameWon(game) ? 'won' : 'playing',
    };
  } catch {
    return null;
  }
};

const parseIndex = (value: string | undefined): number => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : -1;
};

const readTapTarget = (target: HTMLElement): TapTarget => {
  const cardEl = target.closest<HTMLElement>('[data-card-id]');
  if (cardEl) {
    const zone = cardEl.dataset.zone;
    if (zone === 'tableau') {
      const col = parseIndex(cardEl.dataset.column);
      const cardIndex = parseIndex(cardEl.dataset.cardIndex);
      if (col >= 0 && cardIndex >= 0) {
        return {
          kind: 'card',
          source: { kind: 'tableau', col, cardIndex },
          dest: { kind: 'tableau', col },
        };
      }
    } else if (zone === 'freeCell') {
      const index = parseIndex(cardEl.dataset.cellIndex);
      if (index >= 0) {
        return {
          kind: 'card',
          source: { kind: 'freeCell', index },
          dest: { kind: 'freeCell', index },
        };
      }
    } else if (zone === 'foundation') {
      const index = parseIndex(cardEl.dataset.foundationIndex);
      if (index >= 0) {
        return {
          kind: 'card',
          source: { kind: 'foundation', index },
          dest: { kind: 'foundation', index },
        };
      }
    }
  }

  const zoneEl = target.closest<HTMLElement>('[data-cell-index], [data-foundation-index], [data-column]');
  if (!zoneEl) return { kind: 'board' };
  if (zoneEl.dataset.cellIndex !== undefined) {
    const index = parseIndex(zoneEl.dataset.cellIndex);
    return index >= 0 ? { kind: 'freeCell', index } : { kind: 'board' };
  }
  if (zoneEl.dataset.foundationIndex !== undefined) {
    const index = parseIndex(zoneEl.dataset.foundationIndex);
    return index >= 0 ? { kind: 'foundation', index } : { kind: 'board' };
  }
  const col = parseIndex(zoneEl.dataset.column);
  return col >= 0 ? { kind: 'tableau', col } : { kind: 'board' };
};

const destinationForTarget = (target: TapTarget): Destination | null => {
  if (target.kind === 'card') return target.dest;
  if (target.kind === 'tableau') return { kind: 'tableau', col: target.col };
  if (target.kind === 'freeCell') return { kind: 'freeCell', index: target.index };
  if (target.kind === 'foundation') return { kind: 'foundation', index: target.index };
  return null;
};

const destinationFromElement = (element: Element): Destination | null => {
  const zoneEl = element.closest<HTMLElement>('[data-cell-index], [data-foundation-index], [data-column]');
  if (!zoneEl) return null;
  if (zoneEl.dataset.cellIndex !== undefined) {
    const index = parseIndex(zoneEl.dataset.cellIndex);
    return index >= 0 ? { kind: 'freeCell', index } : null;
  }
  if (zoneEl.dataset.foundationIndex !== undefined) {
    const index = parseIndex(zoneEl.dataset.foundationIndex);
    return index >= 0 ? { kind: 'foundation', index } : null;
  }
  const col = parseIndex(zoneEl.dataset.column);
  return col >= 0 ? { kind: 'tableau', col } : null;
};

const destinationAtPoint = (x: number, y: number): Destination | null => {
  for (const element of document.elementsFromPoint(x, y)) {
    const destination = destinationFromElement(element);
    if (destination) return destination;
  }
  return null;
};

const FreeCell = () => {
  const [initialBoot] = useState<{ saved: SavedGame | null; dealt: { game: GameState; plan: HintMove[] } | null }>(() => {
    const saved = loadSavedGame();
    if (saved) return { saved, dealt: null };
    return { saved: null, dealt: dealSolvableGame() };
  });
  const [game, setGame] = useState<GameState>(() => initialBoot.saved?.game ?? initialBoot.dealt!.game);
  const [status, setStatus] = useState<Status>(() => initialBoot.saved?.status ?? 'ready');
  const [elapsed, setElapsed] = useState(() => initialBoot.saved?.elapsed ?? 0);
  const [history, setHistory] = useState<GameState[]>([]);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [hint, setHint] = useState<HintState | null>(null);
  const [drag, setDrag] = useState<DragView | null>(null);
  const [notice, setNotice] = useState('');
  const [snapTick, setSnapTick] = useState(0);
  const [best, setBest] = useState(() => readBest());
  const [layout, setLayout] = useState<LayoutMetrics>({
    cardW: 76,
    cardH: 106,
    tableauH: 360,
    gap: 8,
    rowGap: 12,
    isShortLandscape: false,
  });

  const gameRef = useRef(game);
  const statusRef = useRef(status);
  const historyRef = useRef(history);
  const selectionRef = useRef(selection);
  const hintRef = useRef(hint);
  const elapsedRef = useRef(elapsed);
  const bestRef = useRef(best);
  const solutionMapRef = useRef<Map<string, HintMove>>(
    initialBoot.dealt ? buildSolutionMap(initialBoot.dealt.game, initialBoot.dealt.plan) : new Map(),
  );
  const pointerRef = useRef<PointerDraft | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const pendingAnimRef = useRef<PendingAnim | null>(null);
  const activeAnimsRef = useRef<Animation[]>([]);
  const animTimersRef = useRef<number[]>([]);
  const noticeTimerRef = useRef<number | null>(null);

  const cleanupAnimations = useCallback(() => {
    for (const timer of animTimersRef.current) window.clearTimeout(timer);
    animTimersRef.current = [];
    for (const anim of activeAnimsRef.current) {
      try { anim.cancel(); } catch { /* ignore */ }
    }
    activeAnimsRef.current = [];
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

  const setHistorySync = useCallback((updater: GameState[] | ((items: GameState[]) => GameState[])) => {
    setHistory((previous) => {
      const next = typeof updater === 'function' ? updater(previous) : updater;
      historyRef.current = next;
      return next;
    });
  }, []);

  const setSelectionSync = useCallback((next: Selection | null) => {
    selectionRef.current = next;
    setSelection(next);
  }, []);

  const setHintSync = useCallback((next: HintState | null) => {
    hintRef.current = next;
    setHint(next);
  }, []);

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(''), 2400);
  }, []);

  const updateBest = useCallback((score: number) => {
    if (score <= bestRef.current) return;
    bestRef.current = score;
    setBest(score);
    try {
      window.localStorage.setItem(BEST_KEY, String(score));
    } catch {
      // The run remains playable if storage is unavailable.
    }
  }, []);

  const captureSnapshot = useCallback(() => {
    const rects = new Map<string, DOMRect>();
    boardRef.current?.querySelectorAll<HTMLElement>('[data-card-id]').forEach((el) => {
      const id = el.dataset.cardId;
      if (id) rects.set(id, el.getBoundingClientRect());
    });
    document.querySelectorAll<HTMLElement>('[data-drag-card-id]').forEach((el) => {
      const id = el.dataset.dragCardId;
      if (id) rects.set(id, el.getBoundingClientRect());
    });
    pendingAnimRef.current = { rects };
  }, []);

  useEffect(() => {
    gameRef.current = game;
  }, [game]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    historyRef.current = history;
  }, [history]);

  useEffect(() => {
    selectionRef.current = selection;
  }, [selection]);

  useEffect(() => {
    hintRef.current = hint;
  }, [hint]);

  useEffect(() => {
    elapsedRef.current = elapsed;
  }, [elapsed]);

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
      game,
      elapsed,
      status: status === 'won' ? 'won' : 'playing',
    };
    try {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(saved));
    } catch {
      // Do not block a game when local storage is full or disabled.
    }
  }, [elapsed, game, status]);

  useLayoutEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const measure = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const isShortLandscape = vh <= 520 && vw > vh;
      const gap = vw <= 390 ? 3 : vw <= 640 ? 4 : isShortLandscape ? 5 : 8;
      const rowGap = isShortLandscape ? gap + 2 : gap + 5;
      const computed = window.getComputedStyle(board);
      const horizontalPadding = parseFloat(computed.paddingLeft) + parseFloat(computed.paddingRight);
      const verticalPadding = parseFloat(computed.paddingTop) + parseFloat(computed.paddingBottom);
      const availWidth = Math.max(240, board.clientWidth - horizontalPadding);
      const availHeight = Math.max(120, board.clientHeight - verticalPadding);
      const maxCardW = Math.floor((availWidth - gap * (COLUMN_COUNT - 1)) / COLUMN_COUNT);
      const maxCardHByWidth = Math.round(maxCardW * 1.4);
      const maxCardHByHeight = Math.max(
        42,
        Math.floor((availHeight - rowGap) * (isShortLandscape ? 0.32 : 0.34)),
      );
      const cardH = Math.max(42, Math.min(126, maxCardHByWidth, maxCardHByHeight));
      const cardW = Math.max(30, Math.floor(cardH * (5 / 7)));
      const tableauH = Math.max(90, availHeight - cardH - rowGap);

      setLayout((current) => {
        const next: LayoutMetrics = { cardW, cardH, tableauH, gap, rowGap, isShortLandscape };
        return current.cardW === next.cardW
          && current.cardH === next.cardH
          && current.tableauH === next.tableauH
          && current.gap === next.gap
          && current.rowGap === next.rowGap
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
    if (!board) return;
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

    board.querySelectorAll<HTMLElement>('[data-card-id]').forEach((el) => {
      const id = el.dataset.cardId;
      if (!id) return;
      const previousRect = pending.rects.get(id);
      const currentRect = el.getBoundingClientRect();
      if (!previousRect) {
        const anim = el.animate(
          [
            { transform: 'scale(0.86)', opacity: 0.2 },
            { transform: 'scale(1)', opacity: 1 },
          ],
          { duration: 180, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        );
        registerAnim(anim, 320);
        return;
      }

      const dx = previousRect.left - currentRect.left;
      const dy = previousRect.top - currentRect.top;
      if (Math.hypot(dx, dy) <= 2) return;
      el.dataset.animating = 'true';
      const anim = el.animate(
        [
          { transform: `translate(${dx}px, ${dy}px) scale(1.03)` },
          { transform: 'translate(0px, 0px) scale(1)' },
        ],
        { duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
      registerAnim(anim, 380, () => {
        delete el.dataset.animating;
      });
    });
  }, [cleanupAnimations, game, snapTick]);

  const commitMove = useCallback((previous: GameState, next: GameState) => {
    captureSnapshot();
    setHistorySync((items) => [...items.slice(-99), cloneGame(previous)]);
    setSelectionSync(null);
    setHintSync(null);
    setDrag(null);
    pointerRef.current = null;

    let finalState = next;
    if (isGameWon(next)) {
      const bonus = Math.max(200, Math.round(25000 / Math.max(30, elapsedRef.current)));
      finalState = { ...next, score: next.score + bonus };
    }
    setGameSync(finalState);
    updateBest(finalState.score);
    setStatusSync(isGameWon(finalState) ? 'won' : 'playing');
  }, [captureSnapshot, setGameSync, setHintSync, setHistorySync, setSelectionSync, setStatusSync, updateBest]);

  const moveCards = useCallback((source: Source, dest: Destination): boolean => {
    if (statusRef.current !== 'playing') return false;
    const previous = gameRef.current;
    const next = applyMove(previous, source, dest);
    if (!next) {
      showNotice(moveBlockReason(previous, source, dest));
      return false;
    }
    commitMove(previous, next);
    return true;
  }, [commitMove, showNotice]);

  const autoMoveSource = useCallback((source: Source): boolean => {
    if (source.kind === 'foundation') return false;
    const current = gameRef.current;
    const cards = movableCards(current, source);
    if (!cards) return false;

    if (cards.length === 1) {
      const foundationIndex = findFoundationDestination(current, cards[0]);
      if (foundationIndex !== null && canMove(current, source, { kind: 'foundation', index: foundationIndex })) {
        return moveCards(source, { kind: 'foundation', index: foundationIndex });
      }
    }

    for (let col = 0; col < COLUMN_COUNT; col++) {
      if (source.kind === 'tableau' && source.col === col) continue;
      if (current.tableau[col].length === 0) continue;
      if (canMove(current, source, { kind: 'tableau', col })) {
        return moveCards(source, { kind: 'tableau', col });
      }
    }
    for (let col = 0; col < COLUMN_COUNT; col++) {
      if (source.kind === 'tableau' && source.col === col) continue;
      if (current.tableau[col].length !== 0) continue;
      if (source.kind === 'tableau' && source.cardIndex === 0) continue;
      if (canMove(current, source, { kind: 'tableau', col })) {
        return moveCards(source, { kind: 'tableau', col });
      }
    }
    return false;
  }, [moveCards]);

  const handleTap = useCallback((target: TapTarget) => {
    if (statusRef.current !== 'playing') return;
    if (hintRef.current) setHintSync(null);
    const current = gameRef.current;
    const selected = selectionRef.current;
    const dest = destinationForTarget(target);

    if (selected && dest && !sameDestination(sourceAsDestination(selected.source), dest)) {
      if (canMove(current, selected.source, dest)) {
        if (moveCards(selected.source, dest)) return;
      } else if (target.kind !== 'card') {
        showNotice(moveBlockReason(current, selected.source, dest));
        setSelectionSync(null);
        return;
      }
    }

    if (target.kind === 'card') {
      if (selected && sameSource(selected.source, target.source)) {
        if (!autoMoveSource(target.source)) setSelectionSync(null);
        return;
      }
      if (movableCards(current, target.source)) {
        setSelectionSync({ source: target.source });
        return;
      }
      if (target.source.kind === 'tableau') {
        const column = current.tableau[target.source.col];
        const cards = column.slice(target.source.cardIndex);
        showNotice(isOrderedSequence(cards)
          ? 'That sequence cannot move right now'
          : 'That stack is not a descending alternating sequence');
      }
    }
    setSelectionSync(null);
  }, [autoMoveSource, moveCards, setHintSync, setSelectionSync, showNotice]);

  const undo = useCallback(() => {
    if (statusRef.current !== 'playing' || historyRef.current.length === 0) return;
    const previous = historyRef.current[historyRef.current.length - 1];
    const restored = cloneGame(previous);
    captureSnapshot();
    setHistorySync((items) => items.slice(0, -1));
    setGameSync(restored);
    setSelectionSync(null);
    setHintSync(null);
    setDrag(null);
    pointerRef.current = null;
    setStatusSync('playing');
  }, [captureSnapshot, setGameSync, setHintSync, setHistorySync, setSelectionSync, setStatusSync]);

  const showHint = useCallback(() => {
    if (statusRef.current !== 'playing') return;
    const current = gameRef.current;
    const currentHash = gameFingerprint(current);
    const recentStates = new Set(historyRef.current.slice(-24).map(gameFingerprint));

    let winningMove = solutionMapRef.current.get(currentHash) ?? null;
    let solvedCurrent = winningMove !== null;
    if (!winningMove) {
      const plan = solveFreeCell(current);
      if (plan && plan.length > 0) {
        solutionMapRef.current = buildSolutionMap(current, plan);
        winningMove = plan[0];
        solvedCurrent = true;
      }
    }

    const fallbackHints = findHintMoves(current, recentStates);
    const hints: HintMove[] = winningMove
      ? [
          winningMove,
          ...fallbackHints.filter(
            (item) => !(sameSource(item.source, winningMove!.source) && sameDestination(item.dest, winningMove!.dest)),
          ),
        ]
      : fallbackHints;

    setSelectionSync(null);
    if (hints.length === 0) {
      setHintSync(null);
      const undoOffset = !solvedCurrent ? findLastSolvableOffset(historyRef.current) : null;
      if (undoOffset !== null) {
        showNotice(
          `Board looks stuck — press UNDO (Z) ${undoOffset === 1 ? 'once' : `${undoOffset}×`} to return to a winning line`,
        );
      } else {
        const anyStateless = findHintMoves(current).length > 0;
        showNotice(
          anyStateless
            ? 'No productive moves left — undo or start a new deal'
            : 'No legal moves left — undo or start a new deal',
        );
      }
      return;
    }

    const previous = hintRef.current;
    const nextIndex = previous ? (previous.index + 1) % hints.length : 0;
    const move = hints[nextIndex];
    setHintSync({ move, index: nextIndex, total: hints.length });

    const undoOffset = !solvedCurrent ? findLastSolvableOffset(historyRef.current) : null;
    if (undoOffset !== null) {
      showNotice(
        `Line looks stuck — UNDO (Z) ${undoOffset === 1 ? '1×' : `${undoOffset}×`} to win, or try ${move.reason}`,
      );
      return;
    }

    const label = hints.length > 1
      ? `Hint ${nextIndex + 1}/${hints.length}: ${move.reason}`
      : `Hint: ${move.reason}`;
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
    if (layout.isShortLandscape) showNotice(label);
    else setNotice('');
  }, [layout.isShortLandscape, setHintSync, setSelectionSync, showNotice]);

  const runAutoFoundation = useCallback(() => {
    if (statusRef.current !== 'playing') return;
    const previous = gameRef.current;
    const result = collectSafeFoundationMoves(previous);
    if (result.count === 0) {
      showNotice('No safe foundation moves yet');
      return;
    }
    commitMove(previous, result.game);
    showNotice(result.count === 1 ? 'Moved 1 safe card' : `Moved ${result.count} safe cards`);
  }, [commitMove, showNotice]);

  const startNewGame = useCallback(() => {
    captureSnapshot();
    const { game: next, plan } = dealSolvableGame();
    solutionMapRef.current = buildSolutionMap(next, plan);
    setGameSync(next);
    setHistorySync([]);
    setSelectionSync(null);
    setHintSync(null);
    setDrag(null);
    pointerRef.current = null;
    setElapsed(0);
    setNotice('');
    setStatusSync('playing');
  }, [captureSnapshot, setGameSync, setHintSync, setHistorySync, setSelectionSync, setStatusSync]);

  const togglePause = useCallback(() => {
    if (statusRef.current === 'playing') {
      cleanupAnimations();
      setSelectionSync(null);
      setHintSync(null);
      setDrag(null);
      pointerRef.current = null;
      setStatusSync('paused');
    } else if (statusRef.current === 'paused') {
      setStatusSync('playing');
    }
  }, [cleanupAnimations, setHintSync, setSelectionSync, setStatusSync]);

  const onBoardPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (statusRef.current !== 'playing' || event.button !== 0 || pointerRef.current !== null) return;
    const target = readTapTarget(event.target as HTMLElement);
    const current = gameRef.current;
    const selected = selectionRef.current;
    const dest = destinationForTarget(target);
    const selectedCanDrop = selected !== null
      && dest !== null
      && !sameDestination(sourceAsDestination(selected.source), dest)
      && canMove(current, selected.source, dest);
    const source = !selectedCanDrop && target.kind === 'card' && movableCards(current, target.source)
      ? target.source
      : null;

    const cardElement = (event.target as HTMLElement).closest<HTMLElement>('[data-card-id]');
    const rect = cardElement?.getBoundingClientRect();
    pointerRef.current = {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      target,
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
    if (selectionRef.current) setSelectionSync(null);
    if (hintRef.current) setHintSync(null);

    const cards = movableCards(gameRef.current, pending.source);
    if (!cards) return;
    const destination = destinationAtPoint(event.clientX, event.clientY);
    const hover = destination && canMove(gameRef.current, pending.source, destination)
      ? destination
      : null;

    setDrag({
      source: pending.source,
      cards,
      x: event.clientX,
      y: event.clientY,
      offsetX: pending.offsetX,
      offsetY: pending.offsetY,
      isTouch: pending.pointerType === 'touch',
      hover,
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
      handleTap(pending.target);
      return;
    }
    if (!pending.source) {
      setDrag(null);
      return;
    }

    const destination = destinationAtPoint(event.clientX, event.clientY);
    if (destination && sameDestination(sourceAsDestination(pending.source), destination)) {
      captureSnapshot();
      setDrag(null);
      setSnapTick((tick) => tick + 1);
      return;
    }
    if (destination && moveCards(pending.source, destination)) return;
    captureSnapshot();
    if (destination) setSelectionSync({ source: pending.source });
    setDrag(null);
    setSnapTick((tick) => tick + 1);
  };

  const onBoardPointerCancel = (event: React.PointerEvent<HTMLDivElement>) => {
    if (pointerRef.current?.pointerId !== event.pointerId) return;
    pointerRef.current = null;
    captureSnapshot();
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
    const onVisibility = () => {
      if (document.hidden && statusRef.current === 'playing') togglePause();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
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
      } else if (key === 'h') {
        event.preventDefault();
        showHint();
      } else if (key === 'a') {
        event.preventDefault();
        runAutoFoundation();
      } else if (key === 'p') {
        event.preventDefault();
        togglePause();
      } else if (key === 'escape') {
        event.preventDefault();
        if (selectionRef.current) setSelectionSync(null);
        else if (hintRef.current) setHintSync(null);
        else togglePause();
      } else if (key === ' ' || key === 'enter') {
        if (statusRef.current === 'ready' || statusRef.current === 'won') {
          event.preventDefault();
          startNewGame();
        } else if (statusRef.current === 'paused') {
          event.preventDefault();
          togglePause();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [runAutoFoundation, setHintSync, setSelectionSync, showHint, startNewGame, togglePause, undo]);

  const handleOverlayPointer = (event: React.PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('button')) return;
    if (status === 'ready' || status === 'won') startNewGame();
  };

  const hasAutoMove = status === 'playing' && findSafeFoundationMove(game) !== null;
  const activeHintText = hint
    ? (hint.total > 1 ? `Hint ${hint.index + 1}/${hint.total}: ${hint.move.reason}` : `Hint: ${hint.move.reason}`)
    : '';
  const finalWinBonus = isGameWon(game) ? Math.max(0, game.score - TOTAL_CARDS * 10) : 0;
  const freeCellsOpen = countEmptyFreeCells(game);
  const emptyColumns = countEmptyColumns(game);
  const dragStep = Math.max(15, Math.round(layout.cardH * 0.25));
  const touchLift = drag?.isTouch ? 20 : 0;

  const isHiddenForDrag = (source: Source) => {
    if (!drag) return false;
    if (source.kind === 'tableau' && drag.source.kind === 'tableau') {
      return source.col === drag.source.col && source.cardIndex >= drag.source.cardIndex;
    }
    if (source.kind === 'freeCell' && drag.source.kind === 'freeCell') return source.index === drag.source.index;
    if (source.kind === 'foundation' && drag.source.kind === 'foundation') return source.index === drag.source.index;
    return false;
  };

  const destinationIsHovered = (dest: Destination) => Boolean(drag?.hover && sameDestination(drag.hover, dest));

  return (
    <div
      className={styles.game}
      style={{
        '--card-w': `${layout.cardW}px`,
        '--card-h': `${layout.cardH}px`,
        '--board-gap': `${layout.gap}px`,
        '--board-row-gap': `${layout.rowGap}px`,
      } as React.CSSProperties}
    >
      <header className={styles.hud}>
        <div className={styles.stats}>
          <div><span>SCORE</span><strong>{game.score}</strong></div>
          <div><span>MOVES</span><strong>{game.moves}</strong></div>
          <div><span>TIME</span><strong>{formatTime(elapsed)}</strong></div>
          <div><span>BEST</span><strong>{best}</strong></div>
        </div>
        <div className={styles.actions}>
          <button disabled={status !== 'playing'} onClick={showHint} title="Highlight a suggested move (H)" type="button">HINT</button>
          <button disabled={!hasAutoMove} onClick={runAutoFoundation} title="Move all currently safe cards to foundations (A)" type="button">AUTO</button>
          <button disabled={history.length === 0 || status !== 'playing'} onClick={undo} type="button">UNDO</button>
          <button onClick={startNewGame} type="button">NEW</button>
          <button disabled={status === 'ready' || status === 'won'} onClick={togglePause} type="button">
            {status === 'paused' ? 'RESUME' : 'PAUSE'}
          </button>
        </div>
      </header>

      <div
        className={`${styles.board} ${selection ? styles.boardSelecting : ''}`}
        data-board-root="true"
        onPointerCancel={onBoardPointerCancel}
        onPointerDown={onBoardPointerDown}
        onPointerMove={onBoardPointerMove}
        onPointerUp={onBoardPointerUp}
        ref={boardRef}
      >
        {game.freeCells.map((card, index) => {
          const source: Source = { kind: 'freeCell', index };
          const dest: Destination = { kind: 'freeCell', index };
          const selected = selection !== null && sameSource(selection.source, source);
          const target = selection !== null && canMove(game, selection.source, dest);
          const hintSource = hint !== null && sameSource(hint.move.source, source);
          const hintTarget = hint !== null && sameDestination(hint.move.dest, dest);
          const hovered = destinationIsHovered(dest);
          const hidden = isHiddenForDrag(source);
          return (
            <div
              aria-label={`Free cell ${index + 1}`}
              className={`${styles.topSlot} ${styles.freeCellSlot} ${target || hovered ? styles.slotTarget : ''} ${selected ? styles.slotSource : ''} ${hintTarget ? styles.slotHintTarget : ''} ${hintSource ? styles.slotHintSource : ''}`}
              data-cell-index={index}
              key={`cell-${index}`}
              style={{ gridColumn: index + 1, gridRow: 1 }}
            >
              {card && (
                <div
                  className={styles.slotCard}
                  data-card-id={card.id}
                  data-cell-index={index}
                  data-zone="freeCell"
                  style={{ opacity: hidden ? 0 : 1 }}
                >
                  <CardFace card={card} cardW={layout.cardW} cardH={layout.cardH} />
                </div>
              )}
              {!card && <span className={styles.slotLabel}>CELL</span>}
            </div>
          );
        })}

        {game.foundations.map((pile, index) => {
          const top = pile[pile.length - 1];
          const source: Source = { kind: 'foundation', index };
          const dest: Destination = { kind: 'foundation', index };
          const selected = selection !== null && sameSource(selection.source, source);
          const target = selection !== null && canMove(game, selection.source, dest);
          const hintTarget = hint !== null && sameDestination(hint.move.dest, dest);
          const hovered = destinationIsHovered(dest);
          const hidden = isHiddenForDrag(source);
          return (
            <div
              aria-label={`Foundation ${index + 1}`}
              className={`${styles.topSlot} ${styles.foundationSlot} ${target || hovered ? styles.slotTarget : ''} ${selected ? styles.slotSource : ''} ${hintTarget ? styles.slotHintTarget : ''}`}
              data-foundation-index={index}
              key={`foundation-${index}`}
              style={{ gridColumn: index + 5, gridRow: 1 }}
            >
              {top && (
                <div
                  className={`${styles.slotCard} ${styles.foundationCard}`}
                  data-card-id={top.id}
                  data-foundation-index={index}
                  data-zone="foundation"
                  style={{ opacity: hidden ? 0 : 1 }}
                >
                  <CardFace card={top} cardW={layout.cardW} cardH={layout.cardH} />
                </div>
              )}
              {!top && (
                <div className={styles.foundationEmpty}>
                  <span className={styles.foundationAce}>A</span>
                  <span className={styles.foundationSuits} aria-hidden="true">♠ ♥ ♣ ♦</span>
                </div>
              )}
            </div>
          );
        })}

        {game.tableau.map((column, colIndex) => {
          const offsets = getOffsets(column, layout.cardH, layout.tableauH);
          const dest: Destination = { kind: 'tableau', col: colIndex };
          const dropTarget = selection !== null && canMove(game, selection.source, dest);
          const hintDest = hint !== null && sameDestination(hint.move.dest, dest);
          const hovered = destinationIsHovered(dest);
          const selectedSource = selection !== null && selection.source.kind === 'tableau' && selection.source.col === colIndex;
          const hintSourceCol = hint !== null && hint.move.source.kind === 'tableau' && hint.move.source.col === colIndex;
          return (
            <div
              className={`${styles.column} ${dropTarget ? styles.columnTarget : ''} ${hintDest ? styles.columnHintTarget : ''} ${hovered ? styles.columnDragHover : ''}`}
              data-column={colIndex}
              key={`column-${colIndex}`}
              style={{ gridColumn: colIndex + 1, gridRow: 2 }}
            >
              {column.length === 0 && (
                <div className={`${styles.emptyColumn} ${dropTarget || hovered ? styles.emptyColumnTarget : ''} ${hintDest ? styles.emptyColumnHintTarget : ''}`}>
                  <span>OPEN</span>
                </div>
              )}
              {column.map((card, cardIndex) => {
                const source: Source = { kind: 'tableau', col: colIndex, cardIndex };
                const inSelection = selectedSource
                  && selection?.source.kind === 'tableau'
                  && cardIndex >= selection.source.cardIndex;
                const inHintSource = hintSourceCol
                  && hint?.move.source.kind === 'tableau'
                  && cardIndex >= hint.move.source.cardIndex;
                const targetCard = (dropTarget || hovered) && cardIndex === column.length - 1;
                const hintTargetCard = hintDest && cardIndex === column.length - 1;
                const hidden = isHiddenForDrag(source);
                return (
                  <div
                    className={`${styles.cardStack} ${inSelection ? styles.selectedStack : ''} ${targetCard ? styles.targetStack : ''} ${inHintSource ? styles.hintSourceStack : ''} ${hintTargetCard ? styles.hintTargetStack : ''}`}
                    data-card-id={card.id}
                    data-card-index={cardIndex}
                    data-column={colIndex}
                    data-zone="tableau"
                    key={card.id}
                    style={{
                      top: `${offsets[cardIndex]}px`,
                      zIndex: cardIndex + 1,
                      opacity: hidden ? 0 : 1,
                    }}
                  >
                    <CardFace card={card} cardW={layout.cardW} cardH={layout.cardH} />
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
                <CardFace card={card} cardW={layout.cardW} cardH={layout.cardH} />
              </div>
            ))}
          </div>
        )}

        {layout.isShortLandscape && notice && (
          <div className={styles.floatingNotice} role="status" aria-live="polite">{notice}</div>
        )}

        {status !== 'playing' && (
          <div className={styles.overlay} onPointerDown={handleOverlayPointer}>
            {status === 'ready' && (
              <>
                <span className={styles.overlayKicker}>ONE DECK · EVERY CARD FACE UP</span>
                <h2>FREECELL</h2>
                <p>Use four temporary cells to untangle the tableau, build downward in alternating colors, and raise every suit from Ace to King.</p>
                <span className={styles.overlayHint}>DRAG OR TAP CARDS · TAP TWICE TO AUTO-MOVE · H HINT · A AUTO · Z UNDO</span>
                <button onClick={startNewGame} type="button">DEAL THE CARDS</button>
              </>
            )}
            {status === 'paused' && (
              <>
                <span className={styles.overlayKicker}>TABLE PAUSED</span>
                <h2>THINK IT THROUGH</h2>
                <button onClick={togglePause} type="button">RESUME</button>
                <span className={styles.overlayHint}>PRESS P OR ESC TO RESUME</span>
              </>
            )}
            {status === 'won' && (
              <>
                <span className={styles.overlayKicker}>ALL FOUR FOUNDATIONS COMPLETE</span>
                <h2>YOU WIN</h2>
                <p>Score {game.score} (+{finalWinBonus} time bonus) · {game.moves} moves · {formatTime(elapsed)}</p>
                <button onClick={startNewGame} type="button">DEAL AGAIN</button>
                <span className={styles.overlayHint}>PRESS SPACE OR TAP TO PLAY AGAIN</span>
              </>
            )}
          </div>
        )}
      </div>

      {!layout.isShortLandscape && (
        <div className={styles.notice} role="status" aria-live="polite">
          {notice || activeHintText || (selection
            ? 'Tap a highlighted destination, or tap the selected card again to auto-move it.'
            : `${freeCellsOpen} cells open · ${emptyColumns} columns open · sequences move only when enough temporary space is available.`)}
        </div>
      )}
    </div>
  );
};

export default FreeCell;
