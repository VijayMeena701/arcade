import test from 'node:test';
import assert from 'node:assert/strict';
import * as logic from './logic';
import type { Card, GameState, Suit } from './logic';

const card = (suit: Suit, rank: number): Card => ({ id: `${suit}-${rank}`, suit, rank });

const emptyGame = (): GameState => ({
  freeCells: [null, null, null, null],
  foundations: [[], [], [], []],
  tableau: Array.from({ length: 8 }, () => []),
  score: 0,
  moves: 0,
});

const orderedDeck = (): Card[] => {
  const cards: Card[] = [];
  for (const suit of ['spades', 'hearts', 'clubs', 'diamonds'] as Suit[]) {
    for (let rank = 1; rank <= 13; rank++) cards.push(card(suit, rank));
  }
  return cards;
};

const fillEveryColumn = (game: GameState) => {
  const deck = orderedDeck();
  for (let col = 0; col < 8; col++) {
    if (game.tableau[col].length === 0) game.tableau[col].push(deck[col]);
  }
};

test('deal creates a standard face-up FreeCell layout', () => {
  const game = logic.dealGame(() => 0.5);
  assert.deepEqual(game.tableau.map((column) => column.length), [7, 7, 7, 7, 6, 6, 6, 6]);
  assert.equal(game.freeCells.length, 4);
  assert.ok(game.freeCells.every((cell) => cell === null));
  assert.deepEqual(game.foundations.map((pile) => pile.length), [0, 0, 0, 0]);
  assert.equal(new Set(game.tableau.flat().map((c) => c.id)).size, 52);
  assert.ok(logic.isValidGame(game));
});

test('ordered sequences descend in rank and alternate color', () => {
  assert.ok(logic.isOrderedSequence([
    card('spades', 10),
    card('hearts', 9),
    card('clubs', 8),
  ]));
  assert.equal(logic.isOrderedSequence([
    card('spades', 10),
    card('clubs', 9),
  ]), false);
  assert.equal(logic.isOrderedSequence([
    card('spades', 10),
    card('hearts', 8),
  ]), false);
});

test('supermove capacity counts free cells and usable empty columns', () => {
  const game = emptyGame();
  fillEveryColumn(game);
  const deck = orderedDeck();
  game.freeCells = deck.slice(8, 12);

  assert.equal(logic.maxMovableCards(game), 1);

  game.freeCells[0] = null;
  game.freeCells[1] = null;
  assert.equal(logic.maxMovableCards(game), 3);

  game.tableau[7] = [];
  assert.equal(logic.maxMovableCards(game, 2), 6);
  assert.equal(logic.maxMovableCards(game, 7), 3, 'an empty destination column is not temporary storage');
});

test('tableau sequence moves enforce ordering and capacity', () => {
  const game = emptyGame();
  fillEveryColumn(game);
  game.tableau[0] = [card('diamonds', 12), card('spades', 10), card('hearts', 9), card('clubs', 8)];
  game.tableau[1] = [card('hearts', 11)];
  game.freeCells = [card('hearts', 1), card('hearts', 2), card('hearts', 3), null];

  const source = { kind: 'tableau', col: 0, cardIndex: 1 } as const;
  assert.equal(logic.canMove(game, source, { kind: 'tableau', col: 1 }), false, 'one open cell allows only two cards');

  game.freeCells[3] = null;
  game.freeCells[2] = null;
  assert.equal(logic.canMove(game, source, { kind: 'tableau', col: 1 }), true);

  const moved = logic.applyMove(game, source, { kind: 'tableau', col: 1 });
  assert.ok(moved);
  assert.equal(moved.tableau[0].length, 1);
  assert.deepEqual(moved.tableau[1].map((c) => c.rank), [11, 10, 9, 8]);
  assert.equal(moved.moves, 1);
});

test('free cells accept only exposed single cards', () => {
  const game = emptyGame();
  game.tableau[0] = [card('spades', 7), card('hearts', 6)];
  const buried = { kind: 'tableau', col: 0, cardIndex: 0 } as const;
  const exposed = { kind: 'tableau', col: 0, cardIndex: 1 } as const;

  assert.equal(logic.canMove(game, buried, { kind: 'freeCell', index: 0 }), false);
  assert.equal(logic.canMove(game, exposed, { kind: 'freeCell', index: 0 }), true);

  const moved = logic.applyMove(game, exposed, { kind: 'freeCell', index: 0 });
  assert.ok(moved);
  assert.equal(moved.freeCells[0]?.rank, 6);
  assert.equal(moved.tableau[0].length, 1);
  assert.equal(logic.canMove(moved, { kind: 'freeCell', index: 0 }, { kind: 'freeCell', index: 0 }), false);
});

test('foundations build upward by suit and score foundation moves', () => {
  const game = emptyGame();
  game.tableau[0] = [card('spades', 1)];
  const aceSource = { kind: 'tableau', col: 0, cardIndex: 0 } as const;
  const withAce = logic.applyMove(game, aceSource, { kind: 'foundation', index: 0 });
  assert.ok(withAce);
  assert.equal(withAce.score, 10);

  withAce.tableau[1] = [card('spades', 2)];
  const twoSource = { kind: 'tableau', col: 1, cardIndex: 0 } as const;
  assert.equal(logic.canMove(withAce, twoSource, { kind: 'foundation', index: 0 }), true);

  withAce.tableau[1] = [card('hearts', 2)];
  assert.equal(logic.canMove(withAce, twoSource, { kind: 'foundation', index: 0 }), false);
});

test('foundation cards cannot move back into play', () => {
  const game = emptyGame();
  game.foundations[0] = [card('spades', 1)];
  game.tableau[0] = [card('hearts', 2)];
  const source = { kind: 'foundation', index: 0 } as const;

  assert.equal(logic.movableCards(game, source), null);
  assert.equal(logic.canMove(game, source, { kind: 'tableau', col: 0 }), false);
  assert.equal(logic.canMove(game, source, { kind: 'freeCell', index: 0 }), false);
  assert.equal(logic.applyMove(game, source, { kind: 'tableau', col: 0 }), null);
});

test('safe auto-foundation moves wait for opposite-color support', () => {
  const game = emptyGame();
  game.foundations[0] = [card('spades', 1)];
  game.foundations[1] = [card('clubs', 1)];
  game.foundations[2] = [card('hearts', 1), card('hearts', 2)];
  game.tableau[0] = [card('hearts', 3)];

  assert.equal(logic.isSafeFoundationMove(game, card('hearts', 3)), false);
  assert.equal(logic.findSafeFoundationMove(game), null);

  game.foundations[0].push(card('spades', 2));
  game.foundations[1].push(card('clubs', 2));
  const move = logic.findSafeFoundationMove(game);
  assert.ok(move);
  assert.equal(move.card.rank, 3);

  const result = logic.collectSafeFoundationMoves(game);
  assert.equal(result.count, 1);
  assert.equal(result.game.foundations[2].map((c) => c.rank).join(','), '1,2,3');
  assert.equal(result.game.score, 10);
});

test('saved-game validation rejects missing or duplicate cards', () => {
  const game = logic.dealGame(() => 0.25);
  assert.ok(logic.isValidGame(game));

  const missing = logic.cloneGame(game);
  missing.tableau[0].pop();
  assert.equal(logic.isValidGame(missing), false);

  const duplicate = logic.cloneGame(game);
  duplicate.tableau[1][0] = { ...duplicate.tableau[0][0] };
  assert.equal(logic.isValidGame(duplicate), false);

  const mismatched = logic.cloneGame(game);
  const original = mismatched.tableau[0][0];
  mismatched.tableau[0][0] = { ...original, suit: original.suit === 'hearts' ? 'spades' : 'hearts' };
  assert.equal(logic.isValidGame(mismatched), false);

  const negativeScore = logic.cloneGame(game);
  negativeScore.score = -10;
  assert.equal(logic.isValidGame(negativeScore), false);
});

test('hints prioritize safe foundations, unlocking plays, and skip no-ops', () => {
  const game = emptyGame();
  fillEveryColumn(game);
  game.tableau[0] = [card('spades', 1), card('clubs', 5)];
  game.tableau[1] = [card('diamonds', 9), card('clubs', 8)];
  game.tableau[2] = [card('spades', 10)];
  game.tableau[3] = [card('clubs', 2)];
  game.tableau[4] = [card('hearts', 1)];
  game.foundations[0] = [card('clubs', 1)];

  // Safe Ace and 2 foundation moves rank at the top.
  const first = logic.findBestHint(game);
  assert.ok(first);
  assert.equal(first.dest.kind, 'foundation');
  assert.deepEqual(first.source, { kind: 'tableau', col: 4, cardIndex: 0 });

  // Remove direct foundation moves so tableau consolidation & unlocking shine.
  game.tableau[4] = [card('diamonds', 13)];
  game.tableau[3] = [card('clubs', 12)];
  const hints = logic.findHintMoves(game);
  assert.ok(hints.length > 0);
  // Moving 9♦ stack onto 10♠ opens column 1 while moving 5♣ to a free cell uncovers A♠.
  const topReasons = hints.slice(0, 2).map((item) => item.reason);
  assert.ok(
    hints.some((item) => item.dest.kind === 'freeCell' && item.reason.includes('uncover A♠')),
    'expected free-cell hint to explain that it uncovers A♠',
  );
  assert.ok(
    hints.some((item) => item.dest.kind === 'tableau' && item.dest.col === 2),
    `expected tableau consolidation onto 10♠, got: ${topReasons.join(' | ')}`,
  );
});

test('hints avoid pointless empty-slot duplicates and detect deadlocks', () => {
  const game = emptyGame();
  game.tableau[0] = [card('spades', 7)];
  game.tableau[1] = [card('clubs', 7)];
  game.tableau[2] = [card('hearts', 7)];
  game.tableau[3] = [card('diamonds', 7)];
  // Columns 4..7 are empty, freeCells 0..3 are empty.
  // Moving an entire 1-card column into an empty column is a no-op and must be skipped.
  const hints = logic.findHintMoves(game);
  assert.ok(hints.every((item) => item.dest.kind !== 'tableau'));
  // Only one free cell slot should be targeted per source card.
  assert.equal(new Set(hints.map((item) => `${item.dest.kind}:${item.dest.kind === 'freeCell' ? item.dest.index : ''}`)).size, 1);

  // Build a completely deadlocked board with all 52 cards accounted for.
  const dead = emptyGame();
  dead.freeCells = [card('spades', 13), card('hearts', 13), card('clubs', 13), card('diamonds', 13)];
  dead.tableau = [
    [card('spades', 1), card('spades', 3), card('spades', 4), card('spades', 5), card('spades', 6), card('spades', 7), card('spades', 12)],
    [card('hearts', 1), card('hearts', 3), card('hearts', 4), card('hearts', 5), card('hearts', 6), card('hearts', 7), card('hearts', 12)],
    [card('clubs', 1), card('clubs', 3), card('clubs', 4), card('clubs', 5), card('clubs', 6), card('clubs', 7), card('clubs', 12)],
    [card('diamonds', 1), card('diamonds', 3), card('diamonds', 4), card('diamonds', 5), card('diamonds', 6), card('diamonds', 7), card('diamonds', 12)],
    [card('spades', 8), card('spades', 9), card('spades', 10), card('spades', 11), card('spades', 2)],
    [card('hearts', 8), card('hearts', 9), card('hearts', 10), card('hearts', 11), card('hearts', 2)],
    [card('clubs', 8), card('clubs', 9), card('clubs', 10), card('clubs', 11), card('clubs', 2)],
    [card('diamonds', 8), card('diamonds', 9), card('diamonds', 10), card('diamonds', 11), card('diamonds', 2)],
  ];
  assert.ok(logic.isValidGame(dead));
  assert.deepEqual(logic.findHintMoves(dead), []);
  assert.equal(logic.findBestHint(dead), null);
});

test('hints advance multi-step combos and do not loop on seeded deals', () => {
  // Unblocking 3♦ for a non-safe foundation move should advance 3♦ -> foundation next, not bounce 4♣ back.
  const game = emptyGame();
  for (let col = 0; col < 8; col++) {
    game.tableau[col] = [card(col < 4 ? 'spades' : 'clubs', 13 - (col % 4))];
  }
  game.foundations[0] = [card('diamonds', 1), card('diamonds', 2)];
  game.tableau[5] = [card('spades', 5), card('diamonds', 3), card('clubs', 4)];
  game.freeCells = [card('hearts', 4), card('hearts', 6), card('clubs', 9), null];
  const step1 = logic.findBestHint(game);
  assert.ok(step1);
  assert.equal(step1.dest.kind, 'freeCell');
  const afterStep1 = logic.applyMove(game, step1.source, step1.dest);
  assert.ok(afterStep1);
  const step2 = logic.findBestHint(afterStep1, new Set([logic.gameFingerprint(game)]));
  assert.ok(step2);
  assert.equal(step2.dest.kind, 'foundation', 'should play uncovered 3♦ to foundation rather than returning 4♣');

  // Following findBestHint repeatedly across multiple seeded deals must never revisit a state.
  for (let seed = 1; seed <= 12; seed++) {
    let state = seed * 1234567;
    const rng = () => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 0x100000000;
    };
    let current = logic.dealGame(rng);
    const seen = new Set<string>();
    const recent: string[] = [];
    for (let step = 0; step < 260; step++) {
      if (logic.isGameWon(current)) break;
      const fp = logic.gameFingerprint(current);
      assert.equal(seen.has(fp), false, `hint loop detected on seed ${seed} at step ${step}`);
      seen.add(fp);
      const hint = logic.findBestHint(current, new Set(recent.slice(-24)));
      if (!hint) break;
      recent.push(fp);
      const next = logic.applyMove(current, hint.source, hint.dest);
      assert.ok(next);
      current = next;
    }
  }
});

test('solver deals guaranteed-winnable games and produces valid end-to-end winning plans', () => {
  for (let seed = 1; seed <= 15; seed++) {
    let state = seed * 97531 + 11;
    const rng = () => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 0x100000000;
    };
    const { game, plan } = logic.dealSolvableGame(rng);
    assert.ok(plan.length > 0, `expected winning plan for seed ${seed}`);

    const map = logic.buildSolutionMap(game, plan);
    let current = logic.cloneGame(game);
    for (const step of plan) {
      assert.ok(map.has(logic.gameFingerprint(current)));
      const next = logic.applyMove(current, step.source, step.dest);
      assert.ok(next, `solver emitted illegal move on seed ${seed}: ${step.reason}`);
      current = next;
    }
    assert.ok(logic.isGameWon(current), `plan did not win seed ${seed}`);
  }
});

test('findLastSolvableOffset identifies how many undos return to a winnable board', () => {
  const { game, plan } = logic.dealSolvableGame(() => 0.37);
  assert.ok(plan.length > 0);

  const dead = emptyGame();
  dead.freeCells = [card('spades', 13), card('hearts', 13), card('clubs', 13), card('diamonds', 13)];
  dead.tableau = [
    [card('spades', 1), card('spades', 3), card('spades', 4), card('spades', 5), card('spades', 6), card('spades', 7), card('spades', 12)],
    [card('hearts', 1), card('hearts', 3), card('hearts', 4), card('hearts', 5), card('hearts', 6), card('hearts', 7), card('hearts', 12)],
    [card('clubs', 1), card('clubs', 3), card('clubs', 4), card('clubs', 5), card('clubs', 6), card('clubs', 7), card('clubs', 12)],
    [card('diamonds', 1), card('diamonds', 3), card('diamonds', 4), card('diamonds', 5), card('diamonds', 6), card('diamonds', 7), card('diamonds', 12)],
    [card('spades', 8), card('spades', 9), card('spades', 10), card('spades', 11), card('spades', 2)],
    [card('hearts', 8), card('hearts', 9), card('hearts', 10), card('hearts', 11), card('hearts', 2)],
    [card('clubs', 8), card('clubs', 9), card('clubs', 10), card('clubs', 11), card('clubs', 2)],
    [card('diamonds', 8), card('diamonds', 9), card('diamonds', 10), card('diamonds', 11), card('diamonds', 2)],
  ];

  assert.equal(logic.solveFreeCell(dead), null);
  assert.equal(logic.findLastSolvableOffset([game, dead, dead]), 3);
  assert.equal(logic.findLastSolvableOffset([game, game, dead]), 2);
});
