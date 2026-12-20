import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { onArcadePause } from '@/components/arcade/mobile';
import styles from './Solitaire.module.css';

type Status = 'ready' | 'playing' | 'paused' | 'won';
type Suit = 'spades' | 'hearts' | 'clubs' | 'diamonds';

interface Card {
  id: string;
  suit: Suit;
  rank: number; // 1 (A) .. 13 (K)
  faceUp: boolean;
}

type PileLoc =
  | { kind: 'waste' }
  | { kind: 'foundation'; index: number }
  | { kind: 'tableau'; col: number; cardIndex: number };

interface Selection {
  loc: PileLoc;
  cards: Card[];
}

interface GameState {
  stock: Card[];
  waste: Card[];
  foundations: Card[][];
  tableau: Card[][];
  score: number;
  moves: number;
  recycleCount: number;
}

interface DragState {
  loc: PileLoc;
  cards: Card[];
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
}

const BEST_KEY = 'arcade-best-solitaire';
const SUITS: Suit[] = ['spades', 'hearts', 'clubs', 'diamonds'];
const RANK_LABEL = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

type PipPos = [number, number, boolean?];
const PIP_LAYOUTS: Record<number, PipPos[]> = {
  2: [[50, 18], [50, 82, true]],
  3: [[50, 18], [50, 50], [50, 82, true]],
  4: [[28, 18], [72, 18], [28, 82, true], [72, 82, true]],
  5: [[28, 18], [72, 18], [50, 50], [28, 82, true], [72, 82, true]],
  6: [[28, 18], [72, 18], [28, 50], [72, 50], [28, 82, true], [72, 82, true]],
  7: [[28, 18], [72, 18], [50, 34], [28, 50], [72, 50], [28, 82, true], [72, 82, true]],
  8: [[28, 18], [72, 18], [50, 34], [28, 50], [72, 50], [50, 66, true], [28, 82, true], [72, 82, true]],
  9: [
    [28, 15], [72, 15], [28, 38], [72, 38], [50, 50],
    [28, 62, true], [72, 62, true], [28, 85, true], [72, 85, true],
  ],
  10: [
    [28, 15], [72, 15], [50, 27], [28, 38], [72, 38],
    [28, 62, true], [72, 62, true], [50, 73, true], [28, 85, true], [72, 85, true],
  ],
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

const CourtEmblem = ({ rank, size }: { rank: number; size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    {rank === 13 && (
      <path d="M3 18h18v2.5H3V18zm1-2L2.5 7.5 8 11l4-6.5L16 11l5.5-3.5L20 16H4z" />
    )}
    {rank === 12 && (
      <path d="M4 18h16v2.2H4V18zm1.2-2L3.5 8.5 8.5 12 12 6l3.5 6 5-3.5L18.8 16H5.2zM12 3a1.4 1.4 0 1 1 0 2.8A1.4 1.4 0 0 1 12 3z" />
    )}
    {rank === 11 && (
      <path d="M12 2.5 19 6v5.5c0 4.8-3 8.5-7 10-4-1.5-7-5.2-7-10V6l7-3.5zm0 4.2L8.5 10l3.5 5 3.5-5L12 6.7z" />
    )}
  </svg>
);

const isRed = (suit: Suit) => suit === 'hearts' || suit === 'diamonds';

const cloneState = (s: GameState): GameState => ({
  stock: s.stock.map((c) => ({ ...c })),
  waste: s.waste.map((c) => ({ ...c })),
  foundations: s.foundations.map((f) => f.map((c) => ({ ...c }))),
  tableau: s.tableau.map((col) => col.map((c) => ({ ...c }))),
  score: s.score,
  moves: s.moves,
  recycleCount: s.recycleCount,
});

const createDeck = (): Card[] => {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (let rank = 1; rank <= 13; rank++) {
      deck.push({ id: `${suit}-${rank}`, suit, rank, faceUp: false });
    }
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
};

const dealGame = (): GameState => {
  const deck = createDeck();
  const tableau: Card[][] = Array.from({ length: 7 }, () => []);
  let cursor = 0;
  for (let col = 0; col < 7; col++) {
    for (let row = 0; row <= col; row++) {
      const card = { ...deck[cursor++], faceUp: row === col };
      tableau[col].push(card);
    }
  }
  const stock = deck.slice(cursor).map((c) => ({ ...c, faceUp: false }));
  return {
    stock,
    waste: [],
    foundations: [[], [], [], []],
    tableau,
    score: 0,
    moves: 0,
    recycleCount: 0,
  };
};

const canPlaceOnFoundation = (card: Card, pile: Card[]): boolean => {
  if (pile.length === 0) return card.rank === 1;
  const top = pile[pile.length - 1];
  return top.suit === card.suit && card.rank === top.rank + 1;
};

const canPlaceOnTableau = (card: Card, col: Card[]): boolean => {
  if (col.length === 0) return card.rank === 13;
  const top = col[col.length - 1];
  if (!top.faceUp) return false;
  return isRed(card.suit) !== isRed(top.suit) && card.rank === top.rank - 1;
};

const sameLoc = (a: PileLoc, b: PileLoc): boolean => {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'waste' && b.kind === 'waste') return true;
  if (a.kind === 'foundation' && b.kind === 'foundation') return a.index === b.index;
  if (a.kind === 'tableau' && b.kind === 'tableau') {
    return a.col === b.col && a.cardIndex === b.cardIndex;
  }
  return false;
};

const Solitaire = () => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const tableauRowRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<AudioContext | null>(null);
  const mutedRef = useRef(false);

  const [game, setGame] = useState<GameState>(() => dealGame());
  const [history, setHistory] = useState<GameState[]>([]);
  const [status, setStatus] = useState<Status>('ready');
  const [drawCount, setDrawCount] = useState<1 | 3>(1);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [autoCompleting, setAutoCompleting] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [winBonus, setWinBonus] = useState(0);
  const [muted, setMuted] = useState(false);
  const [best, setBest] = useState(() => {
    try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; }
  });
  const [layoutMetrics, setLayoutMetrics] = useState({ tableauH: 360, cardW: 88, cardH: 118 });

  const bestRef = useRef(best);
  const statusRef = useRef(status);
  const gameRef = useRef(game);
  const gameRevisionRef = useRef(0);
  const selectionRef = useRef(selection);
  const autoCompletingRef = useRef(autoCompleting);
  const elapsedRef = useRef(elapsedSec);

  const setSelectionState = useCallback((next: Selection | null) => {
    selectionRef.current = next;
    setSelection(next);
  }, []);

  const setGameState = useCallback((next: GameState) => {
    gameRef.current = next;
    setGame(next);
  }, []);

  useEffect(() => { statusRef.current = status; }, [status]);
  useEffect(() => { gameRef.current = game; }, [game]);
  useEffect(() => { autoCompletingRef.current = autoCompleting; }, [autoCompleting]);
  useEffect(() => { elapsedRef.current = elapsedSec; }, [elapsedSec]);

  const ensureAudio = useCallback(() => {
    if (!audioRef.current) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioRef.current = new Ctx();
    }
    if (audioRef.current.state === 'suspended') void audioRef.current.resume();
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

  const syncBest = useCallback((score: number) => {
    if (score > bestRef.current) {
      bestRef.current = score;
      setBest(score);
      try { localStorage.setItem(BEST_KEY, String(score)); } catch { /* ignore */ }
    }
  }, []);

  // Measure wrap & tableau container synchronously before first paint
  useLayoutEffect(() => {
    const wrapEl = wrapRef.current;
    const tabEl = tableauRowRef.current;
    if (!wrapEl || !tabEl) return;
    const updateMetrics = () => {
      const wrapRect = wrapEl.getBoundingClientRect();
      const tabRect = tabEl.getBoundingClientRect();
      const mobile = window.innerWidth <= 640;
      const gap = mobile ? 5 : 8;
      const pad = mobile ? 16 : 24;
      const colW = Math.max(32, (wrapRect.width - pad - gap * 6) / 7);
      const maxCardHByWidth = colW * 1.4;
      const maxCardHByHeight = Math.max(60, (wrapRect.height - pad - gap) * 0.30);
      const cardH = Math.floor(Math.min(132, maxCardHByWidth, maxCardHByHeight));
      const cardW = Math.floor(cardH * (5 / 7));
      setLayoutMetrics({
        tableauH: Math.max(150, tabRect.height),
        cardW,
        cardH,
      });
    };
    updateMetrics();
    const ro = new ResizeObserver(updateMetrics);
    ro.observe(wrapEl);
    ro.observe(tabEl);
    return () => ro.disconnect();
  }, []);

  // Timer tick while playing
  useEffect(() => {
    if (status !== 'playing') return;
    const id = window.setInterval(() => {
      setElapsedSec((t) => t + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [status]);

  const startNewGame = useCallback(() => {
    ensureAudio();
    gameRevisionRef.current += 1;
    setGameState(dealGame());
    setHistory([]);
    setSelectionState(null);
    setDrag(null);
    setAutoCompleting(false);
    setElapsedSec(0);
    setWinBonus(0);
    setStatus('playing');
    playTone(360, 620, 0.14, 'triangle', 0.045);
  }, [ensureAudio, playTone, setGameState, setSelectionState]);

  const togglePause = useCallback(() => {
    if (statusRef.current === 'playing') {
      gameRevisionRef.current += 1;
      setSelectionState(null);
      setDrag(null);
      setStatus('paused');
    } else if (statusRef.current === 'paused') {
      setStatus('playing');
    }
  }, [setSelectionState]);

  const toggleMute = useCallback(() => {
    mutedRef.current = !mutedRef.current;
    setMuted(mutedRef.current);
  }, []);

  const finishWin = useCallback((finalState: GameState) => {
    const bonus = Math.max(200, Math.round(30000 / Math.max(30, elapsedRef.current)));
    const total = finalState.score + bonus;
    const wonState = { ...finalState, score: total };
    setGameState(wonState);
    setWinBonus(bonus);
    setAutoCompleting(false);
    setSelectionState(null);
    setDrag(null);
    setStatus('won');
    syncBest(total);
    playTone(520, 1040, 0.35, 'triangle', 0.07);
    return wonState;
  }, [playTone, setGameState, setSelectionState, syncBest]);

  const commitMove = useCallback((prev: GameState, next: GameState) => {
    gameRevisionRef.current += 1;
    setHistory((h) => [...h.slice(-99), cloneState(prev)]);
    setSelectionState(null);
    const totalInFoundations = next.foundations.reduce((sum, f) => sum + f.length, 0);
    if (totalInFoundations === 52) {
      finishWin(next);
    } else {
      setGameState(next);
      syncBest(next.score);
    }
  }, [finishWin, setGameState, setSelectionState, syncBest]);

  const handleDraw = useCallback(() => {
    if (statusRef.current !== 'playing' || autoCompletingRef.current) return;
    ensureAudio();
    const cur = gameRef.current;
    if (cur.stock.length === 0 && cur.waste.length === 0) return;

    const next = cloneState(cur);
    if (next.stock.length > 0) {
      const n = Math.min(drawCount, next.stock.length);
      for (let i = 0; i < n; i++) {
        const card = next.stock.pop()!;
        card.faceUp = true;
        next.waste.push(card);
      }
      playTone(280, 380, 0.05, 'sine', 0.03);
    } else {
      next.stock = next.waste.reverse().map((c) => ({ ...c, faceUp: false }));
      next.waste = [];
      next.recycleCount += 1;
      if (drawCount === 1 && next.recycleCount > 1) {
        next.score = Math.max(0, next.score - 20);
      }
      playTone(240, 180, 0.08, 'sine', 0.03);
    }
    next.moves += 1;
    commitMove(cur, next);
  }, [commitMove, drawCount, ensureAudio, playTone]);

  const executeMove = useCallback((
    srcLoc: PileLoc,
    dest: { kind: 'foundation'; index: number } | { kind: 'tableau'; col: number },
  ): boolean => {
    const cur = gameRef.current;
    const next = cloneState(cur);
    let moving: Card[] = [];

    if (srcLoc.kind === 'waste') {
      if (next.waste.length === 0) return false;
      moving = [next.waste.pop()!];
    } else if (srcLoc.kind === 'foundation') {
      if (dest.kind === 'foundation' && dest.index === srcLoc.index) return false;
      const pile = next.foundations[srcLoc.index];
      if (pile.length === 0) return false;
      moving = [pile.pop()!];
    } else {
      if (dest.kind === 'tableau' && dest.col === srcLoc.col) return false;
      const col = next.tableau[srcLoc.col];
      if (srcLoc.cardIndex < 0 || srcLoc.cardIndex >= col.length) return false;
      if (!col[srcLoc.cardIndex].faceUp) return false;
      moving = col.splice(srcLoc.cardIndex);
      if (col.length > 0 && !col[col.length - 1].faceUp) {
        col[col.length - 1].faceUp = true;
        next.score += 5;
      }
    }

    if (moving.length === 0) return false;
    const lead = moving[0];

    if (dest.kind === 'foundation') {
      if (moving.length !== 1) return false;
      const target = next.foundations[dest.index];
      if (!canPlaceOnFoundation(lead, target)) return false;
      target.push(lead);
      if (srcLoc.kind !== 'foundation') next.score += 10;
      playTone(540, 760, 0.08, 'triangle', 0.045);
    } else {
      const target = next.tableau[dest.col];
      if (!canPlaceOnTableau(lead, target)) return false;
      target.push(...moving);
      if (srcLoc.kind === 'waste') next.score += 5;
      else if (srcLoc.kind === 'foundation') next.score = Math.max(0, next.score - 15);
      playTone(340, 440, 0.06, 'sine', 0.035);
    }

    next.moves += 1;
    commitMove(cur, next);
    return true;
  }, [commitMove, playTone]);

  const tryAutoMove = useCallback((loc: PileLoc, cards: Card[]): boolean => {
    const cur = gameRef.current;
    if (cards.length === 1) {
      for (let fi = 0; fi < 4; fi++) {
        if (loc.kind === 'foundation' && loc.index === fi) continue;
        if (canPlaceOnFoundation(cards[0], cur.foundations[fi])) {
          return executeMove(loc, { kind: 'foundation', index: fi });
        }
      }
    }
    // Prefer non-empty tableau columns before empty ones (avoid bouncing Kings between empty columns)
    for (let col = 0; col < 7; col++) {
      if (loc.kind === 'tableau' && loc.col === col) continue;
      if (cur.tableau[col].length > 0 && canPlaceOnTableau(cards[0], cur.tableau[col])) {
        return executeMove(loc, { kind: 'tableau', col });
      }
    }
    for (let col = 0; col < 7; col++) {
      if (loc.kind === 'tableau' && loc.col === col) continue;
      if (cur.tableau[col].length === 0 && canPlaceOnTableau(cards[0], cur.tableau[col])) {
        if (loc.kind === 'tableau' && loc.cardIndex === 0) continue;
        return executeMove(loc, { kind: 'tableau', col });
      }
    }
    return false;
  }, [executeMove]);

  const handleUndo = useCallback(() => {
    if (statusRef.current !== 'playing' || autoCompletingRef.current) return;
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((h) => (h.length > 0 ? h.slice(0, -1) : h));
    const restored = cloneState(prev);
    gameRevisionRef.current += 1;
    setGameState(restored);
    setSelectionState(null);
    setDrag(null);
    playTone(300, 220, 0.06, 'sine', 0.03);
  }, [history, playTone, setGameState, setSelectionState]);

  const canAutoComplete = useMemo(() => {
    if (status !== 'playing' || autoCompleting) return false;
    if (game.stock.length > 0 || game.waste.length > 0) return false;
    const totalF = game.foundations.reduce((s, f) => s + f.length, 0);
    if (totalF === 52) return false;
    return game.tableau.every((col) => col.every((c) => c.faceUp));
  }, [autoCompleting, game, status]);

  // Animated auto-complete loop
  useEffect(() => {
    if (!autoCompleting || status !== 'playing') return;
    const id = window.setInterval(() => {
      const cur = gameRef.current;
      let bestMove: { col: number; fi: number; rank: number } | null = null;
      for (let col = 0; col < 7; col++) {
        const stack = cur.tableau[col];
        if (stack.length === 0) continue;
        const top = stack[stack.length - 1];
        for (let fi = 0; fi < 4; fi++) {
          if (canPlaceOnFoundation(top, cur.foundations[fi])) {
            if (!bestMove || top.rank < bestMove.rank) {
              bestMove = { col, fi, rank: top.rank };
            }
            break;
          }
        }
      }
      if (!bestMove) {
        setAutoCompleting(false);
        return;
      }
      executeMove(
        { kind: 'tableau', col: bestMove.col, cardIndex: cur.tableau[bestMove.col].length - 1 },
        { kind: 'foundation', index: bestMove.fi },
      );
    }, 70);
    return () => window.clearInterval(id);
  }, [autoCompleting, executeMove, status]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter') {
        if (statusRef.current === 'ready' || statusRef.current === 'won') {
          e.preventDefault();
          startNewGame();
          return;
        }
        if (statusRef.current === 'paused') {
          e.preventDefault();
          togglePause();
          return;
        }
        if (e.key === ' ' && statusRef.current === 'playing') {
          e.preventDefault();
          handleDraw();
          return;
        }
      }
      if (e.key === 'z' || e.key === 'Z') {
        e.preventDefault();
        handleUndo();
      } else if (e.key === 'n' || e.key === 'N') {
        startNewGame();
      } else if (e.key === 'a' || e.key === 'A') {
        if (canAutoComplete) setAutoCompleting(true);
      } else if (e.key === 'p' || e.key === 'P') {
        if (statusRef.current === 'playing' || statusRef.current === 'paused') togglePause();
      } else if (e.key === 'Escape') {
        if (selectionRef.current) setSelectionState(null);
        else if (statusRef.current === 'playing' || statusRef.current === 'paused') togglePause();
      } else if (e.key === 'm' || e.key === 'M') {
        toggleMute();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canAutoComplete, handleDraw, handleUndo, setSelectionState, startNewGame, toggleMute, togglePause]);

  // Stop the clock when the tab is hidden or the shell asks the game to pause.
  useEffect(() => onArcadePause(() => {
    if (statusRef.current === 'playing') togglePause();
  }), [togglePause]);

  const handleCardTap = useCallback((loc: PileLoc, cards: Card[]) => {
    if (statusRef.current !== 'playing' || autoCompletingRef.current) return;
    ensureAudio();
    const sel = selectionRef.current;

    if (sel) {
      if (sameLoc(sel.loc, loc)) {
        if (!tryAutoMove(loc, cards)) setSelectionState(null);
        return;
      }
      if (loc.kind === 'foundation' && executeMove(sel.loc, { kind: 'foundation', index: loc.index })) return;
      if (loc.kind === 'tableau' && executeMove(sel.loc, { kind: 'tableau', col: loc.col })) return;
    }

    setSelectionState({ loc, cards });
  }, [ensureAudio, executeMove, setSelectionState, tryAutoMove]);

  const startCardPointer = useCallback((
    e: React.PointerEvent<HTMLElement>,
    loc: PileLoc,
    cards: Card[],
  ) => {
    if (e.button !== 0 || statusRef.current !== 'playing' || autoCompletingRef.current) return;
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const pointerId = e.pointerId;
    const gameRevision = gameRevisionRef.current;
    const offsetX = startX - rect.left;
    const offsetY = startY - rect.top;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId || gameRevisionRef.current !== gameRevision) return;
      if (statusRef.current !== 'playing' || autoCompletingRef.current) return;
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) return;
      if (!moved) {
        moved = true;
        ensureAudio();
        setSelectionState(null);
      }
      setDrag({
        loc,
        cards,
        x: ev.clientX,
        y: ev.clientY,
        offsetX,
        offsetY,
        width: rect.width,
        height: rect.height,
      });
    };

    const onEnd = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      setDrag(null);

      if (
        ev.type === 'pointercancel'
        || gameRevisionRef.current !== gameRevision
        || statusRef.current !== 'playing'
        || autoCompletingRef.current
      ) return;

      if (!moved) {
        handleCardTap(loc, cards);
        return;
      }

      const els = document.elementsFromPoint(ev.clientX, ev.clientY);
      for (const el of els) {
        const dropEl = (el as HTMLElement).closest('[data-drop-kind]') as HTMLElement | null;
        if (!dropEl) continue;
        const kind = dropEl.dataset.dropKind;
        const idx = Number(dropEl.dataset.dropIndex);
        if (kind === 'foundation' && Number.isFinite(idx)) {
          if (executeMove(loc, { kind: 'foundation', index: idx })) return;
        } else if (kind === 'tableau' && Number.isFinite(idx)) {
          if (executeMove(loc, { kind: 'tableau', col: idx })) return;
        }
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  }, [ensureAudio, executeMove, handleCardTap, setSelectionState]);

  const handleEmptySlotClick = useCallback((dest: { kind: 'foundation'; index: number } | { kind: 'tableau'; col: number }) => {
    if (statusRef.current !== 'playing' || autoCompletingRef.current) return;
    if (selectionRef.current) {
      if (!executeMove(selectionRef.current.loc, dest)) {
        setSelectionState(null);
      }
    }
  }, [executeMove, setSelectionState]);

  const isHiddenByDrag = (loc: PileLoc): boolean => {
    if (!drag) return false;
    if (drag.loc.kind === 'waste' && loc.kind === 'waste') return true;
    if (drag.loc.kind === 'foundation' && loc.kind === 'foundation') return drag.loc.index === loc.index;
    if (drag.loc.kind === 'tableau' && loc.kind === 'tableau') {
      return drag.loc.col === loc.col && loc.cardIndex >= drag.loc.cardIndex;
    }
    return false;
  };

  const isSelectedCard = (loc: PileLoc): boolean => {
    if (!selection) return false;
    if (selection.loc.kind === 'waste' && loc.kind === 'waste') return true;
    if (selection.loc.kind === 'foundation' && loc.kind === 'foundation') return selection.loc.index === loc.index;
    if (selection.loc.kind === 'tableau' && loc.kind === 'tableau') {
      return selection.loc.col === loc.col && loc.cardIndex >= selection.loc.cardIndex;
    }
    return false;
  };

  const fmtTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const renderCardBack = (clickable = false, count?: number) => (
    <div className={`${styles.card} ${styles.cardBack} ${clickable ? styles.cardBackClickable : ''}`}>
      <div className={styles.cardBackPattern}>
        <div className={styles.cardBackMedallion} />
      </div>
      {count !== undefined && <span className={styles.stockCount}>{count}</span>}
    </div>
  );

  const renderCardFace = (card: Card, extraClass = '') => {
    const red = isRed(card.suit);
    const rank = RANK_LABEL[card.rank];
    const compact = layoutMetrics.cardW < 62;
    const cornerSuitSize = compact ? 9 : 11;
    const pipSize = Math.max(9, Math.round(layoutMetrics.cardW * 0.17));
    const pips = PIP_LAYOUTS[card.rank];

    return (
      <div className={`${styles.card} ${red ? styles.cardRed : styles.cardBlack} ${extraClass}`}>
        <div className={styles.cornerTL}>
          <span>{rank}</span>
          <SuitIcon suit={card.suit} size={cornerSuitSize} />
        </div>
        <div className={styles.cornerSuitTop}>
          <SuitIcon suit={card.suit} size={Math.max(8, cornerSuitSize - 2)} />
        </div>

        {card.rank === 1 && (
          <div className={styles.aceCenter}>
            <SuitIcon suit={card.suit} size={Math.round(layoutMetrics.cardW * 0.44)} />
          </div>
        )}

        {card.rank >= 2 && card.rank <= 10 && pips && !compact && (
          <div className={styles.pipField}>
            {pips.map(([x, y, flip], i) => (
              <span
                key={i}
                className={`${styles.pip} ${flip ? styles.pipFlip : ''}`}
                style={{ left: `${x}%`, top: `${y}%` }}
              >
                <SuitIcon suit={card.suit} size={pipSize} />
              </span>
            ))}
          </div>
        )}

        {card.rank >= 2 && card.rank <= 10 && compact && (
          <div className={styles.aceCenter}>
            <SuitIcon suit={card.suit} size={Math.round(layoutMetrics.cardW * 0.38)} />
          </div>
        )}

        {card.rank >= 11 && (
          <div className={`${styles.courtFrame} ${red ? styles.courtFrameRed : ''}`}>
            <CourtEmblem rank={card.rank} size={Math.round(layoutMetrics.cardW * 0.34)} />
            <div className={styles.courtBadge}>{rank}</div>
            <SuitIcon suit={card.suit} size={Math.round(layoutMetrics.cardW * 0.22)} />
          </div>
        )}

        <div className={styles.cornerBR}>
          <span>{rank}</span>
          <SuitIcon suit={card.suit} size={cornerSuitSize} />
        </div>
      </div>
    );
  };

  const getColumnOffsets = (col: Card[]): number[] => {
    const { tableauH, cardH } = layoutMetrics;
    let downCount = 0;
    let upCount = 0;
    for (let i = 0; i < col.length - 1; i++) {
      if (col[i].faceUp) upCount++;
      else downCount++;
    }
    const baseDown = Math.round(cardH * 0.14);
    const baseUp = Math.round(cardH * 0.27);
    const avail = Math.max(24, tableauH - cardH - 4);
    const needed = downCount * baseDown + upCount * baseUp;
    const scale = needed > avail ? avail / needed : 1;
    const downStep = Math.max(5, baseDown * scale);
    const upStep = Math.max(12, baseUp * scale);

    const offsets: number[] = [];
    let y = 0;
    for (let i = 0; i < col.length; i++) {
      offsets.push(y);
      y += col[i].faceUp ? upStep : downStep;
    }
    return offsets;
  };

  const handleOverlayPointer = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if (status === 'ready' || status === 'won') startNewGame();
  };

  const visibleWaste = game.waste.slice(-Math.min(3, game.waste.length));

  return (
    <>
      <div className={styles.hud}>
        <div className={styles.hudStats}>
          <div className={styles.stat}><span>Score</span><strong>{game.score}</strong></div>
          <div className={styles.stat}><span>Moves</span><strong>{game.moves}</strong></div>
          <div className={styles.stat}><span>Time</span><strong>{fmtTime(elapsedSec)}</strong></div>
          <div className={styles.stat}><span>Hi</span><strong>{best}</strong></div>
        </div>
        <div className={styles.hudActions}>
          <button
            className={`${styles.hudBtn} ${canAutoComplete ? styles.hudBtnAccent : ''}`}
            disabled={!canAutoComplete}
            onClick={() => setAutoCompleting(true)}
            title="Auto-complete when all cards are uncovered"
          >
            [AUTO]
          </button>
          <button
            className={styles.hudBtn}
            onClick={() => setDrawCount((d) => (d === 1 ? 3 : 1))}
            title="Toggle draw 1 or draw 3"
          >
            [DRAW:{drawCount}]
          </button>
          <button
            className={styles.hudBtn}
            onClick={handleUndo}
            disabled={history.length === 0 || status !== 'playing' || autoCompleting}
          >
            [UNDO]
          </button>
          <button className={styles.hudBtn} onClick={startNewGame}>[NEW]</button>
          <button className={styles.hudBtn} onClick={toggleMute}>[SND:{muted ? 'OFF' : 'ON'}]</button>
        </div>
      </div>

      <div
        ref={wrapRef}
        className={`${styles.wrap} ${selection ? styles.wrapSelecting : ''}`}
        style={{
          '--card-w': `${layoutMetrics.cardW}px`,
          '--card-h': `${layoutMetrics.cardH}px`,
        } as React.CSSProperties}
        onPointerDown={(e) => {
          if (!selectionRef.current) return;
          // Keep a selected card active when clicking an empty pile destination.
          if ((e.target as Element).closest('[data-drop-empty="true"]')) return;
          setSelectionState(null);
        }}
      >
        <div className={styles.topRow}>
          {/* Stock */}
          <div
            className={`${styles.slot} ${selection && game.stock.length === 0 ? styles.slotDimmed : ''}`}
            onClick={handleDraw}
            role="button"
            aria-label="Draw from stock"
          >
            {game.stock.length > 0 ? (
              renderCardBack(true, game.stock.length)
            ) : (
              <span>{game.waste.length > 0 ? '\u21BB' : '\u00D7'}</span>
            )}
          </div>

          {/* Waste (spans columns 2-3 for Draw 3 fan) */}
          <div className={styles.wasteWrap}>
            <div className={styles.wasteSlot}>
              {visibleWaste.length === 0 ? (
                <div
                  className={`${styles.slot} ${selection ? styles.slotDimmed : ''}`}
                  style={{ cursor: 'default' }}
                />
              ) : (
                visibleWaste.map((card, idx) => {
                  const isTop = idx === visibleWaste.length - 1;
                  const hidden = isTop && isHiddenByDrag({ kind: 'waste' });
                  const selected = isTop && isSelectedCard({ kind: 'waste' });
                  return (
                    <div
                      key={card.id}
                      className={styles.wasteCard}
                      style={{
                        left: `${idx * 18}px`,
                        zIndex: idx + 1,
                        opacity: hidden ? 0 : 1,
                        pointerEvents: isTop ? 'auto' : 'none',
                      }}
                      onPointerDown={
                        isTop ? (e) => startCardPointer(e, { kind: 'waste' }, [card]) : undefined
                      }
                    >
                      {renderCardFace(card, selected ? styles.cardSelected : '')}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* 4 Foundation piles */}
          {game.foundations.map((pile, fi) => {
            const top = pile[pile.length - 1];
            const hidden = isHiddenByDrag({ kind: 'foundation', index: fi });
            const selected = isSelectedCard({ kind: 'foundation', index: fi });
            const underCard = hidden ? pile[pile.length - 2] : top;
            const canDrop = Boolean(
              selection && selection.cards.length === 1 && canPlaceOnFoundation(selection.cards[0], pile),
            );
            const cardClasses = [
              selected ? styles.cardSelected : '',
              canDrop ? styles.cardDropTarget : '',
            ].filter(Boolean).join(' ');
            return (
              <div
                key={`f-${fi}`}
                data-drop-kind="foundation"
                data-drop-index={fi}
                data-drop-empty={pile.length === 0 ? 'true' : undefined}
                className={`${styles.slot} ${selection && pile.length === 0 && !canDrop ? styles.slotDimmed : ''} ${selected ? styles.slotSource : ''} ${canDrop ? styles.slotActive : ''}`}
                onClick={() => handleEmptySlotClick({ kind: 'foundation', index: fi })}
              >
                {underCard ? (
                  <div
                    style={{ width: '100%', height: '100%' }}
                    onPointerDown={
                      !hidden && top
                        ? (e) => startCardPointer(e, { kind: 'foundation', index: fi }, [top])
                        : undefined
                    }
                  >
                    {renderCardFace(underCard, cardClasses)}
                  </div>
                ) : (
                  <span>A</span>
                )}
              </div>
            );
          })}
        </div>

        {/* 7 Tableau columns */}
        <div className={styles.tableauRow} ref={tableauRowRef}>
          {game.tableau.map((col, ci) => {
            const offsets = getColumnOffsets(col);
            const canDrop = Boolean(selection && canPlaceOnTableau(selection.cards[0], col));
            return (
              <div
                key={`t-${ci}`}
                data-drop-kind="tableau"
                data-drop-index={ci}
                data-drop-empty={col.length === 0 ? 'true' : undefined}
                className={styles.tableauCol}
                onClick={() => {
                  if (col.length === 0) handleEmptySlotClick({ kind: 'tableau', col: ci });
                }}
              >
                {col.length === 0 ? (
                  <div className={`${styles.tableauEmpty} ${canDrop ? styles.tableauEmptyActive : ''}`}>
                    K
                  </div>
                ) : (
                  col.map((card, cardIdx) => {
                    const loc: PileLoc = { kind: 'tableau', col: ci, cardIndex: cardIdx };
                    const hidden = isHiddenByDrag(loc);
                    const selected = isSelectedCard(loc);
                    const isDropTarget = canDrop && cardIdx === col.length - 1;
                    const stackSlice = col.slice(cardIdx);
                    const cardClasses = [
                      selected ? styles.cardSelected : '',
                      isDropTarget ? styles.cardDropTarget : '',
                    ].filter(Boolean).join(' ');
                    return (
                      <div
                        key={card.id}
                        className={styles.cardStack}
                        style={{
                          top: `${offsets[cardIdx]}px`,
                          zIndex: cardIdx + 1,
                          opacity: hidden ? 0 : 1,
                        }}
                        onPointerDown={
                          card.faceUp ? (e) => startCardPointer(e, loc, stackSlice) : undefined
                        }
                      >
                        {card.faceUp ? (
                          renderCardFace(card, cardClasses)
                        ) : (
                          renderCardBack()
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            );
          })}
        </div>

        {/* Floating dragged card stack */}
        {drag && (
          <div
            className={styles.dragLayer}
            style={{
              left: `${drag.x - drag.offsetX}px`,
              top: `${drag.y - drag.offsetY}px`,
              width: `${drag.width}px`,
              height: `${drag.height}px`,
            }}
          >
            {drag.cards.map((card, i) => (
              <div
                key={card.id}
                className={styles.cardStack}
                style={{ top: `${i * Math.round(layoutMetrics.cardH * 0.25)}px`, zIndex: i + 1 }}
              >
                {renderCardFace(card, styles.cardSelected)}
              </div>
            ))}
          </div>
        )}

        {status !== 'playing' && (
          <div className={styles.overlay} onPointerDown={handleOverlayPointer}>
            {status === 'ready' && (
              <>
                <div className={styles.overlayTitle}>SOLITAIRE</div>
                <div className={styles.overlaySub}>Klondike · Build 4 foundations Ace to King</div>
                <div className={styles.overlayHint}>DRAG OR CLICK CARDS · TAP TWICE TO AUTO-MOVE · SPACE DRAW · Z UNDO</div>
                <button className={styles.actionBtn} onClick={startNewGame}>Deal</button>
              </>
            )}
            {status === 'paused' && (
              <>
                <div className={styles.overlayTitle}>Paused</div>
                <button className={styles.actionBtn} onClick={togglePause}>Resume</button>
                <div className={styles.overlayHint}>Press P or Space to resume</div>
              </>
            )}
            {status === 'won' && (
              <>
                <div className={styles.overlayTitle}>YOU WIN</div>
                <div className={styles.overlaySub}>
                  Score {game.score} (+{winBonus} time bonus) · {game.moves} moves · {fmtTime(elapsedSec)}
                </div>
                <button className={styles.actionBtn} onClick={startNewGame}>Deal Again</button>
                <div className={styles.overlayHint}>Press Space or tap to play again</div>
              </>
            )}
          </div>
        )}
      </div>
    </>
  );
};

export default Solitaire;
