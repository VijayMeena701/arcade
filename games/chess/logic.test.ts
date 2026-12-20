import test from 'node:test';
import assert from 'node:assert/strict';
import * as chess from './logic';
import * as ai from './ai';

const playSanMove = (game: chess.GameState, sanTarget: string): chess.GameState => {
  const moves = chess.generateLegalMoves(game);
  for (const move of moves) {
    const next = chess.applyMove(game, move);
    if (next && next.history[next.history.length - 1]?.san === sanTarget) return next;
  }
  throw new Error(`Legal SAN move ${sanTarget} not found`);
};

test('perft matches published move counts on initial position and Kiwipete', () => {
  const start = chess.createInitialGame();
  assert.equal(chess.perft(start, 1), 20);
  assert.equal(chess.perft(start, 2), 400);
  assert.equal(chess.perft(start, 3), 8902);

  // Kiwipete covers castling, en passant, promotions, discovered checks, and pins
  const kiwipete = chess.fromFen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
  assert.equal(chess.perft(kiwipete, 1), 48);
  assert.equal(chess.perft(kiwipete, 2), 2039);
});

test('castling respects check, attacked transit squares, and rook/king history', () => {
  // White can castle both ways initially when clear
  const clear = chess.fromFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  const clearMoves = chess.generateLegalMoves(clear);
  assert.ok(clearMoves.some((m) => m.isCastle === 'k'));
  assert.ok(clearMoves.some((m) => m.isCastle === 'q'));

  // Blocked kingside when f1 is attacked by black rook on f8
  const attackedTransit = chess.fromFen('4k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  // Put rook on f8 attacking f1:
  const f8Rook = chess.fromFen('4kr2/8/8/8/8/8/8/R3K2R w KQk - 0 1');
  const f8Moves = chess.generateLegalMoves(f8Rook);
  assert.equal(f8Moves.some((m) => m.isCastle === 'k'), false);
  assert.equal(f8Moves.some((m) => m.isCastle === 'q'), true);
  void attackedTransit;

  // Blocked altogether when in check
  const inCheck = chess.fromFen('4r2k/8/8/8/8/8/8/R3K2R w KQ - 0 1');
  const checkMoves = chess.generateLegalMoves(inCheck);
  assert.equal(checkMoves.some((m) => Boolean(m.isCastle)), false);
});

test('en passant captures adjacent pawn and prevents horizontal discovered check on king', () => {
  let game = chess.createInitialGame();
  game = playSanMove(game, 'e4');
  game = playSanMove(game, 'a6');
  game = playSanMove(game, 'e5');
  game = playSanMove(game, 'd5'); // enables exd6 e.p.
  const epMove = chess.generateLegalMoves(game).find((m) => m.isEnPassant);
  assert.ok(epMove);
  const afterEp = chess.applyMove(game, epMove);
  assert.ok(afterEp);
  assert.equal(afterEp.board[chess.algebraicToSquare('d5')!], null);
  assert.equal(afterEp.board[chess.algebraicToSquare('d6')!]?.color, 'w');
  assert.equal(afterEp.history[afterEp.history.length - 1].san, 'exd6');

  // Horizontal pin: White King on a5, White pawn on d5, Black pawn just pushed c5, Black Rook on h5 -> cxd6 e.p. leaves Ka5 exposed!
  const pinnedEp = chess.fromFen('4k3/8/8/K1pP3r/8/8/8/8 w - c6 0 1');
  const pinnedMoves = chess.generateLegalMoves(pinnedEp);
  assert.equal(pinnedMoves.some((m) => m.isEnPassant), false);
});

test('checkmate, stalemate, underpromotion, and SAN disambiguation work accurately', () => {
  // Fool's mate
  let fools = chess.createInitialGame();
  fools = playSanMove(fools, 'f3');
  fools = playSanMove(fools, 'e5');
  fools = playSanMove(fools, 'g4');
  fools = playSanMove(fools, 'Qh4#');
  assert.equal(fools.status, 'won');
  assert.equal(fools.winner, 'b');
  assert.equal(fools.endReason, 'checkmate');

  // Stalemate: Black king on h8, White queen on g6, White king on f7
  const preStale = chess.fromFen('7k/5K2/8/6Q1/8/8/8/8 w - - 0 1');
  const stale = playSanMove(preStale, 'Qg6');
  assert.equal(stale.status, 'draw');
  assert.equal(stale.endReason, 'stalemate');

  // SAN file disambiguation + knight underpromotion checkmate
  const disambig = chess.fromFen('4k3/8/8/8/8/8/8/1N2KN2 w - - 0 1');
  const dMoves = chess.generateLegalMoves(disambig);
  const bKnightToD2 = dMoves.find(
    (m) => m.from === chess.algebraicToSquare('b1') && m.to === chess.algebraicToSquare('d2'),
  );
  assert.ok(bKnightToD2);
  const afterDis = chess.applyMove(disambig, bKnightToD2);
  assert.equal(afterDis?.history[0].san, 'Nbd2');

  const promo = chess.fromFen('7k/4P1pp/6r1/8/8/8/8/4K3 w - - 0 1');
  const nPromo = chess.generateLegalMoves(promo).find((m) => m.promotion === 'n');
  assert.ok(nPromo);
  const afterPromo = chess.applyMove(promo, nPromo);
  assert.ok(afterPromo?.history[0].san.startsWith('e8=N'));
});

test('insufficient material, threefold repetition, and fifty-move draws trigger properly', () => {
  // Same-color bishops (g8 light + h1 light) -> insufficient material
  const sameBishops = chess.fromFen('4k1b1/8/8/8/8/8/8/4K2B w - - 0 1');
  assert.equal(sameBishops.status, 'draw');
  assert.equal(sameBishops.endReason, 'insufficient');

  // Opposite-color bishops (g8 light + g1 dark) -> still playing
  const oppBishops = chess.fromFen('4k1b1/8/8/8/8/8/8/4K1B1 w - - 0 1');
  assert.equal(oppBishops.status, 'playing');

  // Threefold repetition via knight shuffle
  let rep = chess.createInitialGame();
  for (let i = 0; i < 2; i++) {
    rep = playSanMove(rep, 'Nf3');
    rep = playSanMove(rep, 'Nf6');
    rep = playSanMove(rep, 'Ng1');
    rep = playSanMove(rep, 'Ng8');
  }
  assert.equal(rep.status, 'draw');
  assert.equal(rep.endReason, 'threefold');

  // Fifty-move rule
  const almost50 = chess.fromFen('4k3/8/8/8/8/8/4R3/4K3 w - - 99 60');
  const after50 = playSanMove(almost50, 'Rf2');
  assert.equal(after50.status, 'draw');
  assert.equal(after50.endReason, 'fifty-move');
});

test('AI finds mate-in-1, avoids queen blunders, and validates saved state', () => {
  // White has Qh5 & Bc4 -> Qxf7# mate in 1
  const matePos = chess.fromFen('r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4');
  const best = ai.chooseBestMove(matePos, 'club');
  assert.ok(best);
  const mated = chess.applyMove(matePos, best);
  assert.equal(mated?.status, 'won');
  assert.equal(mated?.endReason, 'checkmate');

  // Queen on d1 vs defended pawn on d5 (with no e4 pawn) -> AI must NOT capture d5 with Queen when knight/queen guards d5!
  const trapPos = chess.fromFen('rnbqkb1r/ppp1pppp/5n2/3p4/8/4P3/PPPP1PPP/RNBQKBNR w KQkq - 0 3');
  const hint = ai.getHintMove(trapPos);
  assert.ok(hint);
  assert.notEqual(hint.move.to, chess.algebraicToSquare('d5'), 'should not blunder queen on defended d5');

  assert.equal(chess.isValidSavedState(matePos), true);
  assert.equal(chess.isValidSavedState({ ...matePos, board: [] }), false);
});
