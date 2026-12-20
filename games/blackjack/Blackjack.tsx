import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  addBetChip,
  allInBet,
  applyRebet,
  canDouble,
  canHit,
  canSplit,
  canStand,
  canSurrender,
  cardPoint,
  CHIP_VALUES,
  clearBet,
  createInitialGame,
  cyclePairSideBet,
  dealRound,
  doubleDown,
  doublePendingBet,
  evaluateHand,
  formatMoney,
  getBasicStrategyHint,
  hit,
  isNaturalBlackjack,
  isRed,
  isValidSavedState,
  MIN_BET,
  rebuyBankroll,
  reshuffleShoe,
  resolveInsurance,
  splitHand,
  stand,
  stepDealer,
  surrenderHand,
  TOTAL_SHOE_CARDS,
  trueCount,
  type Card,
  type GameState,
  type HandOutcome,
  type StrategyHint,
  type Suit,
} from './logic';
import styles from './Blackjack.module.css';

type ModalKind = 'none' | 'rules' | 'stats';

interface SavedBlackjack {
  version: number;
  game: GameState;
}

interface TableLayout {
  cardW: number;
  cardH: number;
  overlap: number;
}

const RANK_LABEL = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SAVE_KEY = 'arcade-blackjack-save-v1';
const SAVE_VERSION = 1;
const BEST_KEY = 'arcade-best-blackjack';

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
      <path d="M32 4 56 32 32 60 8 32Z" stroke="currentColor" strokeOpacity="0.14" strokeWidth="1.2" />
      {suit === 'spades' && (
        <g>
          <path
            d="M32 10C23.5 20.6 13.5 29 13.5 38.2c0 5.9 4.5 10 9.9 10 3.3 0 6-1.4 7.3-3.7-.4 4.1-2 7.5-5.1 10.1h12.8c-3.1-2.6-4.7-6-5.1-10.1 1.3 2.3 4 3.7 7.3 3.7 5.4 0 9.9-4.1 9.9-10C50.5 29 40.5 20.6 32 10Z"
            fill="currentColor"
          />
          <path d="M32 23.5 36.6 33 32 41.5 27.4 33Z" fill={accent} />
          <circle cx="32" cy="32.8" r="1.8" fill="#fffdf7" />
        </g>
      )}
      {suit === 'hearts' && (
        <g>
          <path
            d="M32 53.5S12 40.8 12 26.2C12 18.6 17.8 13.2 24.4 13.2c3.8 0 6.5 2 7.6 4.7 1.1-2.7 3.8-4.7 7.6-4.7C46.2 13.2 52 18.6 52 26.2 52 40.8 32 53.5 32 53.5Z"
            fill="currentColor"
          />
          <path d="M21 21c-2.6 1.5-3.9 4.1-3.6 7.4" stroke="#fffdf7" strokeOpacity="0.55" strokeWidth="2.4" strokeLinecap="round" />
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
          <path d="M14 58 50 20" stroke="#536679" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M50 58 14 20" stroke={goldDeep} strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="14" cy="20" r="3.2" fill={gold} stroke={goldDeep} strokeWidth="1" />
          <path d="M11.5 52.5 19.5 60.5" stroke={gold} strokeWidth="2.8" strokeLinecap="round" />
          <path d="M15 26 12 13l11 7 9-12 9 12 11-7-3 13H15Z" fill={gold} stroke={goldDeep} strokeWidth="1.4" strokeLinejoin="round" />
          <rect x="15" y="25.5" width="34" height="4.8" rx="1.5" fill={goldLight} stroke={goldDeep} strokeWidth="1.2" />
          <circle cx="32" cy="7" r="2.2" fill="currentColor" />
          <circle cx="22" cy="27.9" r="1.4" fill="currentColor" />
          <circle cx="32" cy="27.9" r="1.7" fill={cloth} />
          <circle cx="42" cy="27.9" r="1.4" fill="currentColor" />
          <path d="M14 35h36l-3.5 23.5c-1.4 7.4-8.2 12-14.5 13.5-6.3-1.5-13.1-6.1-14.5-13.5L14 35Z" fill={cloth} stroke={gold} strokeWidth="2" />
          <path d="M17.5 38.5h29L43.5 57C42.3 62.6 37 66.4 32 67.8 27 66.4 21.7 62.6 20.5 57l-3-18.5Z" fill="#fffdf7" />
        </g>
      )}
      {rank === 12 && (
        <g>
          <path d="M14 54C9 42 10 29 17 22" stroke={gold} strokeWidth="1.8" strokeLinecap="round" strokeDasharray="3 2.5" />
          <path d="M50 54c5-12 4-25-3-32" stroke={gold} strokeWidth="1.8" strokeLinecap="round" strokeDasharray="3 2.5" />
          <path d="M17 27 15 15l9.5 6.5L32 9l7.5 12.5L49 15l-2 12H17Z" fill={goldLight} stroke={goldDeep} strokeWidth="1.4" strokeLinejoin="round" />
          <circle cx="15" cy="14" r="2" fill={gold} stroke={goldDeep} strokeWidth="0.9" />
          <circle cx="32" cy="8" r="2.4" fill="currentColor" />
          <circle cx="49" cy="14" r="2" fill={gold} stroke={goldDeep} strokeWidth="0.9" />
          <rect x="17" y="26.5" width="30" height="4.2" rx="2" fill={gold} stroke={goldDeep} strokeWidth="1.1" />
          <circle cx="32" cy="51.5" r="18" fill={cloth} stroke={gold} strokeWidth="2" />
          <circle cx="32" cy="51.5" r="13.8" fill="#fffdf7" stroke={goldLight} strokeWidth="1.2" />
        </g>
      )}
      {rank === 11 && (
        <g>
          <path d="M15 62 49 13" stroke="#536679" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M46 11 54 9l-2 9-6-7Z" fill={gold} stroke={goldDeep} strokeWidth="1.1" strokeLinejoin="round" />
          <path d="M20 22c3-8 14-12 24-8 2 4-3 9-12 9H20Z" fill={cloth} stroke={goldDeep} strokeWidth="1.3" />
          <path d="M22 15c-5-2-9 1-10 6 4-1 8 0 11 2" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          <rect x="19" y="22.5" width="26" height="4.2" rx="2" fill={gold} stroke={goldDeep} strokeWidth="1.1" />
          <path d="M17 33h30v17c0 10.5-6.8 17.4-15 20.5C23.8 67.4 17 60.5 17 50V33Z" fill="#fffdf7" stroke={cloth} strokeWidth="2.4" />
          <path d="M19 35.5h26V40H19z" fill={gold} fillOpacity="0.4" />
        </g>
      )}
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
}: {
  card: Card;
  cardW: number;
  cardH: number;
}) => {
  const rank = RANK_LABEL[card.rank];
  const pips = PIP_LAYOUTS[card.rank];
  const red = isRed(card.suit);
  const compact = cardW < 62;
  const ultraCompact = cardW < 48;
  const rankNeedsUnderline = card.rank === 6 || card.rank === 9;
  const cornerSuitSize = ultraCompact ? 8 : compact ? 9 : Math.max(9, Math.min(12, Math.round(cardW * 0.135)));
  const pipSize = Math.max(8, Math.min(14, Math.round(cardW * 0.155)));
  const insetY = compact ? Math.max(15, Math.round(cardH * 0.23)) : Math.max(18, Math.round(cardH * 0.185));
  const insetX = compact ? 3 : Math.max(6, Math.round(cardW * 0.085));

  return (
    <div
      className={`${styles.cardFace} ${red ? styles.cardRed : styles.cardBlack} ${compact ? styles.cardCompact : ''} ${ultraCompact ? styles.cardUltraCompact : ''}`}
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
            <AceGraphic suit={card.suit} size={Math.max(20, Math.min(48, Math.round(cardW * 0.56)))} />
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

const CardBack = () => (
  <div className={styles.cardBack} aria-label="Face-down hole card">
    <div className={styles.cardBackPattern}>
      <div className={styles.cardBackMedallion}>
        <span>21</span>
      </div>
    </div>
  </div>
);

const outcomeLabel = (outcome: HandOutcome, payout: number, bet: number): string => {
  if (outcome === 'blackjack') return `BLACKJACK +${formatMoney(payout - bet)}`;
  if (outcome === 'win') return `WIN +${formatMoney(payout - bet)}`;
  if (outcome === 'push') return 'PUSH';
  if (outcome === 'bust') return 'BUST';
  if (outcome === 'surrender') return `SURRENDER +${formatMoney(payout)}`;
  if (outcome === 'loss') return 'DEALER WINS';
  return '';
};

const readBest = (): number => {
  if (typeof window === 'undefined') return 1000;
  try {
    return Number(window.localStorage.getItem(BEST_KEY)) || 1000;
  } catch {
    return 1000;
  }
};

const loadSavedGame = (): GameState | null => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Partial<SavedBlackjack>;
    if (saved.version !== SAVE_VERSION || !isValidSavedState(saved.game)) return null;
    return saved.game;
  } catch {
    return null;
  }
};

const Blackjack = () => {
  const [game, setGame] = useState<GameState>(() => loadSavedGame() ?? createInitialGame());
  const [best, setBest] = useState<number>(() => readBest());
  const [modal, setModal] = useState<ModalKind>('none');
  const [muted, setMuted] = useState(false);
  const [hint, setHint] = useState<StrategyHint | null>(null);
  const [layout, setLayout] = useState<TableLayout>({ cardW: 84, cardH: 118, overlap: 30 });

  const tableRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<AudioContext | null>(null);
  const mutedRef = useRef(muted);
  const bestRef = useRef(best);
  const gameRef = useRef(game);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    gameRef.current = game;
  }, [game]);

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

  const syncBest = useCallback((totalWealth: number) => {
    if (totalWealth <= bestRef.current) return;
    bestRef.current = totalWealth;
    setBest(totalWealth);
    try {
      window.localStorage.setItem(BEST_KEY, String(totalWealth));
    } catch {
      // Continue if storage is unavailable.
    }
  }, []);

  const updateGame = useCallback((next: GameState) => {
    gameRef.current = next;
    setGame(next);
    setHint(null);
    const totalWealth = Math.round((next.bankroll + next.pendingBet + next.pendingPairBet) * 100) / 100;
    syncBest(totalWealth);
  }, [syncBest]);

  useEffect(() => {
    try {
      const payload: SavedBlackjack = { version: SAVE_VERSION, game };
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    } catch {
      // Storage disabled or full.
    }
  }, [game]);

  // Animated dealer turn cadence
  useEffect(() => {
    if (game.phase !== 'dealer') return;
    const timer = window.setTimeout(() => {
      const next = stepDealer(gameRef.current);
      playTone(340, 480, 0.08, 'sine', 0.03);
      if (next.phase === 'settled') {
        if (next.roundNet > 0) playTone(520, 780, 0.18, 'triangle', 0.045);
        else if (next.roundNet < 0) playTone(210, 130, 0.18, 'sawtooth', 0.03);
      }
      updateGame(next);
    }, 420);
    return () => window.clearTimeout(timer);
  }, [game, playTone, updateGame]);

  // Measure table dimensions synchronously before first paint
  useLayoutEffect(() => {
    const el = tableRef.current;
    if (!el) return;
    const measure = () => {
      const width = el.clientWidth;
      const height = el.clientHeight;
      const handCount = Math.max(1, gameRef.current.playerHands.length);
      const maxCards = Math.max(
        2,
        gameRef.current.dealerHand.length,
        ...gameRef.current.playerHands.map((h) => h.cards.length),
      );
      const availW = Math.max(220, (width - 28 - (handCount - 1) * 14) / handCount);
      const maxHByHeight = Math.max(66, Math.floor((height - 96) * 0.34));
      const maxWByWidth = Math.floor(availW / (1 + Math.max(1, maxCards - 1) * 0.34));
      const cardH = Math.max(66, Math.min(126, maxHByHeight, Math.round(maxWByWidth * 1.4)));
      const cardW = Math.max(46, Math.floor(cardH * (5 / 7)));
      const overlap = Math.max(16, Math.round(cardW * 0.34));
      setLayout((prev) =>
        prev.cardW === cardW && prev.cardH === cardH && prev.overlap === overlap
          ? prev
          : { cardW, cardH, overlap },
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [game.playerHands.length, game.dealerHand.length]);

  const onChip = useCallback((amount: number) => {
    ensureAudio();
    playTone(620, 760, 0.05, 'sine', 0.03);
    updateGame(addBetChip(gameRef.current, amount));
  }, [ensureAudio, playTone, updateGame]);

  const onDeal = useCallback(() => {
    ensureAudio();
    const cur = gameRef.current;
    if (cur.phase === 'settled' && cur.pendingBet < MIN_BET) {
      updateGame(applyRebet(cur));
      return;
    }
    const next = dealRound(cur);
    if (next === cur) return;
    playTone(360, 520, 0.09, 'triangle', 0.035);
    if (next.phase === 'settled') {
      if (next.roundNet > 0) playTone(560, 860, 0.22, 'triangle', 0.05);
      else if (next.roundNet < 0) playTone(200, 120, 0.2, 'sawtooth', 0.03);
    }
    updateGame(next);
  }, [ensureAudio, playTone, updateGame]);

  const onHit = useCallback(() => {
    ensureAudio();
    const next = hit(gameRef.current);
    if (next === gameRef.current) return;
    playTone(410, 540, 0.07, 'triangle', 0.035);
    updateGame(next);
  }, [ensureAudio, playTone, updateGame]);

  const onStand = useCallback(() => {
    ensureAudio();
    const next = stand(gameRef.current);
    if (next === gameRef.current) return;
    playTone(300, 260, 0.06, 'sine', 0.03);
    updateGame(next);
  }, [ensureAudio, playTone, updateGame]);

  const onDouble = useCallback(() => {
    ensureAudio();
    const next = doubleDown(gameRef.current);
    if (next === gameRef.current) return;
    playTone(480, 680, 0.1, 'triangle', 0.04);
    updateGame(next);
  }, [ensureAudio, playTone, updateGame]);

  const onSplit = useCallback(() => {
    ensureAudio();
    const next = splitHand(gameRef.current);
    if (next === gameRef.current) return;
    playTone(440, 660, 0.1, 'sine', 0.04);
    updateGame(next);
  }, [ensureAudio, playTone, updateGame]);

  const onSurrender = useCallback(() => {
    ensureAudio();
    const next = surrenderHand(gameRef.current);
    if (next === gameRef.current) return;
    playTone(260, 170, 0.12, 'sine', 0.035);
    updateGame(next);
  }, [ensureAudio, playTone, updateGame]);

  const onInsurance = useCallback((accept: boolean) => {
    ensureAudio();
    const next = resolveInsurance(gameRef.current, accept);
    playTone(accept ? 500 : 340, accept ? 640 : 280, 0.08, 'sine', 0.035);
    updateGame(next);
  }, [ensureAudio, playTone, updateGame]);

  const onHint = useCallback(() => {
    const cur = gameRef.current;
    const suggestion = getBasicStrategyHint(cur);
    if (!suggestion) {
      setHint({ action: 'hit', reason: 'Place a wager and press DEAL to play a hand.' });
      return;
    }
    setHint(suggestion);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest('button')) return;
      const key = event.key.toLowerCase();
      if (key === 'escape') {
        if (modal !== 'none') setModal('none');
        else if (hint) setHint(null);
        return;
      }
      if (modal !== 'none') return;

      const cur = gameRef.current;
      if (key === 'q' || key === '?') {
        event.preventDefault();
        onHint();
      } else if (cur.phase === 'player') {
        if (key === 'h') { event.preventDefault(); onHit(); }
        else if (key === 's') { event.preventDefault(); onStand(); }
        else if (key === 'd') { event.preventDefault(); onDouble(); }
        else if (key === 'p') { event.preventDefault(); onSplit(); }
        else if (key === 'r') { event.preventDefault(); onSurrender(); }
      } else if (cur.phase === 'insurance') {
        if (key === 'i' || key === 'y') { event.preventDefault(); onInsurance(true); }
        else if (key === 'n' || key === ' ') { event.preventDefault(); onInsurance(false); }
      } else if (cur.phase === 'betting' || cur.phase === 'settled') {
        if (key === ' ' || key === 'enter') {
          event.preventDefault();
          onDeal();
        } else if (key === 'b' && cur.phase === 'settled') {
          event.preventDefault();
          updateGame(clearBet(cur));
        } else if (key === 'c') {
          event.preventDefault();
          updateGame(clearBet(cur));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hint, modal, onDeal, onDouble, onHint, onHit, onInsurance, onSplit, onStand, onSurrender, updateGame]);

  const totalWealth = Math.round((game.bankroll + game.pendingBet + game.pendingPairBet) * 100) / 100;
  const activeBetDisplay = game.phase === 'betting' || game.phase === 'settled'
    ? game.pendingBet + game.pendingPairBet
    : game.playerHands.reduce((sum, h) => sum + h.bet, 0) + game.pairBet + game.insuranceBet;

  const dealerEval = evaluateHand(game.dealerHand);
  const dealerVisibleScore = game.dealerHand.length === 0
    ? ''
    : game.dealerHoleRevealed
      ? (dealerEval.isBust ? `BUST (${dealerEval.total})` : isNaturalBlackjack(game.dealerHand) ? 'BLACKJACK' : String(dealerEval.total))
      : `${cardPoint(game.dealerHand[0].rank)} + ?`;

  const tc = trueCount(game.runningCount, game.shoe.length);
  const playerHasNaturalBJ = game.playerHands.length === 1 && isNaturalBlackjack(game.playerHands[0].cards, false);
  const needsRebuy = (game.phase === 'betting' || game.phase === 'settled') && totalWealth < MIN_BET;

  const canDoHit = canHit(game);
  const canDoStand = canStand(game);
  const canDoDouble = canDouble(game);
  const canDoSplit = canSplit(game);
  const canDoSurrender = canSurrender(game);
  const winRate = game.stats.handsPlayed > 0
    ? Math.round((game.stats.wins / game.stats.handsPlayed) * 100)
    : 0;

  return (
    <div
      className={styles.game}
      style={{
        '--card-w': `${layout.cardW}px`,
        '--card-h': `${layout.cardH}px`,
        '--card-overlap': `${layout.overlap}px`,
      } as React.CSSProperties}
    >
      <header className={styles.hud}>
        <div className={styles.stats}>
          <div><span>BANK</span><strong>{formatMoney(game.bankroll)}</strong></div>
          <div><span>BET</span><strong>{formatMoney(activeBetDisplay)}</strong></div>
          <div><span>BEST</span><strong>{formatMoney(best)}</strong></div>
          <div><span>SHOE</span><strong>{game.shoe.length}/{TOTAL_SHOE_CARDS}</strong></div>
          {game.rules.showCount && (
            <div>
              <span>COUNT</span>
              <strong>{game.runningCount >= 0 ? `+${game.runningCount}` : game.runningCount} ({tc >= 0 ? `+${tc}` : tc})</strong>
            </div>
          )}
        </div>

        <div className={styles.hudActions}>
          <button
            disabled={game.phase !== 'player' && game.phase !== 'insurance'}
            onClick={onHint}
            title="Show optimal Basic Strategy play (Q)"
            type="button"
          >
            HINT
          </button>
          <button onClick={() => setModal(modal === 'rules' ? 'none' : 'rules')} type="button">RULES</button>
          <button onClick={() => setModal(modal === 'stats' ? 'none' : 'stats')} type="button">STATS</button>
          <button onClick={() => setMuted((m) => !m)} type="button">
            {muted ? 'SND:OFF' : 'SND:ON'}
          </button>
        </div>
      </header>

      <div className={styles.table} ref={tableRef}>
        <div className={styles.shoeCorner} aria-label={`Shoe: ${game.shoe.length} cards remaining`}>
          <div className={styles.shoeStack} />
          <span>{game.reshufflePending ? 'CUT CARD · SHUFFLE NEXT' : `${Math.round((game.shoe.length / TOTAL_SHOE_CARDS) * 100)}% SHOE`}</span>
        </div>

        {/* Dealer Zone */}
        <section className={styles.dealerZone} aria-label="Dealer hand">
          <div className={styles.zoneHeader}>
            <span className={styles.zoneLabel}>DEALER</span>
            {dealerVisibleScore && (
              <span className={`${styles.scoreBadge} ${dealerEval.isBust && game.dealerHoleRevealed ? styles.scoreBust : ''}`}>
                {dealerVisibleScore}
              </span>
            )}
          </div>
          <div className={styles.handCards}>
            {game.dealerHand.length === 0 ? (
              <div className={styles.cardGhost}>DEALER</div>
            ) : (
              game.dealerHand.map((card, idx) => {
                const faceDown = idx === 1 && !game.dealerHoleRevealed;
                return (
                  <div
                    className={styles.tableCard}
                    key={card.id}
                    style={{ marginLeft: idx === 0 ? 0 : `calc(var(--card-overlap) - var(--card-w))`, zIndex: idx + 1 }}
                  >
                    {faceDown ? <CardBack /> : <CardFace card={card} cardW={layout.cardW} cardH={layout.cardH} />}
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Center Felt & Banner */}
        <div className={styles.centerArea}>
          <div className={styles.tableFeltArc} aria-hidden="true">
            <span>
              BLACKJACK PAYS 3 TO 2 · DEALER {game.rules.dealerHitsSoft17 ? 'HITS' : 'STANDS ON'} SOFT 17 · INSURANCE 2 TO 1
            </span>
          </div>
          <div
            className={`${styles.banner} ${hint ? styles.bannerHint : ''} ${game.phase === 'settled' && game.roundNet > 0 ? styles.bannerWin : ''} ${game.phase === 'settled' && game.roundNet < 0 ? styles.bannerLoss : ''}`}
            role="status"
            aria-live="polite"
          >
            {hint ? hint.reason : game.banner}
          </div>
        </div>

        {/* Player Zone */}
        <section className={styles.playerZone} aria-label="Player hands">
          {game.phase === 'betting' ? (
            <div className={styles.betSpots}>
              <div className={styles.betSpot}>
                <span className={styles.spotLabel}>MAIN WAGER</span>
                <div className={styles.betCircle}>
                  <strong>{formatMoney(game.pendingBet)}</strong>
                </div>
                <span className={styles.spotHint}>MIN {formatMoney(MIN_BET)}</span>
              </div>
              <button
                className={`${styles.betSpot} ${styles.pairSpotBtn} ${game.pendingPairBet > 0 ? styles.pairSpotActive : ''}`}
                onClick={() => {
                  ensureAudio();
                  playTone(580, 700, 0.05, 'sine', 0.03);
                  updateGame(cyclePairSideBet(game));
                }}
                type="button"
              >
                <span className={styles.spotLabel}>PERFECT PAIRS</span>
                <div className={styles.pairCircle}>
                  <strong>{game.pendingPairBet > 0 ? formatMoney(game.pendingPairBet) : 'OFF'}</strong>
                </div>
                <span className={styles.spotHint}>6:1 · 12:1 · 25:1</span>
              </button>
            </div>
          ) : (
            <div className={styles.handsRow}>
              {game.playerHands.map((hand, handIdx) => {
                const ev = evaluateHand(hand.cards);
                const isActive = game.phase === 'player' && handIdx === game.activeHandIndex;
                const naturalBJ = isNaturalBlackjack(hand.cards, hand.isSplit);
                const scoreText = naturalBJ
                  ? 'BLACKJACK'
                  : ev.isBust
                    ? `BUST (${ev.total})`
                    : ev.soft && !hand.stood
                      ? `${ev.total - 10} / ${ev.total}`
                      : String(ev.total);
                const badgeText = hand.outcome !== 'pending'
                  ? outcomeLabel(hand.outcome, hand.payout, hand.bet)
                  : '';

                return (
                  <div
                    className={`${styles.playerHandBox} ${isActive ? styles.activeHand : ''} ${hand.outcome === 'win' || hand.outcome === 'blackjack' ? styles.handWin : ''} ${hand.outcome === 'bust' || hand.outcome === 'loss' ? styles.handLoss : ''}`}
                    key={`hand-${handIdx}`}
                  >
                    <div className={styles.handCards}>
                      {hand.cards.map((card, cardIdx) => (
                        <div
                          className={styles.tableCard}
                          key={card.id}
                          style={{ marginLeft: cardIdx === 0 ? 0 : `calc(var(--card-overlap) - var(--card-w))`, zIndex: cardIdx + 1 }}
                        >
                          <CardFace card={card} cardW={layout.cardW} cardH={layout.cardH} />
                        </div>
                      ))}
                    </div>
                    <div className={styles.handMeta}>
                      <span className={`${styles.scoreBadge} ${ev.isBust ? styles.scoreBust : naturalBJ ? styles.scoreBJ : ''}`}>
                        {scoreText}
                      </span>
                      <span className={styles.wagerPill}>
                        {formatMoney(hand.bet)}{hand.doubled ? ' · 2×' : ''}
                      </span>
                      {badgeText && (
                        <span className={`${styles.outcomeTag} ${hand.outcome === 'win' || hand.outcome === 'blackjack' ? styles.outcomeWin : hand.outcome === 'push' || hand.outcome === 'surrender' ? styles.outcomeNeutral : styles.outcomeLoss}`}>
                          {badgeText}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Rules / Settings Modal */}
        {modal === 'rules' && (
          <div className={styles.modalOverlay} onClick={() => setModal('none')}>
            <div className={styles.modalCard} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Blackjack Rules and Settings">
              <div className={styles.modalHead}>
                <h3>RULES &amp; TABLE SETTINGS</h3>
                <button onClick={() => setModal('none')} type="button">CLOSE</button>
              </div>
              <div className={styles.settingsGrid}>
                <button
                  className={styles.settingToggle}
                  onClick={() => updateGame({
                    ...game,
                    rules: { ...game.rules, dealerHitsSoft17: !game.rules.dealerHitsSoft17 },
                  })}
                  type="button"
                >
                  <span>DEALER SOFT 17</span>
                  <strong>{game.rules.dealerHitsSoft17 ? 'HITS (H17)' : 'STANDS (S17)'}</strong>
                </button>
                <button
                  className={styles.settingToggle}
                  onClick={() => updateGame({
                    ...game,
                    rules: { ...game.rules, showCount: !game.rules.showCount },
                  })}
                  type="button"
                >
                  <span>HI-LO CARD COUNT</span>
                  <strong>{game.rules.showCount ? 'SHOWN' : 'HIDDEN'}</strong>
                </button>
              </div>
              <ul className={styles.rulesList}>
                <li><strong>Blackjack:</strong> Pays 3:2 on initial two cards (even money 1:1 offered vs Dealer Ace).</li>
                <li><strong>Double Down:</strong> Double any initial two cards (including after split); receives one card.</li>
                <li><strong>Split:</strong> Split equal-value pairs up to 4 hands. Split Aces draw one card each.</li>
                <li><strong>Late Surrender:</strong> Forfeit initial unsplit hand after dealer peek to recover 50%.</li>
                <li><strong>Perfect Pairs:</strong> Optional side bet pays 6:1 mixed, 12:1 colored, 25:1 suited pair.</li>
                <li><strong>Keys:</strong> H Hit · S Stand · D Double · P Split · R Surrender · Q Hint · Space Deal.</li>
              </ul>
              <div className={styles.modalActions}>
                <button
                  disabled={game.phase !== 'betting' && game.phase !== 'settled'}
                  onClick={() => {
                    updateGame(reshuffleShoe(game));
                    setModal('none');
                  }}
                  type="button"
                >
                  SHUFFLE FRESH SHOE
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Stats Modal */}
        {modal === 'stats' && (
          <div className={styles.modalOverlay} onClick={() => setModal('none')}>
            <div className={styles.modalCard} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Blackjack Session Stats">
              <div className={styles.modalHead}>
                <h3>SESSION LEDGER</h3>
                <button onClick={() => setModal('none')} type="button">CLOSE</button>
              </div>
              <div className={styles.statsGrid}>
                <div><span>HANDS</span><strong>{game.stats.handsPlayed}</strong></div>
                <div><span>WINS</span><strong>{game.stats.wins} ({winRate}%)</strong></div>
                <div><span>PUSHES</span><strong>{game.stats.pushes}</strong></div>
                <div><span>LOSSES</span><strong>{game.stats.losses}</strong></div>
                <div><span>BLACKJACKS</span><strong>{game.stats.blackjacks}</strong></div>
                <div><span>BIGGEST WIN</span><strong>{formatMoney(game.stats.biggestWin)}</strong></div>
                <div><span>PEAK BANK</span><strong>{formatMoney(best)}</strong></div>
                <div><span>CURRENT BANK</span><strong>{formatMoney(totalWealth)}</strong></div>
              </div>
              <div className={styles.modalActions}>
                <button
                  onClick={() => {
                    updateGame(rebuyBankroll(game));
                    setModal('none');
                  }}
                  type="button"
                >
                  RESET BANKROLL ($1,000)
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Action Dock */}
      <div className={styles.dock}>
        {(game.phase === 'betting' || game.phase === 'settled') && needsRebuy && (
          <div className={styles.actionRow}>
            <button className={styles.primaryBtn} onClick={() => updateGame(rebuyBankroll(game))} type="button">
              REBUY $1,000 CHIPS
            </button>
          </div>
        )}

        {game.phase === 'betting' && !needsRebuy && (
          <>
            <div className={styles.chipRack} aria-label="Betting chips">
              {CHIP_VALUES.map((value) => (
                <button
                  className={styles.chipBtn}
                  data-chip={value}
                  disabled={game.bankroll < value}
                  key={value}
                  onClick={() => onChip(value)}
                  type="button"
                >
                  <span>${value}</span>
                </button>
              ))}
            </div>
            <div className={styles.actionRow}>
              <button disabled={game.pendingBet === 0 && game.pendingPairBet === 0} onClick={() => updateGame(clearBet(game))} type="button">CLEAR</button>
              <button disabled={game.bankroll === 0} onClick={() => updateGame(doublePendingBet(game))} type="button">2×</button>
              <button disabled={game.bankroll === 0} onClick={() => updateGame(allInBet(game))} type="button">MAX</button>
              <button
                className={styles.primaryBtn}
                disabled={game.pendingBet < MIN_BET}
                onClick={onDeal}
                type="button"
              >
                DEAL ({formatMoney(game.pendingBet + game.pendingPairBet)})
              </button>
            </div>
          </>
        )}

        {game.phase === 'insurance' && (
          <div className={styles.actionRow}>
            <button
              className={styles.secondaryAccentBtn}
              onClick={() => onInsurance(true)}
              type="button"
            >
              {playerHasNaturalBJ
                ? 'EVEN MONEY (1:1)'
                : `INSURANCE (${formatMoney(game.playerHands[0].bet / 2)})`}
            </button>
            <button
              className={`${styles.primaryBtn} ${hint?.action === 'decline-insurance' ? styles.hintGlowBtn : ''}`}
              onClick={() => onInsurance(false)}
              type="button"
            >
              NO INSURANCE
            </button>
          </div>
        )}

        {game.phase === 'player' && (
          <div className={styles.actionRow}>
            <button
              className={`${styles.primaryBtn} ${hint?.action === 'hit' ? styles.hintGlowBtn : ''}`}
              disabled={!canDoHit}
              onClick={onHit}
              type="button"
            >
              HIT <kbd>H</kbd>
            </button>
            <button
              className={`${styles.secondaryAccentBtn} ${hint?.action === 'stand' ? styles.hintGlowBtn : ''}`}
              disabled={!canDoStand}
              onClick={onStand}
              type="button"
            >
              STAND <kbd>S</kbd>
            </button>
            <button
              className={hint?.action === 'double' ? styles.hintGlowBtn : ''}
              disabled={!canDoDouble}
              onClick={onDouble}
              type="button"
            >
              DOUBLE <kbd>D</kbd>
            </button>
            <button
              className={hint?.action === 'split' ? styles.hintGlowBtn : ''}
              disabled={!canDoSplit}
              onClick={onSplit}
              type="button"
            >
              SPLIT <kbd>P</kbd>
            </button>
            <button
              className={hint?.action === 'surrender' ? styles.hintGlowBtn : ''}
              disabled={!canDoSurrender}
              onClick={onSurrender}
              type="button"
            >
              SURRENDER <kbd>R</kbd>
            </button>
          </div>
        )}

        {game.phase === 'dealer' && (
          <div className={styles.actionRow}>
            <span className={styles.dealerBusy}>DEALER DRAWING…</span>
          </div>
        )}

        {game.phase === 'settled' && !needsRebuy && (
          <div className={styles.actionRow}>
            <button
              onClick={() => updateGame(clearBet(game))}
              type="button"
            >
              CHANGE BET <kbd>B</kbd>
            </button>
            <button
              className={game.pendingPairBet > 0 ? styles.pairToggleActive : ''}
              onClick={() => updateGame(cyclePairSideBet(game))}
              type="button"
            >
              PAIRS: {game.pendingPairBet > 0 ? formatMoney(game.pendingPairBet) : 'OFF'}
            </button>
            <button
              className={styles.primaryBtn}
              disabled={game.pendingBet < MIN_BET}
              onClick={onDeal}
              type="button"
            >
              SAME BET &amp; DEAL ({formatMoney(game.pendingBet + game.pendingPairBet)})
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default Blackjack;
