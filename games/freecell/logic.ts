export type Suit = 'spades' | 'hearts' | 'clubs' | 'diamonds';

export interface Card {
  id: string;
  suit: Suit;
  rank: number; // 1 (A) .. 13 (K)
}

export interface GameState {
  freeCells: (Card | null)[];
  foundations: Card[][];
  tableau: Card[][];
  score: number;
  moves: number;
}

export type TableauSource = { kind: 'tableau'; col: number; cardIndex: number };
export type Source =
  | TableauSource
  | { kind: 'freeCell'; index: number }
  | { kind: 'foundation'; index: number };

export type Destination =
  | { kind: 'tableau'; col: number }
  | { kind: 'freeCell'; index: number }
  | { kind: 'foundation'; index: number };

export const SUITS: Suit[] = ['spades', 'hearts', 'clubs', 'diamonds'];
export const COLUMN_COUNT = 8;
export const FREE_CELL_COUNT = 4;
export const FOUNDATION_COUNT = 4;
export const TOTAL_CARDS = 52;

export const isRed = (suit: Suit) => suit === 'hearts' || suit === 'diamonds';

export const cloneGame = (game: GameState): GameState => ({
  freeCells: game.freeCells.map((card) => (card ? { ...card } : null)),
  foundations: game.foundations.map((pile) => pile.map((card) => ({ ...card }))),
  tableau: game.tableau.map((column) => column.map((card) => ({ ...card }))),
  score: game.score,
  moves: game.moves,
});

export const createDeck = (random: () => number = Math.random): Card[] => {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (let rank = 1; rank <= 13; rank++) {
      deck.push({ id: `${suit}-${rank}`, suit, rank });
    }
  }
  for (let index = deck.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [deck[index], deck[other]] = [deck[other], deck[index]];
  }
  return deck;
};

export const dealGame = (random: () => number = Math.random): GameState => {
  const deck = createDeck(random);
  const tableau: Card[][] = Array.from({ length: COLUMN_COUNT }, () => []);

  deck.forEach((deckCard, index) => {
    tableau[index % COLUMN_COUNT].push({ ...deckCard });
  });

  return {
    freeCells: Array.from({ length: FREE_CELL_COUNT }, () => null),
    foundations: Array.from({ length: FOUNDATION_COUNT }, () => []),
    tableau,
    score: 0,
    moves: 0,
  };
};

export const sameSource = (a: Source, b: Source): boolean => {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'tableau' && b.kind === 'tableau') {
    return a.col === b.col && a.cardIndex === b.cardIndex;
  }
  if (a.kind === 'freeCell' && b.kind === 'freeCell') return a.index === b.index;
  if (a.kind === 'foundation' && b.kind === 'foundation') return a.index === b.index;
  return false;
};

export const sameDestination = (a: Destination, b: Destination): boolean => {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'tableau' && b.kind === 'tableau') return a.col === b.col;
  if (a.kind === 'freeCell' && b.kind === 'freeCell') return a.index === b.index;
  if (a.kind === 'foundation' && b.kind === 'foundation') return a.index === b.index;
  return false;
};

export const sourceAsDestination = (source: Source): Destination => {
  if (source.kind === 'tableau') return { kind: 'tableau', col: source.col };
  if (source.kind === 'freeCell') return { kind: 'freeCell', index: source.index };
  return { kind: 'foundation', index: source.index };
};

export const isOrderedSequence = (cards: Card[]): boolean => {
  if (cards.length === 0) return false;
  for (let index = 1; index < cards.length; index++) {
    const upper = cards[index - 1];
    const lower = cards[index];
    if (upper.rank !== lower.rank + 1) return false;
    if (isRed(upper.suit) === isRed(lower.suit)) return false;
  }
  return true;
};

/**
 * Returns the cards a source can physically lift. For tableau cards this is
 * the suffix beginning at cardIndex, but only when it is already a descending
 * alternating-color sequence. Free cells expose one card; foundation cards
 * stay home under standard FreeCell rules (use undo to reverse a mistake).
 */
export const movableCards = (game: GameState, source: Source): Card[] | null => {
  if (source.kind === 'tableau') {
    const column = game.tableau[source.col];
    if (!column || source.cardIndex < 0 || source.cardIndex >= column.length) return null;
    const cards = column.slice(source.cardIndex);
    return isOrderedSequence(cards) ? cards : null;
  }
  if (source.kind === 'freeCell') {
    const card = game.freeCells[source.index];
    return card ? [card] : null;
  }
  return null;
};

export const countEmptyFreeCells = (game: GameState) =>
  game.freeCells.filter((card) => card === null).length;

export const countEmptyColumns = (game: GameState) =>
  game.tableau.filter((column) => column.length === 0).length;

/**
 * Maximum sequence length representable as a series of single-card moves.
 * An empty destination column cannot also be used as temporary storage.
 */
export const maxMovableCards = (game: GameState, targetCol?: number): number => {
  let emptyColumns = countEmptyColumns(game);
  if (
    targetCol !== undefined
    && targetCol >= 0
    && targetCol < COLUMN_COUNT
    && game.tableau[targetCol].length === 0
  ) {
    emptyColumns -= 1;
  }
  return (countEmptyFreeCells(game) + 1) * (2 ** Math.max(0, emptyColumns));
};

export const canPlaceOnTableau = (card: Card, column: Card[]): boolean => {
  if (column.length === 0) return true;
  const top = column[column.length - 1];
  return isRed(card.suit) !== isRed(top.suit) && card.rank === top.rank - 1;
};

export const canPlaceOnFoundation = (card: Card, pile: Card[]): boolean => {
  if (pile.length === 0) return card.rank === 1;
  const top = pile[pile.length - 1];
  return top.suit === card.suit && card.rank === top.rank + 1;
};

export const canMove = (game: GameState, source: Source, dest: Destination): boolean => {
  const moving = movableCards(game, source);
  if (!moving) return false;

  if (source.kind === 'tableau' && dest.kind === 'tableau' && source.col === dest.col) return false;
  if (source.kind === 'freeCell' && dest.kind === 'freeCell' && source.index === dest.index) return false;
  if (source.kind === 'foundation' && dest.kind === 'foundation' && source.index === dest.index) return false;

  if (dest.kind === 'tableau') {
    const column = game.tableau[dest.col];
    if (!column) return false;
    if (moving.length > maxMovableCards(game, dest.col)) return false;
    return canPlaceOnTableau(moving[0], column);
  }

  if (dest.kind === 'freeCell') {
    return moving.length === 1 && game.freeCells[dest.index] === null;
  }

  const pile = game.foundations[dest.index];
  return moving.length === 1 && !!pile && canPlaceOnFoundation(moving[0], pile);
};

export const moveBlockReason = (game: GameState, source: Source, dest: Destination): string => {
  const moving = movableCards(game, source);
  if (!moving) {
    if (source.kind === 'foundation') return 'Foundation cards cannot move back into play';
    return source.kind === 'tableau'
      ? 'That stack is not a descending alternating sequence'
      : 'No movable card is there';
  }

  if (source.kind === 'tableau' && dest.kind === 'tableau' && source.col === dest.col) {
    return 'Choose a different column';
  }
  if (source.kind === 'freeCell' && dest.kind === 'freeCell' && source.index === dest.index) {
    return 'That card is already in this cell';
  }
  if (source.kind === 'foundation' && dest.kind === 'foundation' && source.index === dest.index) {
    return 'That card is already on this foundation';
  }

  if (dest.kind === 'tableau') {
    const column = game.tableau[dest.col];
    if (!column) return 'That column does not exist';
    if (!canPlaceOnTableau(moving[0], column)) {
      return column.length === 0
        ? 'Only ordered sequences can move there'
        : 'Tableau builds downward in alternating colors';
    }
    const capacity = maxMovableCards(game, dest.col);
    if (moving.length > capacity) {
      return `Need space for ${moving.length} cards — only ${capacity} can move now`;
    }
  } else if (dest.kind === 'freeCell') {
    if (moving.length !== 1) return 'Only one card can occupy a free cell';
    if (game.freeCells[dest.index] !== null) return 'That free cell is occupied';
  } else {
    if (moving.length !== 1) return 'Foundations accept one card at a time';
    const pile = game.foundations[dest.index];
    if (!pile) return 'That foundation does not exist';
    if (!canPlaceOnFoundation(moving[0], pile)) {
      return 'Foundations build upward by suit from Ace to King';
    }
  }
  return 'That move is not legal';
};

export const applyMove = (game: GameState, source: Source, dest: Destination): GameState | null => {
  if (!canMove(game, source, dest)) return null;
  const next = cloneGame(game);
  let moving: Card[];

  if (source.kind === 'tableau') {
    moving = next.tableau[source.col].splice(source.cardIndex);
  } else if (source.kind === 'freeCell') {
    const card = next.freeCells[source.index];
    if (!card) return null;
    next.freeCells[source.index] = null;
    moving = [card];
  } else {
    const card = next.foundations[source.index].pop();
    if (!card) return null;
    moving = [card];
  }

  if (dest.kind === 'tableau') {
    next.tableau[dest.col].push(...moving);
  } else if (dest.kind === 'freeCell') {
    next.freeCells[dest.index] = moving[0];
  } else {
    next.foundations[dest.index].push(moving[0]);
  }

  next.moves += 1;
  if (dest.kind === 'foundation' && source.kind !== 'foundation') next.score += 10;
  return next;
};

export const countFoundationCards = (game: GameState) =>
  game.foundations.reduce((total, pile) => total + pile.length, 0);

export const isGameWon = (game: GameState) => countFoundationCards(game) === TOTAL_CARDS;

export const foundationRanksBySuit = (game: GameState): Record<Suit, number> => {
  const ranks: Record<Suit, number> = { spades: 0, hearts: 0, clubs: 0, diamonds: 0 };
  for (const pile of game.foundations) {
    const top = pile[pile.length - 1];
    if (top) ranks[top.suit] = Math.max(ranks[top.suit], top.rank);
  }
  return ranks;
};

/**
 * Conservative FreeCell auto-move safety: aces and twos are always safe;
 * higher cards are safe once both opposite-color foundations have passed the
 * rank that could still need this card as tableau support.
 */
export const isSafeFoundationMove = (game: GameState, card: Card): boolean => {
  if (card.rank <= 2) return true;
  const ranks = foundationRanksBySuit(game);
  const oppositeSuits: Suit[] = isRed(card.suit) ? ['spades', 'clubs'] : ['hearts', 'diamonds'];
  return oppositeSuits.every((suit) => ranks[suit] >= card.rank - 1);
};

export const findFoundationDestination = (game: GameState, card: Card): number | null => {
  for (let index = 0; index < game.foundations.length; index++) {
    if (canPlaceOnFoundation(card, game.foundations[index])) return index;
  }
  return null;
};

export type SafeFoundationMove = {
  source: Source;
  dest: { kind: 'foundation'; index: number };
  card: Card;
};

export const findSafeFoundationMove = (game: GameState): SafeFoundationMove | null => {
  const candidates: SafeFoundationMove[] = [];

  game.tableau.forEach((column, col) => {
    const card = column[column.length - 1];
    if (!card || !isSafeFoundationMove(game, card)) return;
    const index = findFoundationDestination(game, card);
    if (index !== null) {
      candidates.push({
        source: { kind: 'tableau', col, cardIndex: column.length - 1 },
        dest: { kind: 'foundation', index },
        card,
      });
    }
  });

  game.freeCells.forEach((card, index) => {
    if (!card || !isSafeFoundationMove(game, card)) return;
    const foundationIndex = findFoundationDestination(game, card);
    if (foundationIndex !== null) {
      candidates.push({
        source: { kind: 'freeCell', index },
        dest: { kind: 'foundation', index: foundationIndex },
        card,
      });
    }
  });

  candidates.sort((a, b) => a.card.rank - b.card.rank);
  return candidates[0] ?? null;
};

export const collectSafeFoundationMoves = (game: GameState): { game: GameState; count: number } => {
  let next = cloneGame(game);
  let count = 0;

  while (count < TOTAL_CARDS) {
    const move = findSafeFoundationMove(next);
    if (!move) break;
    const applied = applyMove(next, move.source, move.dest);
    if (!applied) break;
    next = applied;
    count++;
  }

  return { game: next, count };
};

export interface HintMove {
  source: Source;
  dest: Destination;
  reason: string;
}

const SUIT_SYMBOL: Record<Suit, string> = {
  spades: '♠',
  hearts: '♥',
  clubs: '♣',
  diamonds: '♦',
};

const RANK_NAMES = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export const formatCardLabel = (card: Card): string =>
  `${RANK_NAMES[card.rank] ?? String(card.rank)}${SUIT_SYMBOL[card.suit]}`;

export const gameFingerprint = (game: GameState): string => {
  const cells = game.freeCells.map((card) => card?.id ?? '').join(',');
  const foundations = game.foundations.map((pile) => pile[pile.length - 1]?.id ?? '').join(',');
  const tableau = game.tableau.map((column) => column.map((card) => card.id).join('.')).join('|');
  return `${cells}#${foundations}#${tableau}`;
};

const isOrderedPair = (upper: Card, lower: Card) =>
  upper.rank === lower.rank + 1 && isRed(upper.suit) !== isRed(lower.suit);

const canMoveCardToNonEmptyTableau = (game: GameState, source: TableauSource): boolean => {
  for (let col = 0; col < COLUMN_COUNT; col++) {
    if (col === source.col || game.tableau[col].length === 0) continue;
    if (canMove(game, source, { kind: 'tableau', col })) return true;
  }
  return false;
};

const targetTopCanAdvance = (game: GameState, col: number): boolean => {
  const column = game.tableau[col];
  if (!column || column.length === 0) return false;
  const topIndex = column.length - 1;
  const top = column[topIndex];
  if (findFoundationDestination(game, top) !== null) return true;
  if (topIndex > 0 && isOrderedPair(column[topIndex - 1], top)) return false;
  return canMoveCardToNonEmptyTableau(game, { kind: 'tableau', col, cardIndex: topIndex });
};

const evaluateBoardProgress = (game: GameState): number => {
  let score = countFoundationCards(game) * 140;
  score += countEmptyColumns(game) * 34;
  score += countEmptyFreeCells(game) * 16;

  const ranks = foundationRanksBySuit(game);
  for (const column of game.tableau) {
    let runLength = 0;
    for (let index = 0; index < column.length; index++) {
      const card = column[index];
      if (index > 0 && isOrderedPair(column[index - 1], card)) {
        runLength += 1;
        score += 10 + Math.min(8, runLength);
      } else {
        runLength = 0;
        if (index > 0) score -= 5;
      }
      const depthBelow = column.length - 1 - index;
      if (depthBelow > 0 && card.rank <= ranks[card.suit] + 3) {
        score -= Math.max(1, 14 - card.rank) * Math.min(3, depthBelow);
      }
    }
  }
  return score;
};

type ScoredHint = HintMove & {
  immediateScore: number;
  primary: boolean;
  safeFoundation: boolean;
  nextState: GameState;
  nextHash: string;
};

const collectCandidateHints = (game: GameState): ScoredHint[] => {
  const candidates: ScoredHint[] = [];
  const firstEmptyFreeCell = game.freeCells.findIndex((card) => card === null);
  const firstEmptyColumn = game.tableau.findIndex((column) => column.length === 0);

  const sources: Source[] = [];
  for (let col = 0; col < COLUMN_COUNT; col++) {
    const column = game.tableau[col];
    for (let cardIndex = 0; cardIndex < column.length; cardIndex++) {
      const source: Source = { kind: 'tableau', col, cardIndex };
      if (movableCards(game, source)) sources.push(source);
    }
  }
  for (let index = 0; index < FREE_CELL_COUNT; index++) {
    if (game.freeCells[index] !== null) sources.push({ kind: 'freeCell', index });
  }

  const destinationsForSource = (lead: Card): Destination[] => {
    const dests: Destination[] = [];
    const foundationIndex = findFoundationDestination(game, lead);
    if (foundationIndex !== null) dests.push({ kind: 'foundation', index: foundationIndex });

    for (let col = 0; col < COLUMN_COUNT; col++) {
      if (game.tableau[col].length > 0) dests.push({ kind: 'tableau', col });
    }
    if (firstEmptyColumn >= 0) dests.push({ kind: 'tableau', col: firstEmptyColumn });
    if (firstEmptyFreeCell >= 0) dests.push({ kind: 'freeCell', index: firstEmptyFreeCell });
    return dests;
  };

  for (const source of sources) {
    const moving = movableCards(game, source);
    if (!moving) continue;
    const lead = moving[0];
    const movingLabel = moving.length === 1
      ? formatCardLabel(lead)
      : `${formatCardLabel(lead)} stack (${moving.length})`;

    for (const dest of destinationsForSource(lead)) {
      if (source.kind === 'freeCell' && dest.kind === 'freeCell') continue;
      if (
        source.kind === 'tableau'
        && source.cardIndex === 0
        && dest.kind === 'tableau'
        && game.tableau[dest.col].length === 0
      ) continue;
      if (!canMove(game, source, dest)) continue;

      const next = applyMove(game, source, dest);
      if (!next) continue;
      const nextHash = gameFingerprint(next);

      if (dest.kind === 'foundation') {
        const safe = isSafeFoundationMove(game, lead);
        const exposesCard = source.kind === 'tableau' && source.cardIndex > 0 ? 1 : 0;
        candidates.push({
          source,
          dest,
          reason: `Move ${formatCardLabel(lead)} to foundation`,
          immediateScore: safe ? 1000 - lead.rank * 2 + exposesCard : 360 - lead.rank,
          primary: true,
          safeFoundation: safe,
          nextState: next,
          nextHash,
        });
        continue;
      }

      let exposed: Card | null = null;
      let wasOrderedOnParent = false;
      let uncoversSafeFoundation = false;
      let uncoversAnyFoundation = false;
      let uncoversTableauPlay = false;

      if (source.kind === 'tableau' && source.cardIndex > 0) {
        const column = game.tableau[source.col];
        exposed = column[source.cardIndex - 1];
        wasOrderedOnParent = isOrderedPair(exposed, lead);
        if (findFoundationDestination(next, exposed) !== null) {
          if (isSafeFoundationMove(next, exposed)) uncoversSafeFoundation = true;
          else uncoversAnyFoundation = true;
        }
        const exposedAlreadyOrdered = source.cardIndex >= 2
          && isOrderedPair(column[source.cardIndex - 2], exposed);
        const parentSource: TableauSource = {
          kind: 'tableau',
          col: source.col,
          cardIndex: source.cardIndex - 1,
        };
        const parentAlreadyMovesWhole = wasOrderedOnParent
          && canMoveCardToNonEmptyTableau(game, parentSource);
        const allowTableauUnlock = !wasOrderedOnParent
          || (dest.kind === 'tableau' && game.tableau[dest.col].length > 0 && !parentAlreadyMovesWhole);
        if (!exposedAlreadyOrdered && allowTableauUnlock) {
          uncoversTableauPlay = canMoveCardToNonEmptyTableau(next, parentSource);
        }
      }

      const unlocksExposed = uncoversSafeFoundation || uncoversAnyFoundation || uncoversTableauPlay;
      const stackBonus = Math.min(20, moving.length * 2);

      if (dest.kind === 'tableau') {
        const destColumn = game.tableau[dest.col];
        if (destColumn.length > 0) {
          const targetTop = destColumn[destColumn.length - 1];
          if (wasOrderedOnParent && !unlocksExposed) continue;
          const targetPlayable = targetTopCanAdvance(game, dest.col);
          let score = 620 + stackBonus;
          if (uncoversSafeFoundation) score += 290;
          else if (uncoversAnyFoundation) score += 160;
          else if (uncoversTableauPlay) score += 130;
          if (source.kind === 'tableau' && source.cardIndex === 0) score += 180;
          if (source.kind === 'freeCell') score += 110;
          if (source.kind === 'tableau' && source.cardIndex > 0 && !wasOrderedOnParent) score += 60;
          if (targetPlayable) score = Math.min(score, 260);

          let reason = `Move ${movingLabel} onto ${formatCardLabel(targetTop)}`;
          if (unlocksExposed && exposed) {
            reason += ` to uncover ${formatCardLabel(exposed)}`;
          } else if (source.kind === 'tableau' && source.cardIndex === 0) {
            reason += ' to open a column';
          }

          candidates.push({
            source,
            dest,
            reason,
            immediateScore: score,
            primary: true,
            safeFoundation: false,
            nextState: next,
            nextHash,
          });
          continue;
        }

        if (source.kind === 'freeCell') continue;

        if (wasOrderedOnParent && !unlocksExposed) continue;
        let score = 420 + stackBonus;
        if (uncoversSafeFoundation) score = 860 + stackBonus;
        else if (uncoversAnyFoundation) score = 340 + stackBonus;
        else if (uncoversTableauPlay) score = 540 + stackBonus;

        const reason = unlocksExposed && exposed
          ? `Move ${movingLabel} to open column to uncover ${formatCardLabel(exposed)}`
          : `Move ${movingLabel} to an open column`;

        candidates.push({
          source,
          dest,
          reason,
          immediateScore: score,
          primary: true,
          safeFoundation: false,
          nextState: next,
          nextHash,
        });
        continue;
      }

      // dest.kind === 'freeCell' (source is tableau)
      const columnLength = source.kind === 'tableau' ? game.tableau[source.col].length : 1;
      if (columnLength === 1) {
        candidates.push({
          source,
          dest,
          reason: `Move ${formatCardLabel(lead)} to a free cell`,
          immediateScore: 20,
          primary: false,
          safeFoundation: false,
          nextState: next,
          nextHash,
        });
        continue;
      }

      if (wasOrderedOnParent && !unlocksExposed) continue;
      let score = 220;
      if (uncoversSafeFoundation) score = 850;
      else if (uncoversAnyFoundation) score = 330;
      else if (uncoversTableauPlay) score = 520;

      const reason = unlocksExposed && exposed
        ? `Move ${formatCardLabel(lead)} to free cell to uncover ${formatCardLabel(exposed)}`
        : `Move ${formatCardLabel(lead)} to a free cell`;

      candidates.push({
        source,
        dest,
        reason,
        immediateScore: score,
        primary: true,
        safeFoundation: false,
        nextState: next,
        nextHash,
      });
    }
  }

  return candidates;
};

/**
 * Finds ranked legal hints for the current FreeCell position using bounded
 * lookahead so multi-step unblocking combos advance cleanly without ping-ponging.
 */
export const findHintMoves = (game: GameState, avoidStates?: Set<string>): HintMove[] => {
  const allCandidates = collectCandidateHints(game);
  if (allCandidates.length === 0) return [];

  const primaryMoves = allCandidates.filter((item) => item.primary);
  const pool = primaryMoves.length > 0 ? primaryMoves : allCandidates;

  const freshPool = avoidStates && avoidStates.size > 0
    ? pool.filter((item) => !avoidStates.has(item.nextHash))
    : pool;
  if (freshPool.length === 0) return [];

  if (primaryMoves.length === 0) {
    freshPool.sort((a, b) => b.immediateScore - a.immediateScore);
    return freshPool.map(({ source, dest, reason }) => ({ source, dest, reason }));
  }

  freshPool.sort((a, b) => b.immediateScore - a.immediateScore);

  const rootHash = gameFingerprint(game);
  const visited = new Set<string>([rootHash]);
  const bestReachable = new Map<number, number>();

  interface SearchNode {
    state: GameState;
    rootIdx: number;
    depth: number;
    evalScore: number;
  }

  const queue: SearchNode[] = [];
  freshPool.forEach((item, index) => {
    const score = evaluateBoardProgress(item.nextState) - 2;
    bestReachable.set(index, score);
    if (!visited.has(item.nextHash)) {
      visited.add(item.nextHash);
      queue.push({ state: item.nextState, rootIdx: index, depth: 1, evalScore: score });
    }
  });

  let expansions = 0;
  while (queue.length > 0 && expansions < 180) {
    queue.sort((a, b) => b.evalScore - a.evalScore);
    const current = queue.shift()!;
    expansions += 1;

    if (isGameWon(current.state)) {
      bestReachable.set(current.rootIdx, 1_000_000 - current.depth);
      continue;
    }
    if (current.depth >= 6) continue;

    const safeChild = findSafeFoundationMove(current.state);
    const nextCandidates = safeChild
      ? (() => {
          const nextState = applyMove(current.state, safeChild.source, safeChild.dest);
          return nextState ? [{ nextState, nextHash: gameFingerprint(nextState) }] : [];
        })()
      : collectCandidateHints(current.state)
          .filter((item) => item.primary)
          .sort((a, b) => b.immediateScore - a.immediateScore)
          .slice(0, 7);

    for (const child of nextCandidates) {
      if (visited.has(child.nextHash)) continue;
      visited.add(child.nextHash);
      const childScore = evaluateBoardProgress(child.nextState) - (current.depth + 1) * 2;
      const previousBest = bestReachable.get(current.rootIdx) ?? -Infinity;
      if (childScore > previousBest) bestReachable.set(current.rootIdx, childScore);
      queue.push({
        state: child.nextState,
        rootIdx: current.rootIdx,
        depth: current.depth + 1,
        evalScore: childScore,
      });
    }
  }

  const ranked = freshPool.map((item, index) => ({
    item,
    lookahead: bestReachable.get(index) ?? -Infinity,
  }));

  ranked.sort((a, b) => {
    if (a.item.safeFoundation !== b.item.safeFoundation) {
      return a.item.safeFoundation ? -1 : 1;
    }
    if (a.item.safeFoundation && b.item.safeFoundation) {
      return b.item.immediateScore - a.item.immediateScore;
    }
    if (b.lookahead !== a.lookahead) return b.lookahead - a.lookahead;
    return b.item.immediateScore - a.item.immediateScore;
  });

  return ranked.map(({ item }) => ({
    source: item.source,
    dest: item.dest,
    reason: item.reason,
  }));
};

export const findBestHint = (game: GameState, avoidStates?: Set<string>): HintMove | null =>
  findHintMoves(game, avoidStates)[0] ?? null;

const SUIT_INDEX: Record<Suit, number> = { spades: 0, hearts: 1, clubs: 2, diamonds: 3 };

const cardCode = (card: Card) => SUIT_INDEX[card.suit] * 13 + (card.rank - 1);

const cloneLight = (game: GameState): GameState => ({
  freeCells: game.freeCells.slice(),
  foundations: [
    game.foundations[0].slice(),
    game.foundations[1].slice(),
    game.foundations[2].slice(),
    game.foundations[3].slice(),
  ],
  tableau: game.tableau.map((col) => col.slice()),
  score: game.score,
  moves: game.moves,
});

type RawMove = { source: Source; dest: Destination };

const fastApplyMove = (game: GameState, source: Source, dest: Destination): GameState => {
  const next = cloneLight(game);
  let moving: Card[];
  if (source.kind === 'tableau') {
    moving = next.tableau[source.col].splice(source.cardIndex);
  } else if (source.kind === 'freeCell') {
    moving = [next.freeCells[source.index]!];
    next.freeCells[source.index] = null;
  } else {
    moving = [next.foundations[source.index].pop()!];
  }

  if (dest.kind === 'tableau') {
    next.tableau[dest.col].push(...moving);
  } else if (dest.kind === 'freeCell') {
    next.freeCells[dest.index] = moving[0];
  } else {
    next.foundations[dest.index].push(moving[0]);
    next.score += 10;
  }
  next.moves += 1;
  return next;
};

const autoSafeInPlace = (game: GameState, record?: RawMove[]) => {
  const fRanks = [0, 0, 0, 0];
  for (const pile of game.foundations) {
    const top = pile[pile.length - 1];
    if (top) fRanks[SUIT_INDEX[top.suit]] = top.rank;
  }
  const canAuto = (card: Card) => {
    if (card.rank <= 2) return true;
    const red = card.suit === 'hearts' || card.suit === 'diamonds';
    return red
      ? fRanks[0] >= card.rank - 1 && fRanks[2] >= card.rank - 1
      : fRanks[1] >= card.rank - 1 && fRanks[3] >= card.rank - 1;
  };
  const findPile = (card: Card) => {
    for (let index = 0; index < FOUNDATION_COUNT; index++) {
      const pile = game.foundations[index];
      if (pile.length === 0) {
        if (card.rank === 1) return index;
      } else {
        const top = pile[pile.length - 1];
        if (top.suit === card.suit && card.rank === top.rank + 1) return index;
      }
    }
    return -1;
  };

  let moved = true;
  while (moved) {
    moved = false;
    for (let index = 0; index < FREE_CELL_COUNT; index++) {
      const card = game.freeCells[index];
      if (!card || !canAuto(card)) continue;
      const foundationIndex = findPile(card);
      if (foundationIndex < 0) continue;
      record?.push({
        source: { kind: 'freeCell', index },
        dest: { kind: 'foundation', index: foundationIndex },
      });
      game.freeCells[index] = null;
      game.foundations[foundationIndex].push(card);
      fRanks[SUIT_INDEX[card.suit]] = card.rank;
      game.moves += 1;
      game.score += 10;
      moved = true;
    }
    for (let col = 0; col < COLUMN_COUNT; col++) {
      const column = game.tableau[col];
      if (column.length === 0) continue;
      const card = column[column.length - 1];
      if (!canAuto(card)) continue;
      const foundationIndex = findPile(card);
      if (foundationIndex < 0) continue;
      record?.push({
        source: { kind: 'tableau', col, cardIndex: column.length - 1 },
        dest: { kind: 'foundation', index: foundationIndex },
      });
      column.pop();
      game.foundations[foundationIndex].push(card);
      fRanks[SUIT_INDEX[card.suit]] = card.rank;
      game.moves += 1;
      game.score += 10;
      moved = true;
    }
  }
};

const canonicalSolverKey = (game: GameState): string => {
  const freeCells: number[] = [];
  for (let index = 0; index < FREE_CELL_COUNT; index++) {
    const card = game.freeCells[index];
    if (card) freeCells.push(cardCode(card));
  }
  freeCells.sort((a, b) => a - b);

  const fRanks = [0, 0, 0, 0];
  for (const pile of game.foundations) {
    const top = pile[pile.length - 1];
    if (top) fRanks[SUIT_INDEX[top.suit]] = top.rank;
  }

  const columns: string[] = [];
  for (let col = 0; col < COLUMN_COUNT; col++) {
    const column = game.tableau[col];
    let encoded = '';
    for (let row = 0; row < column.length; row++) {
      encoded += String.fromCharCode(40 + cardCode(column[row]));
    }
    columns.push(encoded);
  }
  columns.sort();
  return `${freeCells.join(',')};${fRanks[0]},${fRanks[1]},${fRanks[2]},${fRanks[3]};${columns.join('|')}`;
};

interface SolverHeapNode {
  f: number;
  g: number;
  game: GameState;
  idx: number;
}

class SolverMinHeap {
  private items: SolverHeapNode[] = [];

  get size() {
    return this.items.length;
  }

  push(item: SolverHeapNode) {
    const arr = this.items;
    arr.push(item);
    let idx = arr.length - 1;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (arr[parent].f <= arr[idx].f) break;
      [arr[parent], arr[idx]] = [arr[idx], arr[parent]];
      idx = parent;
    }
  }

  pop(): SolverHeapNode {
    const arr = this.items;
    const top = arr[0];
    const last = arr.pop()!;
    if (arr.length > 0) {
      arr[0] = last;
      let idx = 0;
      const len = arr.length;
      while (true) {
        let best = idx;
        const left = 2 * idx + 1;
        const right = 2 * idx + 2;
        if (left < len && arr[left].f < arr[best].f) best = left;
        if (right < len && arr[right].f < arr[best].f) best = right;
        if (best === idx) break;
        [arr[idx], arr[best]] = [arr[best], arr[idx]];
        idx = best;
      }
    }
    return top;
  }
}

const solverHeuristic = (game: GameState, buriedWeight: number): number => {
  let foundationTotal = 0;
  const fRanks = [0, 0, 0, 0];
  for (const pile of game.foundations) {
    foundationTotal += pile.length;
    const top = pile[pile.length - 1];
    if (top) fRanks[SUIT_INDEX[top.suit]] = top.rank;
  }

  const remaining = TOTAL_CARDS - foundationTotal;
  let unordered = 0;
  let buried = 0;
  let emptyColumns = 0;

  for (let col = 0; col < COLUMN_COUNT; col++) {
    const column = game.tableau[col];
    if (column.length === 0) {
      emptyColumns += 1;
      continue;
    }
    for (let index = 0; index < column.length; index++) {
      const card = column[index];
      if (index > 0 && !isOrderedPair(column[index - 1], card)) unordered += 1;
      const needDistance = card.rank - fRanks[SUIT_INDEX[card.suit]];
      if (needDistance <= 4) {
        const above = column.length - 1 - index;
        if (above > 0) buried += (5 - needDistance) * above;
      }
    }
  }

  let emptyCells = 0;
  for (let index = 0; index < FREE_CELL_COUNT; index++) {
    if (game.freeCells[index] === null) emptyCells += 1;
  }

  return remaining * 3 + unordered * 2 + buried * buriedWeight - emptyColumns * 4 - emptyCells * 1.5;
};

const generateSolverMoves = (game: GameState): RawMove[] => {
  const out: RawMove[] = [];
  let emptyCells = 0;
  let firstEmptyCell = -1;
  for (let index = 0; index < FREE_CELL_COUNT; index++) {
    if (game.freeCells[index] === null) {
      emptyCells += 1;
      if (firstEmptyCell < 0) firstEmptyCell = index;
    }
  }

  let emptyCols = 0;
  let firstEmptyCol = -1;
  for (let col = 0; col < COLUMN_COUNT; col++) {
    if (game.tableau[col].length === 0) {
      emptyCols += 1;
      if (firstEmptyCol < 0) firstEmptyCol = col;
    }
  }

  const findFoundation = (card: Card) => {
    for (let index = 0; index < FOUNDATION_COUNT; index++) {
      const pile = game.foundations[index];
      if (pile.length === 0) {
        if (card.rank === 1) return index;
      } else {
        const top = pile[pile.length - 1];
        if (top.suit === card.suit && card.rank === top.rank + 1) return index;
      }
    }
    return -1;
  };

  for (let index = 0; index < FREE_CELL_COUNT; index++) {
    const card = game.freeCells[index];
    if (!card) continue;
    const source: Source = { kind: 'freeCell', index };
    const foundationIndex = findFoundation(card);
    if (foundationIndex >= 0) {
      out.push({ source, dest: { kind: 'foundation', index: foundationIndex } });
    }
    for (let col = 0; col < COLUMN_COUNT; col++) {
      const targetColumn = game.tableau[col];
      if (targetColumn.length === 0) continue;
      const top = targetColumn[targetColumn.length - 1];
      if (isRed(card.suit) !== isRed(top.suit) && card.rank === top.rank - 1) {
        out.push({ source, dest: { kind: 'tableau', col } });
      }
    }
    if (firstEmptyCol >= 0) {
      out.push({ source, dest: { kind: 'tableau', col: firstEmptyCol } });
    }
  }

  const capNonEmpty = (emptyCells + 1) * (1 << emptyCols);
  const capEmpty = emptyCols > 0 ? (emptyCells + 1) * (1 << (emptyCols - 1)) : 0;

  for (let col = 0; col < COLUMN_COUNT; col++) {
    const column = game.tableau[col];
    if (column.length === 0) continue;
    let minStart = column.length - 1;
    while (minStart > 0 && isOrderedPair(column[minStart - 1], column[minStart])) {
      minStart -= 1;
    }

    for (let cardIndex = minStart; cardIndex < column.length; cardIndex++) {
      const len = column.length - cardIndex;
      const lead = column[cardIndex];
      const source: Source = { kind: 'tableau', col, cardIndex };

      if (len === 1) {
        const foundationIndex = findFoundation(lead);
        if (foundationIndex >= 0) {
          out.push({ source, dest: { kind: 'foundation', index: foundationIndex } });
        }
        if (firstEmptyCell >= 0) {
          out.push({ source, dest: { kind: 'freeCell', index: firstEmptyCell } });
        }
      }

      for (let destCol = 0; destCol < COLUMN_COUNT; destCol++) {
        if (destCol === col) continue;
        const targetColumn = game.tableau[destCol];
        if (targetColumn.length === 0) {
          if (destCol === firstEmptyCol && cardIndex > 0 && len <= capEmpty) {
            out.push({ source, dest: { kind: 'tableau', col: destCol } });
          }
        } else if (len <= capNonEmpty) {
          const top = targetColumn[targetColumn.length - 1];
          if (isRed(lead.suit) !== isRed(top.suit) && lead.rank === top.rank - 1) {
            out.push({ source, dest: { kind: 'tableau', col: destCol } });
          }
        }
      }
    }
  }

  return out;
};

const describeSolutionMove = (game: GameState, source: Source, dest: Destination): string => {
  const moving = movableCards(game, source);
  if (!moving) return 'Play suggested move';
  const lead = moving[0];
  const label = moving.length === 1
    ? formatCardLabel(lead)
    : `${formatCardLabel(lead)} stack (${moving.length})`;

  if (dest.kind === 'foundation') return `Move ${formatCardLabel(lead)} to foundation`;
  if (dest.kind === 'freeCell') {
    if (source.kind === 'tableau' && source.cardIndex > 0) {
      const exposed = game.tableau[source.col][source.cardIndex - 1];
      return `Move ${formatCardLabel(lead)} to free cell to uncover ${formatCardLabel(exposed)}`;
    }
    return `Move ${formatCardLabel(lead)} to a free cell`;
  }

  const destColumn = game.tableau[dest.col];
  if (destColumn.length === 0) {
    if (source.kind === 'tableau' && source.cardIndex > 0) {
      const exposed = game.tableau[source.col][source.cardIndex - 1];
      return `Move ${label} to open column to uncover ${formatCardLabel(exposed)}`;
    }
    return `Move ${label} to an open column`;
  }

  const targetTop = destColumn[destColumn.length - 1];
  if (source.kind === 'tableau' && source.cardIndex === 0) {
    return `Move ${label} onto ${formatCardLabel(targetTop)} to open a column`;
  }
  return `Move ${label} onto ${formatCardLabel(targetTop)}`;
};

const runSolverPass = (
  startGame: GameState,
  maxNodes: number,
  weight: number,
  buriedWeight: number,
): RawMove[] | null => {
  const visited = new Set<string>([canonicalSolverKey(startGame)]);
  const heap = new SolverMinHeap();
  const parents: { parentIdx: number; move: RawMove }[] = [];

  const pushNode = (game: GameState, gCost: number, parentIdx: number, move: RawMove) => {
    const idx = parents.length;
    parents.push({ parentIdx, move });
    heap.push({ f: gCost + weight * solverHeuristic(game, buriedWeight), g: gCost, game, idx });
  };

  for (const move of generateSolverMoves(startGame)) {
    const next = fastApplyMove(startGame, move.source, move.dest);
    autoSafeInPlace(next);
    if (isGameWon(next)) return [move];
    const key = canonicalSolverKey(next);
    if (visited.has(key)) continue;
    visited.add(key);
    pushNode(next, 1, -1, move);
  }

  let expanded = 0;
  while (heap.size > 0 && expanded < maxNodes) {
    const current = heap.pop();
    expanded += 1;

    for (const move of generateSolverMoves(current.game)) {
      const next = fastApplyMove(current.game, move.source, move.dest);
      autoSafeInPlace(next);
      const key = canonicalSolverKey(next);
      if (visited.has(key)) continue;
      visited.add(key);

      if (isGameWon(next)) {
        const rawPath: RawMove[] = [move];
        let cursor = current.idx;
        while (cursor >= 0) {
          rawPath.push(parents[cursor].move);
          cursor = parents[cursor].parentIdx;
        }
        return rawPath.reverse();
      }
      pushNode(next, current.g + 1, current.idx, move);
    }
  }
  return null;
};

/**
 * Finds a complete proven move-by-move winning sequence to 52 foundation cards,
 * or null if the position cannot be solved within the search budget.
 */
export const solveFreeCell = (game: GameState, fastOnly = false): HintMove[] | null => {
  if (isGameWon(game)) return [];

  const rawPlan: RawMove[] = [];
  const postSafe = cloneLight(game);
  autoSafeInPlace(postSafe, rawPlan);

  if (!isGameWon(postSafe)) {
    const restPath = runSolverPass(postSafe, 1500, 6, 0.6)
      || runSolverPass(postSafe, fastOnly ? 3200 : 5000, 3, 0.6)
      || (fastOnly ? null : runSolverPass(postSafe, 8000, 5, 1.4));
    if (!restPath) return null;

    let sim = cloneLight(postSafe);
    for (const step of restPath) {
      rawPlan.push(step);
      sim = fastApplyMove(sim, step.source, step.dest);
      autoSafeInPlace(sim, rawPlan);
    }
    if (!isGameWon(sim)) return null;
  }

  const plan: HintMove[] = [];
  let replay = cloneLight(game);
  for (const step of rawPlan) {
    const reason = describeSolutionMove(replay, step.source, step.dest);
    const applied = applyMove(replay, step.source, step.dest);
    if (!applied) return null;
    plan.push({ source: step.source, dest: step.dest, reason });
    replay = applied;
  }
  return isGameWon(replay) ? plan : null;
};

export const buildSolutionMap = (startGame: GameState, plan: HintMove[]): Map<string, HintMove> => {
  const map = new Map<string, HintMove>();
  let current = cloneLight(startGame);
  for (const step of plan) {
    map.set(gameFingerprint(current), step);
    const next = applyMove(current, step.source, step.dest);
    if (!next) break;
    current = next;
  }
  return map;
};

export const dealSolvableGame = (
  random: () => number = Math.random,
): { game: GameState; plan: HintMove[] } => {
  let fallback = dealGame(random);
  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = attempt === 0 ? fallback : dealGame(random);
    fallback = candidate;
    const plan = solveFreeCell(candidate);
    if (plan) return { game: candidate, plan };
  }
  return { game: fallback, plan: [] };
};

export const findLastSolvableOffset = (history: GameState[]): number | null => {
  if (history.length === 0) return null;

  for (let offset = 1; offset <= Math.min(3, history.length); offset++) {
    if (solveFreeCell(history[history.length - offset], true)) return offset;
  }
  if (history.length <= 3) return null;

  let low = 0;
  let high = history.length - 4;
  let bestIndex = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (solveFreeCell(history[mid], true)) {
      bestIndex = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return bestIndex >= 0 ? history.length - bestIndex : null;
};

const isSuit = (value: unknown): value is Suit =>
  typeof value === 'string' && SUITS.includes(value as Suit);

const isCard = (value: unknown): value is Card => {
  if (typeof value !== 'object' || value === null) return false;
  const card = value as Partial<Card>;
  return typeof card.id === 'string'
    && isSuit(card.suit)
    && Number.isInteger(card.rank)
    && (card.rank ?? 0) >= 1
    && (card.rank ?? 14) <= 13
    && card.id === `${card.suit}-${card.rank}`;
};

const validFoundation = (pile: Card[]) =>
  pile.every((card, index) => {
    if (index === 0) return card.rank === 1;
    const previous = pile[index - 1];
    return card.suit === previous.suit && card.rank === previous.rank + 1;
  });

export const isValidGame = (value: unknown): value is GameState => {
  if (typeof value !== 'object' || value === null) return false;
  const game = value as Partial<GameState>;
  if (!Array.isArray(game.freeCells) || game.freeCells.length !== FREE_CELL_COUNT) return false;
  if (!game.freeCells.every((card) => card === null || isCard(card))) return false;
  if (!Array.isArray(game.foundations) || game.foundations.length !== FOUNDATION_COUNT) return false;
  if (!game.foundations.every((pile) => Array.isArray(pile) && pile.every(isCard) && validFoundation(pile))) return false;
  if (!Array.isArray(game.tableau) || game.tableau.length !== COLUMN_COUNT) return false;
  if (!game.tableau.every((column) => Array.isArray(column) && column.every(isCard))) return false;
  if (!Number.isInteger(game.score) || (game.score ?? -1) < 0) return false;
  if (!Number.isInteger(game.moves) || (game.moves ?? -1) < 0) return false;

  const cards = [
    ...game.freeCells.filter((card): card is Card => card !== null),
    ...game.foundations.flat(),
    ...game.tableau.flat(),
  ];
  const ids = new Set(cards.map((card) => card.id));
  return cards.length === TOTAL_CARDS && ids.size === TOTAL_CARDS;
};
