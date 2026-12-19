import test from 'node:test';
import assert from 'node:assert/strict';
import * as bj from './logic';
import type { Card, GameState, Suit } from './logic';

const card = (suit: Suit, rank: number, deck = 0): Card => ({
  id: `d${deck}-${suit}-${rank}`,
  suit,
  rank,
});

// Helper: shoe draws from the END via .pop(), so push stacked cards in reverse deal order.
const stackShoe = (game: GameState, dealOrder: Card[]) => {
  const filler = bj.createShoe(6, () => 0.5).slice(0, 150);
  game.shoe = [...filler, ...dealOrder.slice().reverse()];
  game.reshufflePending = false;
};

test('shoe contains 6 decks (312 unique cards) and evaluates soft/hard hands accurately', () => {
  const shoe = bj.createShoe(6, () => 0.42);
  assert.equal(shoe.length, 312);
  assert.equal(new Set(shoe.map((c) => c.id)).size, 312);

  const soft18 = bj.evaluateHand([card('spades', 1), card('hearts', 7)]);
  assert.deepEqual(soft18, { total: 18, soft: true, isBust: false, is21: false });

  const hard18 = bj.evaluateHand([card('spades', 1), card('hearts', 7), card('clubs', 10)]);
  assert.deepEqual(hard18, { total: 18, soft: false, isBust: false, is21: false });

  const multiAce = bj.evaluateHand([card('spades', 1), card('hearts', 1), card('clubs', 9)]);
  assert.deepEqual(multiAce, { total: 21, soft: true, isBust: false, is21: true });

  const bust = bj.evaluateHand([card('spades', 10), card('hearts', 8), card('diamonds', 6)]);
  assert.equal(bust.isBust, true);
  assert.equal(bust.total, 24);
});

test('natural blackjack pays 3:2 and pushes against dealer blackjack', () => {
  let game = bj.createInitialGame(() => 0.5);
  game = bj.clearBet(game);
  game = bj.addBetChip(game, 100);
  // Deal order: p1, d1, p2, d2
  stackShoe(game, [
    card('spades', 1),
    card('clubs', 9),
    card('hearts', 13),
    card('diamonds', 8),
  ]);

  const afterDeal = bj.dealRound(game);
  assert.equal(afterDeal.phase, 'settled');
  assert.equal(afterDeal.playerHands[0].outcome, 'blackjack');
  assert.equal(afterDeal.roundNet, 150);
  // Bankroll had 900 + 250 return = 1150 total; 100 auto-staged as pendingBet
  assert.equal(afterDeal.bankroll + afterDeal.pendingBet, 1150);

  // Push when both have Blackjack
  let pushGame = bj.createInitialGame(() => 0.5);
  pushGame = bj.clearBet(pushGame);
  pushGame = bj.addBetChip(pushGame, 100);
  stackShoe(pushGame, [
    card('spades', 1),
    card('clubs', 10),
    card('hearts', 12),
    card('diamonds', 1),
  ]);
  const pushed = bj.dealRound(pushGame);
  assert.equal(pushed.phase, 'settled');
  assert.equal(pushed.playerHands[0].outcome, 'push');
  assert.equal(pushed.roundNet, 0);
  assert.equal(pushed.bankroll + pushed.pendingBet, 1000);
});

test('insurance pays 2:1 when dealer has blackjack and forfeits when dealer does not', () => {
  // Case 1: Dealer shows Ace and has 10 underneath -> Insurance saves the hand
  let g1 = bj.createInitialGame(() => 0.5);
  g1 = bj.clearBet(g1);
  g1 = bj.addBetChip(g1, 100);
  stackShoe(g1, [
    card('spades', 10),
    card('hearts', 1),
    card('clubs', 9),
    card('diamonds', 13),
  ]);
  g1 = bj.dealRound(g1);
  assert.equal(g1.phase, 'insurance');
  const settled = bj.resolveInsurance(g1, true);
  assert.equal(settled.phase, 'settled');
  assert.equal(settled.playerHands[0].outcome, 'loss');
  assert.equal(settled.insuranceBet, 50);
  // Paid $100 main bet + $50 insurance = $150 wagered; insurance returned $150 -> break even
  assert.equal(settled.roundNet, 0);
  assert.equal(settled.bankroll + settled.pendingBet, 1000);

  // Case 2: Dealer shows Ace and has 7 underneath -> Insurance lost, player keeps playing
  let g2 = bj.createInitialGame(() => 0.5);
  g2 = bj.clearBet(g2);
  g2 = bj.addBetChip(g2, 100);
  stackShoe(g2, [
    card('spades', 10),
    card('hearts', 1),
    card('clubs', 10),
    card('diamonds', 7),
  ]);
  g2 = bj.dealRound(g2);
  g2 = bj.resolveInsurance(g2, true);
  assert.equal(g2.phase, 'player');
  g2 = bj.stand(g2);
  g2 = bj.finishDealerTurn(g2);
  assert.equal(g2.playerHands[0].outcome, 'win');
  assert.equal(g2.roundNet, 50); // +100 main - 50 insurance
});

test('double down doubles wager, draws one card, and settles against dealer', () => {
  let game = bj.createInitialGame(() => 0.5);
  game = bj.clearBet(game);
  game = bj.addBetChip(game, 50);
  stackShoe(game, [
    card('spades', 6),
    card('hearts', 5),
    card('clubs', 5),
    card('diamonds', 10),
    card('hearts', 10), // player double draw -> 21
    card('clubs', 3),  // dealer draw -> 18
  ]);
  game = bj.dealRound(game);
  assert.equal(bj.canDouble(game), true);
  game = bj.doubleDown(game);
  assert.equal(game.phase, 'dealer');
  assert.equal(game.playerHands[0].bet, 100);
  assert.equal(game.playerHands[0].cards.length, 3);
  game = bj.finishDealerTurn(game);
  assert.equal(game.phase, 'settled');
  assert.equal(game.playerHands[0].outcome, 'win');
  assert.equal(game.roundNet, 100);
});

test('splitting pairs and split Aces handles multiple hands and non-natural 21 correctly', () => {
  let game = bj.createInitialGame(() => 0.5);
  game = bj.clearBet(game);
  game = bj.addBetChip(game, 50);
  stackShoe(game, [
    card('spades', 8),
    card('hearts', 6),
    card('clubs', 8),
    card('diamonds', 10),
    card('diamonds', 10), // hand 1 -> 18
    card('spades', 3),   // hand 2 -> 11
    card('hearts', 10),  // hand 2 hit -> 21
    card('clubs', 4),    // dealer -> 20
  ]);
  game = bj.dealRound(game);
  assert.equal(bj.canSplit(game), true);
  game = bj.splitHand(game);
  assert.equal(game.playerHands.length, 2);
  assert.equal(game.activeHandIndex, 0);

  game = bj.stand(game);
  assert.equal(game.activeHandIndex, 1);
  game = bj.hit(game);
  assert.equal(game.phase, 'dealer'); // auto-stood on 21
  game = bj.finishDealerTurn(game);
  assert.equal(game.phase, 'settled');
  assert.equal(game.playerHands[0].outcome, 'loss');
  assert.equal(game.playerHands[1].outcome, 'win');
  assert.equal(game.roundNet, 0);

  // Split Aces: 1 card each, 21 counts as regular win (1:1), not 3:2 blackjack
  let aceGame = bj.createInitialGame(() => 0.5);
  aceGame = bj.clearBet(aceGame);
  aceGame = bj.addBetChip(aceGame, 100);
  stackShoe(aceGame, [
    card('spades', 1),
    card('hearts', 9),
    card('clubs', 1),
    card('diamonds', 10),
    card('diamonds', 13), // ace hand 1 -> 21
    card('spades', 8),    // ace hand 2 -> 19
  ]);
  aceGame = bj.dealRound(aceGame);
  aceGame = bj.splitHand(aceGame);
  assert.equal(aceGame.phase, 'dealer');
  aceGame = bj.finishDealerTurn(aceGame);
  assert.equal(aceGame.playerHands[0].outcome, 'win'); // 1:1, not blackjack
  assert.equal(aceGame.playerHands[1].outcome, 'push');
  assert.equal(aceGame.roundNet, 100);
});

test('late surrender refunds half the wager immediately', () => {
  let game = bj.createInitialGame(() => 0.5);
  game = bj.clearBet(game);
  game = bj.addBetChip(game, 50);
  stackShoe(game, [
    card('spades', 10),
    card('hearts', 10),
    card('clubs', 6),
    card('diamonds', 7),
  ]);
  game = bj.dealRound(game);
  assert.equal(bj.canSurrender(game), true);
  game = bj.surrenderHand(game);
  assert.equal(game.phase, 'settled');
  assert.equal(game.playerHands[0].outcome, 'surrender');
  assert.equal(game.roundNet, -25);
  assert.equal(game.bankroll + game.pendingBet, 975);
});

test('perfect pairs side bet pays mixed, colored, and suited pairs accurately', () => {
  let game = bj.createInitialGame(() => 0.5);
  game = bj.clearBet(game);
  game = bj.addBetChip(game, 25);
  game = bj.cyclePairSideBet(game); // $5 pair bet
  assert.equal(game.pendingPairBet, 5);
  stackShoe(game, [
    card('spades', 7, 0),
    card('hearts', 9, 0),
    card('spades', 7, 1), // suited 7♠ + 7♠ -> 25:1 ($130 total return)
    card('diamonds', 8, 0),
  ]);
  game = bj.dealRound(game);
  assert.equal(game.pairOutcome, 'perfect');
  assert.equal(game.pairPayout, 130);
});

test('basic strategy hints match optimal blackjack decisions and hole card stays uncounted until reveal', () => {
  let game = bj.createInitialGame(() => 0.5);
  game = bj.clearBet(game);
  game = bj.addBetChip(game, 25);
  stackShoe(game, [
    card('spades', 6),  // +1
    card('hearts', 6),  // +1
    card('clubs', 5),   // +1 -> visible running count = +3
    card('diamonds', 10), // -1 hole card (NOT counted yet!)
  ]);
  game = bj.dealRound(game);
  assert.equal(game.runningCount, 3);
  assert.equal(bj.getBasicStrategyHint(game)?.action, 'double'); // 11 vs 6 -> Double

  game = bj.stand(game); // reveals hole card (-1)
  assert.equal(game.runningCount, 2);

  // Hard 16 vs Dealer 10 -> Surrender
  let surr = bj.createInitialGame(() => 0.5);
  stackShoe(surr, [card('spades', 10), card('hearts', 10), card('clubs', 6), card('diamonds', 7)]);
  surr = bj.dealRound(surr);
  assert.equal(bj.getBasicStrategyHint(surr)?.action, 'surrender');

  // Pair 8-8 vs Dealer 10 -> Split
  let split8 = bj.createInitialGame(() => 0.5);
  stackShoe(split8, [card('spades', 8), card('hearts', 10), card('clubs', 8), card('diamonds', 7)]);
  split8 = bj.dealRound(split8);
  assert.equal(bj.getBasicStrategyHint(split8)?.action, 'split');

  // Validation
  assert.equal(bj.isValidSavedState(split8), true);
  assert.equal(bj.isValidSavedState({ ...split8, bankroll: -50 }), false);
});
