export type Suit = 'spades' | 'hearts' | 'clubs' | 'diamonds';

export interface Card {
  id: string;
  suit: Suit;
  rank: number; // 1 (A) .. 13 (K)
}

export type RoundPhase = 'betting' | 'insurance' | 'player' | 'dealer' | 'settled';
export type HandOutcome = 'pending' | 'blackjack' | 'win' | 'loss' | 'push' | 'bust' | 'surrender';
export type PairBetOutcome = 'none' | 'loss' | 'mixed' | 'colored' | 'perfect';
export type StrategyAction = 'hit' | 'stand' | 'double' | 'split' | 'surrender' | 'decline-insurance';

export interface PlayerHand {
  cards: Card[];
  bet: number;
  stood: boolean;
  doubled: boolean;
  surrendered: boolean;
  isSplit: boolean;
  isSplitAce: boolean;
  outcome: HandOutcome;
  payout: number;
}

export interface BlackjackRules {
  dealerHitsSoft17: boolean;
  showCount: boolean;
}

export interface BlackjackStats {
  handsPlayed: number;
  wins: number;
  pushes: number;
  losses: number;
  blackjacks: number;
  biggestWin: number;
}

export interface GameState {
  shoe: Card[];
  runningCount: number;
  cardsDealt: number;
  reshufflePending: boolean;
  phase: RoundPhase;
  bankroll: number;
  pendingBet: number;
  pendingPairBet: number;
  lastBet: number;
  lastPairBet: number;
  dealerHand: Card[];
  dealerHoleRevealed: boolean;
  playerHands: PlayerHand[];
  activeHandIndex: number;
  insuranceBet: number;
  insuranceOffered: boolean;
  pairBet: number;
  pairOutcome: PairBetOutcome;
  pairPayout: number;
  roundNet: number;
  banner: string;
  rules: BlackjackRules;
  stats: BlackjackStats;
}

export interface HandEvaluation {
  total: number;
  soft: boolean;
  isBust: boolean;
  is21: boolean;
}

export interface StrategyHint {
  action: StrategyAction;
  reason: string;
}

export const SUITS: Suit[] = ['spades', 'hearts', 'clubs', 'diamonds'];
export const DECK_COUNT = 6;
export const TOTAL_SHOE_CARDS = DECK_COUNT * 52;
export const CUT_CARD_REMAINING = 52;
export const STARTING_BANKROLL = 1000;
export const MIN_BET = 5;
export const MAX_HANDS = 4;
export const CHIP_VALUES = [5, 25, 100, 500] as const;
export const PAIR_BET_STEPS = [0, 5, 10, 25] as const;

export const isRed = (suit: Suit) => suit === 'hearts' || suit === 'diamonds';

export const formatMoney = (amount: number): string => {
  const rounded = Math.round(amount * 100) / 100;
  const abs = Math.abs(rounded);
  const formatted = Number.isInteger(abs)
    ? abs.toLocaleString('en-US')
    : abs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return rounded < 0 ? `-$${formatted}` : `$${formatted}`;
};

export const cardPoint = (rank: number): number => {
  if (rank === 1) return 11;
  return Math.min(10, rank);
};

export const splitKey = (card: Card): number => cardPoint(card.rank);

export const hiLoValue = (rank: number): number => {
  if (rank >= 2 && rank <= 6) return 1;
  if (rank >= 7 && rank <= 9) return 0;
  return -1;
};

export const trueCount = (runningCount: number, remainingCards: number): number => {
  const decksLeft = Math.max(0.5, remainingCards / 52);
  return Math.round((runningCount / decksLeft) * 10) / 10;
};

export const createShoe = (
  deckCount: number = DECK_COUNT,
  random: () => number = Math.random,
): Card[] => {
  const shoe: Card[] = [];
  for (let deck = 0; deck < deckCount; deck++) {
    for (const suit of SUITS) {
      for (let rank = 1; rank <= 13; rank++) {
        shoe.push({ id: `d${deck}-${suit}-${rank}`, suit, rank });
      }
    }
  }
  for (let index = shoe.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [shoe[index], shoe[other]] = [shoe[other], shoe[index]];
  }
  return shoe;
};

export const evaluateHand = (cards: Card[]): HandEvaluation => {
  let total = 0;
  let softAces = 0;
  for (const card of cards) {
    if (card.rank === 1) {
      total += 11;
      softAces += 1;
    } else {
      total += Math.min(10, card.rank);
    }
  }
  while (total > 21 && softAces > 0) {
    total -= 10;
    softAces -= 1;
  }
  return {
    total,
    soft: softAces > 0,
    isBust: total > 21,
    is21: total === 21,
  };
};

export const isNaturalBlackjack = (cards: Card[], isSplit = false): boolean =>
  !isSplit && cards.length === 2 && evaluateHand(cards).total === 21;

export const evaluatePerfectPair = (
  cards: Card[],
  pairBet: number,
): { outcome: PairBetOutcome; payout: number } => {
  if (pairBet <= 0 || cards.length < 2) return { outcome: 'none', payout: 0 };
  const [first, second] = cards;
  if (first.rank !== second.rank) return { outcome: 'loss', payout: 0 };
  if (first.suit === second.suit) return { outcome: 'perfect', payout: pairBet * 26 };
  if (isRed(first.suit) === isRed(second.suit)) return { outcome: 'colored', payout: pairBet * 13 };
  return { outcome: 'mixed', payout: pairBet * 7 };
};

export const cloneGame = (game: GameState): GameState => ({
  ...game,
  shoe: game.shoe.map((card) => ({ ...card })),
  dealerHand: game.dealerHand.map((card) => ({ ...card })),
  playerHands: game.playerHands.map((hand) => ({
    ...hand,
    cards: hand.cards.map((card) => ({ ...card })),
  })),
  rules: { ...game.rules },
  stats: { ...game.stats },
});

export const createInitialGame = (random: () => number = Math.random): GameState => ({
  shoe: createShoe(DECK_COUNT, random),
  runningCount: 0,
  cardsDealt: 0,
  reshufflePending: false,
  phase: 'betting',
  bankroll: STARTING_BANKROLL - 25,
  pendingBet: 25,
  pendingPairBet: 0,
  lastBet: 25,
  lastPairBet: 0,
  dealerHand: [],
  dealerHoleRevealed: false,
  playerHands: [],
  activeHandIndex: 0,
  insuranceBet: 0,
  insuranceOffered: false,
  pairBet: 0,
  pairOutcome: 'none',
  pairPayout: 0,
  roundNet: 0,
  banner: 'Place your chips and press DEAL to start the hand.',
  rules: {
    dealerHitsSoft17: false,
    showCount: false,
  },
  stats: {
    handsPlayed: 0,
    wins: 0,
    pushes: 0,
    losses: 0,
    blackjacks: 0,
    biggestWin: 0,
  },
});

const drawCard = (
  game: GameState,
  countVisible: boolean,
  random: () => number = Math.random,
): Card => {
  if (game.shoe.length === 0) {
    game.shoe = createShoe(DECK_COUNT, random);
    game.runningCount = 0;
    game.cardsDealt = 0;
    game.reshufflePending = false;
  }
  const card = game.shoe.pop()!;
  game.cardsDealt += 1;
  if (countVisible) game.runningCount += hiLoValue(card.rank);
  if (game.shoe.length <= CUT_CARD_REMAINING) game.reshufflePending = true;
  return card;
};

const prepareBettingTable = (game: GameState): GameState => {
  const next = cloneGame(game);
  if (next.phase === 'settled') {
    next.phase = 'betting';
    next.dealerHand = [];
    next.dealerHoleRevealed = false;
    next.playerHands = [];
    next.activeHandIndex = 0;
    next.insuranceBet = 0;
    next.insuranceOffered = false;
    next.pairBet = 0;
    next.pairOutcome = 'none';
    next.pairPayout = 0;
    next.roundNet = 0;
  }
  return next;
};

export const addBetChip = (game: GameState, chip: number): GameState => {
  if (game.phase !== 'betting' && game.phase !== 'settled') return game;
  const next = prepareBettingTable(game);
  const add = Math.min(chip, next.bankroll);
  if (add <= 0) return next;
  next.bankroll -= add;
  next.pendingBet += add;
  next.banner = `Main bet ${formatMoney(next.pendingBet)} — press DEAL when ready.`;
  return next;
};

export const clearBet = (game: GameState): GameState => {
  if (game.phase !== 'betting' && game.phase !== 'settled') return game;
  const next = prepareBettingTable(game);
  next.bankroll += next.pendingBet + next.pendingPairBet;
  next.pendingBet = 0;
  next.pendingPairBet = 0;
  next.banner = 'Tap chips to place your wager.';
  return next;
};

export const doublePendingBet = (game: GameState): GameState => {
  if (game.phase !== 'betting' && game.phase !== 'settled') return game;
  const next = prepareBettingTable(game);
  if (next.pendingBet <= 0) {
    const seed = Math.min(MIN_BET, next.bankroll);
    next.bankroll -= seed;
    next.pendingBet += seed;
    return next;
  }
  const add = Math.min(next.pendingBet, next.bankroll);
  if (add <= 0) return next;
  next.bankroll -= add;
  next.pendingBet += add;
  next.banner = `Main bet doubled to ${formatMoney(next.pendingBet)}.`;
  return next;
};

export const allInBet = (game: GameState): GameState => {
  if (game.phase !== 'betting' && game.phase !== 'settled') return game;
  const next = prepareBettingTable(game);
  if (next.bankroll <= 0) return next;
  next.pendingBet += next.bankroll;
  next.bankroll = 0;
  next.banner = `All in for ${formatMoney(next.pendingBet)}!`;
  return next;
};

export const cyclePairSideBet = (game: GameState): GameState => {
  if (game.phase !== 'betting' && game.phase !== 'settled') return game;
  const next = prepareBettingTable(game);
  const available = next.bankroll + next.pendingPairBet;
  const currentIndex = PAIR_BET_STEPS.indexOf(next.pendingPairBet as typeof PAIR_BET_STEPS[number]);
  let nextBet = 0;
  for (let offset = 1; offset <= PAIR_BET_STEPS.length; offset++) {
    const candidate = PAIR_BET_STEPS[(Math.max(0, currentIndex) + offset) % PAIR_BET_STEPS.length];
    if (candidate <= available) {
      nextBet = candidate;
      break;
    }
  }
  next.bankroll = available - nextBet;
  next.pendingPairBet = nextBet;
  next.banner = nextBet > 0
    ? `Perfect Pairs side bet set to ${formatMoney(nextBet)} (6:1 / 12:1 / 25:1).`
    : 'Perfect Pairs side bet cleared.';
  return next;
};

export const applyRebet = (game: GameState): GameState => {
  if (game.phase !== 'betting' && game.phase !== 'settled') return game;
  const next = prepareBettingTable(game);
  const pool = next.bankroll + next.pendingBet + next.pendingPairBet;
  const targetMain = Math.min(Math.max(MIN_BET, next.lastBet || 25), pool);
  if (targetMain < MIN_BET) return next;
  const remainingAfterMain = pool - targetMain;
  const targetPair = next.lastPairBet > 0 && remainingAfterMain >= next.lastPairBet
    ? next.lastPairBet
    : 0;
  next.pendingBet = targetMain;
  next.pendingPairBet = targetPair;
  next.bankroll = pool - targetMain - targetPair;
  next.banner = `Bet set to ${formatMoney(targetMain)}${targetPair > 0 ? ` + ${formatMoney(targetPair)} Pairs` : ''}.`;
  return next;
};

export const rebuyBankroll = (game: GameState): GameState => {
  const next = cloneGame(game);
  next.bankroll = STARTING_BANKROLL - 25;
  next.pendingBet = 25;
  next.pendingPairBet = 0;
  next.phase = 'betting';
  next.dealerHand = [];
  next.dealerHoleRevealed = false;
  next.playerHands = [];
  next.activeHandIndex = 0;
  next.insuranceBet = 0;
  next.insuranceOffered = false;
  next.pairBet = 0;
  next.pairOutcome = 'none';
  next.pairPayout = 0;
  next.roundNet = 0;
  next.banner = 'Bankroll topped up to $1,000. Place your bet!';
  return next;
};

export const reshuffleShoe = (game: GameState, random: () => number = Math.random): GameState => {
  const next = cloneGame(game);
  next.shoe = createShoe(DECK_COUNT, random);
  next.runningCount = 0;
  next.cardsDealt = 0;
  next.reshufflePending = false;
  if (next.phase === 'betting' || next.phase === 'settled') {
    next.banner = 'Fresh 6-deck shoe shuffled.';
  }
  return next;
};

const revealHole = (game: GameState) => {
  if (!game.dealerHoleRevealed && game.dealerHand.length >= 2) {
    game.dealerHoleRevealed = true;
    game.runningCount += hiLoValue(game.dealerHand[1].rank);
  }
};

export const shouldDealerDraw = (cards: Card[], dealerHitsSoft17: boolean): boolean => {
  const evalResult = evaluateHand(cards);
  if (evalResult.total < 17) return true;
  if (evalResult.total === 17 && evalResult.soft && dealerHitsSoft17) return true;
  return false;
};

export const settleRound = (game: GameState): GameState => {
  const next = cloneGame(game);
  revealHole(next);
  const dealerEval = evaluateHand(next.dealerHand);
  const dealerBJ = isNaturalBlackjack(next.dealerHand, false);

  let totalWagered = next.pairBet + next.insuranceBet;
  let wins = 0;
  let pushes = 0;
  let losses = 0;
  let blackjacks = 0;

  for (const hand of next.playerHands) {
    totalWagered += hand.bet;
    if (hand.surrendered) {
      hand.outcome = 'surrender';
      hand.payout = hand.bet * 0.5;
      losses += 1;
      continue;
    }

    const playerEval = evaluateHand(hand.cards);
    if (playerEval.isBust) {
      hand.outcome = 'bust';
      hand.payout = 0;
      losses += 1;
      continue;
    }

    const playerBJ = isNaturalBlackjack(hand.cards, hand.isSplit);
    if (playerBJ && dealerBJ) {
      hand.outcome = 'push';
      hand.payout = hand.bet;
      pushes += 1;
    } else if (playerBJ) {
      hand.outcome = 'blackjack';
      hand.payout = hand.bet * 2.5;
      wins += 1;
      blackjacks += 1;
    } else if (dealerBJ) {
      hand.outcome = 'loss';
      hand.payout = 0;
      losses += 1;
    } else if (dealerEval.isBust || playerEval.total > dealerEval.total) {
      hand.outcome = 'win';
      hand.payout = hand.bet * 2;
      wins += 1;
    } else if (playerEval.total === dealerEval.total) {
      hand.outcome = 'push';
      hand.payout = hand.bet;
      pushes += 1;
    } else {
      hand.outcome = 'loss';
      hand.payout = 0;
      losses += 1;
    }
  }

  let insuranceReturn = 0;
  if (next.insuranceBet > 0 && dealerBJ) {
    insuranceReturn = next.insuranceBet * 3;
    next.bankroll += insuranceReturn;
  }

  // Pair payout was credited on deal; include it in total round net.
  const mainReturn = next.playerHands.reduce((sum, hand) => sum + hand.payout, 0);
  next.bankroll += mainReturn;
  const totalReturned = mainReturn + insuranceReturn + next.pairPayout;
  const net = Math.round((totalReturned - totalWagered) * 100) / 100;

  next.roundNet = net;
  next.phase = 'settled';
  next.stats.handsPlayed += next.playerHands.length;
  next.stats.wins += wins;
  next.stats.pushes += pushes;
  next.stats.losses += losses;
  next.stats.blackjacks += blackjacks;
  if (net > next.stats.biggestWin) next.stats.biggestWin = net;

  // Auto-seed next pending bet cleanly from bankroll so one-tap SAME BET & DEAL is effortless.
  if (next.bankroll >= next.lastBet && next.lastBet >= MIN_BET) {
    next.pendingBet = next.lastBet;
    next.bankroll -= next.lastBet;
    if (next.lastPairBet > 0 && next.bankroll >= next.lastPairBet) {
      next.pendingPairBet = next.lastPairBet;
      next.bankroll -= next.lastPairBet;
    } else {
      next.pendingPairBet = 0;
    }
  } else if (next.bankroll >= MIN_BET) {
    next.pendingBet = Math.floor(next.bankroll);
    next.bankroll -= next.pendingBet;
    next.pendingPairBet = 0;
  } else {
    next.pendingBet = 0;
    next.pendingPairBet = 0;
  }

  if (next.playerHands.length === 1) {
    const only = next.playerHands[0];
    if (only.outcome === 'blackjack') {
      next.banner = `BLACKJACK! Paid 3:2 (${formatMoney(net)} net).`;
    } else if (only.outcome === 'win') {
      next.banner = dealerEval.isBust
        ? `Dealer busts with ${dealerEval.total}! You win ${formatMoney(net)}.`
        : `You win ${evaluateHand(only.cards).total} vs ${dealerEval.total} (${formatMoney(net)}).`;
    } else if (only.outcome === 'push') {
      next.banner = `Push at ${dealerEval.total} — wager returned.`;
    } else if (only.outcome === 'surrender') {
      next.banner = `Hand surrendered — ${formatMoney(only.payout)} returned.`;
    } else if (only.outcome === 'bust') {
      next.banner = `Bust (${evaluateHand(only.cards).total}) — ${formatMoney(net)}.`;
    } else {
      next.banner = dealerBJ
        ? `Dealer has Blackjack${insuranceReturn > 0 ? ' (Insurance paid 2:1)' : ''}.`
        : `Dealer wins ${dealerEval.total} vs ${evaluateHand(only.cards).total}.`;
    }
  } else {
    next.banner = net > 0
      ? `Split complete — net profit ${formatMoney(net)}.`
      : net === 0
        ? 'Split complete — even push.'
        : `Split complete — net ${formatMoney(net)}.`;
  }

  return next;
};

export const dealRound = (
  game: GameState,
  random: () => number = Math.random,
): GameState => {
  if (game.phase !== 'betting' && game.phase !== 'settled') return game;
  let next = prepareBettingTable(game);
  if (next.pendingBet < MIN_BET) return game;

  if (next.reshufflePending || next.shoe.length <= CUT_CARD_REMAINING) {
    next = reshuffleShoe(next, random);
  }

  const mainBet = next.pendingBet;
  const pairBet = next.pendingPairBet;
  next.lastBet = mainBet;
  next.lastPairBet = pairBet;
  next.pendingBet = 0;
  next.pendingPairBet = 0;
  next.pairBet = pairBet;
  next.insuranceBet = 0;
  next.insuranceOffered = false;
  next.dealerHoleRevealed = false;
  next.roundNet = 0;

  const p1 = drawCard(next, true, random);
  const d1 = drawCard(next, true, random);
  const p2 = drawCard(next, true, random);
  const d2 = drawCard(next, false, random); // Hole card stays uncounted until revealed

  next.dealerHand = [d1, d2];
  next.playerHands = [{
    cards: [p1, p2],
    bet: mainBet,
    stood: false,
    doubled: false,
    surrendered: false,
    isSplit: false,
    isSplitAce: false,
    outcome: 'pending',
    payout: 0,
  }];
  next.activeHandIndex = 0;

  const pairEval = evaluatePerfectPair([p1, p2], pairBet);
  next.pairOutcome = pairEval.outcome;
  next.pairPayout = pairEval.payout;
  if (pairEval.payout > 0) next.bankroll += pairEval.payout;

  const pairBanner = pairEval.payout > 0
    ? ` · ${pairEval.outcome.toUpperCase()} PAIR +${formatMoney(pairEval.payout - pairBet)}!`
    : '';

  const playerBJ = isNaturalBlackjack([p1, p2], false);
  const dealerBJ = isNaturalBlackjack([d1, d2], false);

  // Dealer shows Ace: offer Insurance (or Even Money if player has natural Blackjack)
  if (d1.rank === 1) {
    const insCost = mainBet / 2;
    if (playerBJ || next.bankroll >= insCost) {
      next.phase = 'insurance';
      next.insuranceOffered = true;
      next.banner = playerBJ
        ? `You have Blackjack vs Dealer Ace — take Even Money (1:1) or play for 3:2?${pairBanner}`
        : `Dealer shows an Ace — take Insurance (${formatMoney(insCost)})?${pairBanner}`;
      return next;
    }
  }

  // Dealer peeks on 10-value (or Ace when player couldn't insure)
  if (dealerBJ) {
    return settleRound(next);
  }

  if (playerBJ) {
    return settleRound(next);
  }

  next.phase = 'player';
  const ev = evaluateHand([p1, p2]);
  next.banner = `Your ${ev.soft ? `Soft ${ev.total}` : ev.total} vs Dealer ${cardPoint(d1.rank)}${pairBanner}`;
  return next;
};

export const resolveInsurance = (game: GameState, accept: boolean): GameState => {
  if (game.phase !== 'insurance') return game;
  const next = cloneGame(game);
  const hand = next.playerHands[0];
  const playerBJ = isNaturalBlackjack(hand.cards, false);
  const dealerBJ = isNaturalBlackjack(next.dealerHand, false);

  if (accept && playerBJ) {
    // Even money: immediate 1:1 payout regardless of dealer's hole card
    revealHole(next);
    hand.outcome = 'win';
    hand.payout = hand.bet * 2;
    next.bankroll += hand.payout;
    const net = Math.round((hand.payout + next.pairPayout - hand.bet - next.pairBet) * 100) / 100;
    next.roundNet = net;
    next.phase = 'settled';
    next.stats.handsPlayed += 1;
    next.stats.wins += 1;
    next.stats.blackjacks += 1;
    if (net > next.stats.biggestWin) next.stats.biggestWin = net;

    if (next.bankroll >= next.lastBet && next.lastBet >= MIN_BET) {
      next.pendingBet = next.lastBet;
      next.bankroll -= next.lastBet;
      if (next.lastPairBet > 0 && next.bankroll >= next.lastPairBet) {
        next.pendingPairBet = next.lastPairBet;
        next.bankroll -= next.lastPairBet;
      }
    } else if (next.bankroll >= MIN_BET) {
      next.pendingBet = Math.floor(next.bankroll);
      next.bankroll -= next.pendingBet;
    }
    next.banner = `Even Money accepted — paid 1:1 (${formatMoney(net)} net).`;
    return next;
  }

  if (accept) {
    const cost = Math.min(next.bankroll, hand.bet / 2);
    next.bankroll -= cost;
    next.insuranceBet = cost;
  }

  if (dealerBJ || playerBJ) {
    return settleRound(next);
  }

  next.phase = 'player';
  const ev = evaluateHand(hand.cards);
  next.banner = `${accept ? 'No dealer Blackjack (Insurance lost). ' : 'No dealer Blackjack. '}Your ${ev.soft ? `Soft ${ev.total}` : ev.total}.`;
  return next;
};

const advanceTurn = (game: GameState) => {
  for (let idx = game.activeHandIndex + 1; idx < game.playerHands.length; idx++) {
    const hand = game.playerHands[idx];
    const ev = evaluateHand(hand.cards);
    if (!hand.stood && !hand.surrendered && !ev.isBust && !ev.is21) {
      game.activeHandIndex = idx;
      game.banner = `Hand ${idx + 1}: ${ev.soft ? `Soft ${ev.total}` : ev.total} vs Dealer ${cardPoint(game.dealerHand[0].rank)}`;
      return;
    }
  }
  // All player hands complete -> enter dealer phase
  game.phase = 'dealer';
  revealHole(game);
};

export const allPlayerHandsDone = (game: GameState): boolean =>
  game.playerHands.every((hand) => hand.surrendered || evaluateHand(hand.cards).isBust);

export const canHit = (game: GameState): boolean => {
  if (game.phase !== 'player') return false;
  const hand = game.playerHands[game.activeHandIndex];
  if (!hand || hand.stood || hand.surrendered || hand.isSplitAce) return false;
  const ev = evaluateHand(hand.cards);
  return !ev.isBust && !ev.is21;
};

export const canStand = (game: GameState): boolean => {
  if (game.phase !== 'player') return false;
  const hand = game.playerHands[game.activeHandIndex];
  return Boolean(hand && !hand.stood && !hand.surrendered);
};

export const canDouble = (game: GameState): boolean => {
  if (!canHit(game)) return false;
  const hand = game.playerHands[game.activeHandIndex];
  return hand.cards.length === 2 && game.bankroll >= hand.bet;
};

export const canSplit = (game: GameState): boolean => {
  if (game.phase !== 'player' || game.playerHands.length >= MAX_HANDS) return false;
  const hand = game.playerHands[game.activeHandIndex];
  if (!hand || hand.cards.length !== 2 || hand.isSplitAce) return false;
  if (game.bankroll < hand.bet) return false;
  return splitKey(hand.cards[0]) === splitKey(hand.cards[1]);
};

export const canSurrender = (game: GameState): boolean => {
  if (game.phase !== 'player' || game.playerHands.length !== 1) return false;
  const hand = game.playerHands[0];
  return Boolean(hand && hand.cards.length === 2 && !hand.isSplit && !hand.stood);
};

export const hit = (game: GameState, random: () => number = Math.random): GameState => {
  if (!canHit(game)) return game;
  const next = cloneGame(game);
  const hand = next.playerHands[next.activeHandIndex];
  hand.cards.push(drawCard(next, true, random));
  const ev = evaluateHand(hand.cards);
  if (ev.isBust) {
    hand.outcome = 'bust';
    hand.stood = true;
    next.banner = `Bust with ${ev.total}!`;
    advanceTurn(next);
  } else if (ev.is21) {
    hand.stood = true;
    next.banner = '21!';
    advanceTurn(next);
  } else {
    next.banner = `${ev.soft ? `Soft ${ev.total}` : ev.total} vs Dealer ${cardPoint(next.dealerHand[0].rank)}`;
  }
  return next;
};

export const stand = (game: GameState): GameState => {
  if (!canStand(game)) return game;
  const next = cloneGame(game);
  const hand = next.playerHands[next.activeHandIndex];
  hand.stood = true;
  advanceTurn(next);
  return next;
};

export const doubleDown = (game: GameState, random: () => number = Math.random): GameState => {
  if (!canDouble(game)) return game;
  const next = cloneGame(game);
  const hand = next.playerHands[next.activeHandIndex];
  next.bankroll -= hand.bet;
  hand.bet *= 2;
  hand.doubled = true;
  hand.stood = true;
  hand.cards.push(drawCard(next, true, random));
  const ev = evaluateHand(hand.cards);
  if (ev.isBust) hand.outcome = 'bust';
  next.banner = ev.isBust ? `Doubled and busted (${ev.total}).` : `Doubled — standing on ${ev.total}.`;
  advanceTurn(next);
  return next;
};

export const splitHand = (game: GameState, random: () => number = Math.random): GameState => {
  if (!canSplit(game)) return game;
  const next = cloneGame(game);
  const idx = next.activeHandIndex;
  const original = next.playerHands[idx];
  const splittingAces = original.cards[0].rank === 1 && original.cards[1].rank === 1;

  next.bankroll -= original.bet;
  const cardA = original.cards[0];
  const cardB = original.cards[1];
  const drawA = drawCard(next, true, random);
  const drawB = drawCard(next, true, random);

  const handA: PlayerHand = {
    cards: [cardA, drawA],
    bet: original.bet,
    stood: splittingAces || evaluateHand([cardA, drawA]).is21,
    doubled: false,
    surrendered: false,
    isSplit: true,
    isSplitAce: splittingAces,
    outcome: 'pending',
    payout: 0,
  };
  const handB: PlayerHand = {
    cards: [cardB, drawB],
    bet: original.bet,
    stood: splittingAces || evaluateHand([cardB, drawB]).is21,
    doubled: false,
    surrendered: false,
    isSplit: true,
    isSplitAce: splittingAces,
    outcome: 'pending',
    payout: 0,
  };

  next.playerHands.splice(idx, 1, handA, handB);

  if (splittingAces) {
    next.phase = 'dealer';
    revealHole(next);
    next.banner = 'Split Aces — one card dealt to each hand.';
    return next;
  }

  const evA = evaluateHand(handA.cards);
  if (!handA.stood) {
    next.banner = `Hand ${idx + 1}: ${evA.soft ? `Soft ${evA.total}` : evA.total} vs Dealer ${cardPoint(next.dealerHand[0].rank)}`;
  } else {
    advanceTurn(next);
  }
  return next;
};

export const surrenderHand = (game: GameState): GameState => {
  if (!canSurrender(game)) return game;
  const next = cloneGame(game);
  const hand = next.playerHands[0];
  hand.surrendered = true;
  hand.stood = true;
  return settleRound(next);
};

export const stepDealer = (game: GameState, random: () => number = Math.random): GameState => {
  if (game.phase !== 'dealer') return game;
  if (allPlayerHandsDone(game)) return settleRound(game);

  const next = cloneGame(game);
  revealHole(next);
  if (shouldDealerDraw(next.dealerHand, next.rules.dealerHitsSoft17)) {
    next.dealerHand.push(drawCard(next, true, random));
    const ev = evaluateHand(next.dealerHand);
    next.banner = ev.isBust ? `Dealer busts (${ev.total})!` : `Dealer draws to ${ev.total}…`;
    if (!shouldDealerDraw(next.dealerHand, next.rules.dealerHitsSoft17)) {
      return settleRound(next);
    }
    return next;
  }
  return settleRound(next);
};

export const finishDealerTurn = (game: GameState, random: () => number = Math.random): GameState => {
  let current = game;
  let guard = 0;
  while (current.phase === 'dealer' && guard < 20) {
    current = stepDealer(current, random);
    guard += 1;
  }
  return current;
};

export const getBasicStrategyHint = (game: GameState): StrategyHint | null => {
  if (game.phase === 'insurance') {
    const hand = game.playerHands[0];
    const hasBJ = isNaturalBlackjack(hand.cards, false);
    return {
      action: 'decline-insurance',
      reason: hasBJ
        ? 'Basic Strategy: Decline Even Money — playing for 3:2 has higher expected value.'
        : 'Basic Strategy: Decline Insurance — 2:1 odds are unfavorable on a neutral shoe.',
    };
  }
  if (game.phase !== 'player') return null;

  const hand = game.playerHands[game.activeHandIndex];
  if (!hand) return null;
  const upcard = game.dealerHand[0];
  const d = cardPoint(upcard.rank); // 2..11 (Ace = 11)
  const dLabel = upcard.rank === 1 ? 'A' : String(d);
  const h17 = game.rules.dealerHitsSoft17;
  const ev = evaluateHand(hand.cards);

  // 1. Pair splitting (using exact ranks for 2..9 & Ace, 10-value for 10/J/Q/K)
  if (canSplit(game)) {
    const r0 = Math.min(10, hand.cards[0].rank);
    const r1 = Math.min(10, hand.cards[1].rank);
    if (r0 === 1 && r1 === 1) {
      return { action: 'split', reason: `Basic Strategy: Always split Aces vs Dealer ${dLabel}.` };
    }
    if (r0 === 8 && r1 === 8) {
      if (h17 && d === 11 && canSurrender(game)) {
        return { action: 'surrender', reason: 'Basic Strategy (H17): Surrender 8-8 vs Dealer Ace (or split).' };
      }
      return { action: 'split', reason: `Basic Strategy: Always split 8s vs Dealer ${dLabel}.` };
    }
    if (r0 === 9 && r1 === 9 && d !== 7 && d !== 10 && d !== 11) {
      return { action: 'split', reason: `Basic Strategy: Split 9s vs Dealer ${dLabel}.` };
    }
    if (r0 === 7 && r1 === 7 && d <= 7) {
      return { action: 'split', reason: `Basic Strategy: Split 7s vs Dealer ${dLabel}.` };
    }
    if (r0 === 6 && r1 === 6 && d <= 6) {
      return { action: 'split', reason: `Basic Strategy: Split 6s vs Dealer ${dLabel}.` };
    }
    if (r0 === 4 && r1 === 4 && (d === 5 || d === 6)) {
      return { action: 'split', reason: `Basic Strategy: Split 4s vs Dealer ${dLabel} (DAS).` };
    }
    if ((r0 === 2 || r0 === 3) && r0 === r1 && d <= 7) {
      return { action: 'split', reason: `Basic Strategy: Split ${r0}s vs Dealer ${dLabel}.` };
    }
  }

  // 2. Late Surrender
  if (canSurrender(game)) {
    if (!ev.soft && ev.total === 16 && d >= 9) {
      return { action: 'surrender', reason: `Basic Strategy: Surrender hard 16 vs Dealer ${dLabel}.` };
    }
    if (!ev.soft && ev.total === 15 && (d === 10 || (h17 && d === 11))) {
      return { action: 'surrender', reason: `Basic Strategy: Surrender hard 15 vs Dealer ${dLabel}.` };
    }
    if (h17 && !ev.soft && ev.total === 17 && d === 11) {
      return { action: 'surrender', reason: 'Basic Strategy (H17): Surrender hard 17 vs Dealer Ace.' };
    }
  }

  // 3. Soft totals
  if (ev.soft) {
    if (ev.total >= 20) {
      return { action: 'stand', reason: `Basic Strategy: Stand on Soft ${ev.total}.` };
    }
    if (ev.total === 19) {
      if (h17 && d === 6 && canDouble(game)) {
        return { action: 'double', reason: 'Basic Strategy (H17): Double Soft 19 vs Dealer 6.' };
      }
      return { action: 'stand', reason: `Basic Strategy: Stand on Soft 19 vs Dealer ${dLabel}.` };
    }
    if (ev.total === 18) {
      if (canDouble(game) && ((h17 && d >= 2 && d <= 6) || (!h17 && d >= 3 && d <= 6))) {
        return { action: 'double', reason: `Basic Strategy: Double Soft 18 vs Dealer ${dLabel}.` };
      }
      if (d <= 8) {
        return { action: 'stand', reason: `Basic Strategy: Stand on Soft 18 vs Dealer ${dLabel}.` };
      }
      return { action: 'hit', reason: `Basic Strategy: Hit Soft 18 vs Dealer ${dLabel}.` };
    }
    if (ev.total === 17 && canDouble(game) && d >= 3 && d <= 6) {
      return { action: 'double', reason: `Basic Strategy: Double Soft 17 vs Dealer ${dLabel}.` };
    }
    if ((ev.total === 15 || ev.total === 16) && canDouble(game) && d >= 4 && d <= 6) {
      return { action: 'double', reason: `Basic Strategy: Double Soft ${ev.total} vs Dealer ${dLabel}.` };
    }
    if ((ev.total === 13 || ev.total === 14) && canDouble(game) && (d === 5 || d === 6)) {
      return { action: 'double', reason: `Basic Strategy: Double Soft ${ev.total} vs Dealer ${dLabel}.` };
    }
    return { action: 'hit', reason: `Basic Strategy: Hit Soft ${ev.total} vs Dealer ${dLabel}.` };
  }

  // 4. Hard totals
  if (ev.total >= 17) {
    return { action: 'stand', reason: `Basic Strategy: Stand on hard ${ev.total}.` };
  }
  if (ev.total >= 13 && ev.total <= 16) {
    return d <= 6
      ? { action: 'stand', reason: `Basic Strategy: Stand on ${ev.total} vs Dealer bust card ${dLabel}.` }
      : { action: 'hit', reason: `Basic Strategy: Hit ${ev.total} vs Dealer ${dLabel}.` };
  }
  if (ev.total === 12) {
    return d >= 4 && d <= 6
      ? { action: 'stand', reason: `Basic Strategy: Stand on 12 vs Dealer ${dLabel}.` }
      : { action: 'hit', reason: `Basic Strategy: Hit 12 vs Dealer ${dLabel}.` };
  }
  if (ev.total === 11) {
    if (canDouble(game) && (h17 || d <= 10)) {
      return { action: 'double', reason: `Basic Strategy: Double 11 vs Dealer ${dLabel}.` };
    }
    return { action: 'hit', reason: `Basic Strategy: Hit 11 vs Dealer ${dLabel}.` };
  }
  if (ev.total === 10 && canDouble(game) && d <= 9) {
    return { action: 'double', reason: `Basic Strategy: Double 10 vs Dealer ${dLabel}.` };
  }
  if (ev.total === 9 && canDouble(game) && d >= 3 && d <= 6) {
    return { action: 'double', reason: `Basic Strategy: Double 9 vs Dealer ${dLabel}.` };
  }
  return { action: 'hit', reason: `Basic Strategy: Hit ${ev.total} vs Dealer ${dLabel}.` };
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
    && (card.rank ?? 14) <= 13;
};

export const isValidSavedState = (value: unknown): value is GameState => {
  if (typeof value !== 'object' || value === null) return false;
  const game = value as Partial<GameState>;
  if (!Array.isArray(game.shoe) || !game.shoe.every(isCard)) return false;
  if (!Array.isArray(game.dealerHand) || !game.dealerHand.every(isCard)) return false;
  if (!Array.isArray(game.playerHands)) return false;
  if (typeof game.bankroll !== 'number' || !Number.isFinite(game.bankroll) || game.bankroll < 0) return false;
  if (typeof game.pendingBet !== 'number' || !Number.isFinite(game.pendingBet) || game.pendingBet < 0) return false;
  if (typeof game.pendingPairBet !== 'number' || !Number.isFinite(game.pendingPairBet) || game.pendingPairBet < 0) return false;
  if (!['betting', 'insurance', 'player', 'dealer', 'settled'].includes(String(game.phase))) return false;
  if (!game.rules || typeof game.rules.dealerHitsSoft17 !== 'boolean' || typeof game.rules.showCount !== 'boolean') {
    return false;
  }
  if (!game.stats || !Number.isInteger(game.stats.handsPlayed) || game.stats.handsPlayed < 0) return false;
  return game.playerHands.every(
    (hand) =>
      typeof hand === 'object'
      && hand !== null
      && Array.isArray(hand.cards)
      && hand.cards.every(isCard)
      && typeof hand.bet === 'number'
      && Number.isFinite(hand.bet)
      && hand.bet >= 0,
  );
};
