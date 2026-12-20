import {
  generateLegalMovesFromState,
  hasInsufficientMaterial,
  inCheck,
  makeSquare,
  oppositeColor,
  positionRepetitionKey,
  squareCol,
  squareRow,
  type CastlingRights,
  type Color,
  type GameState,
  type Move,
  type Piece,
  type PieceType,
} from './logic';

export type Difficulty = 'casual' | 'club' | 'master';

const MATERIAL_CP: Record<PieceType, number> = {
  p: 100,
  n: 320,
  b: 335,
  r: 500,
  q: 900,
  k: 20000,
};

// Piece-square tables from White's perspective (row 0 = rank 8, row 7 = rank 1)
const PAWN_PST = [
   0,  0,  0,  0,  0,  0,  0,  0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 32, 32, 20, 10, 10,
   5,  5, 10, 27, 27, 10,  5,  5,
   0,  0,  0, 24, 24,  0,  0,  0,
   5, -5,-10,  0,  0,-10, -5,  5,
   5, 10, 10,-22,-22, 10, 10,  5,
   0,  0,  0,  0,  0,  0,  0,  0,
];

const KNIGHT_PST = [
 -50,-40,-30,-30,-30,-30,-40,-50,
 -40,-20,  0,  0,  0,  0,-20,-40,
 -30,  0, 12, 16, 16, 12,  0,-30,
 -30,  5, 16, 22, 22, 16,  5,-30,
 -30,  0, 16, 22, 22, 16,  0,-30,
 -30,  5, 12, 16, 16, 12,  5,-30,
 -40,-20,  0,  5,  5,  0,-20,-40,
 -50,-40,-30,-30,-30,-30,-40,-50,
];

const BISHOP_PST = [
 -20,-10,-10,-10,-10,-10,-10,-20,
 -10,  0,  0,  0,  0,  0,  0,-10,
 -10,  0,  8, 12, 12,  8,  0,-10,
 -10,  6,  6, 12, 12,  6,  6,-10,
 -10,  0, 12, 12, 12, 12,  0,-10,
 -10, 10, 10, 10, 10, 10, 10,-10,
 -10,  6,  0,  0,  0,  0,  6,-10,
 -20,-10,-10,-10,-10,-10,-10,-20,
];

const ROOK_PST = [
   0,  0,  0,  4,  4,  0,  0,  0,
   8, 14, 14, 14, 14, 14, 14,  8,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
   0,  0,  2,  8,  8,  2,  0,  0,
];

const QUEEN_PST = [
 -20,-10,-10, -5, -5,-10,-10,-20,
 -10,  0,  0,  0,  0,  0,  0,-10,
 -10,  0,  6,  6,  6,  6,  0,-10,
  -5,  0,  6,  6,  6,  6,  0, -5,
   0,  0,  6,  6,  6,  6,  0, -5,
 -10,  6,  6,  6,  6,  6,  0,-10,
 -10,  0,  5,  0,  0,  0,  0,-10,
 -20,-10,-10, -5, -5,-10,-10,-20,
];

const KING_MID_PST = [
 -30,-40,-40,-50,-50,-40,-40,-30,
 -30,-40,-40,-50,-50,-40,-40,-30,
 -30,-40,-40,-50,-50,-40,-40,-30,
 -30,-40,-40,-50,-50,-40,-40,-30,
 -20,-30,-30,-40,-40,-30,-30,-20,
 -10,-20,-20,-20,-20,-20,-20,-10,
  20, 20,  0,  0,  0,  0, 20, 20,
  20, 32, 12,  0,  0, 12, 32, 20,
];

const KING_END_PST = [
 -50,-40,-30,-20,-20,-30,-40,-50,
 -30,-20,-10,  0,  0,-10,-20,-30,
 -30,-10, 20, 30, 30, 20,-10,-30,
 -30,-10, 30, 40, 40, 30,-10,-30,
 -30,-10, 30, 40, 40, 30,-10,-30,
 -30,-10, 20, 30, 30, 20,-10,-30,
 -30,-30,  0,  0,  0,  0,-30,-30,
 -50,-30,-30,-30,-30,-30,-30,-50,
];

interface SearchPos {
  board: (Piece | null)[];
  turn: Color;
  castling: CastlingRights;
  enPassant: number | null;
  halfmoveClock: number;
}

const stepSearchPos = (pos: SearchPos, move: Move): SearchPos => {
  const board = pos.board.slice();
  const color = pos.turn;
  board[move.from] = null;
  board[move.to] = { color, type: move.promotion ?? move.piece };

  if (move.isEnPassant) {
    board[makeSquare(squareRow(move.from), squareCol(move.to))] = null;
  } else if (move.isCastle === 'k') {
    const rankRow = color === 'w' ? 7 : 0;
    board[makeSquare(rankRow, 7)] = null;
    board[makeSquare(rankRow, 5)] = { color, type: 'r' };
  } else if (move.isCastle === 'q') {
    const rankRow = color === 'w' ? 7 : 0;
    board[makeSquare(rankRow, 0)] = null;
    board[makeSquare(rankRow, 3)] = { color, type: 'r' };
  }

  const castling = { ...pos.castling };
  if (move.piece === 'k') {
    if (color === 'w') { castling.wK = false; castling.wQ = false; }
    else { castling.bK = false; castling.bQ = false; }
  }
  if (move.from === 63 || move.to === 63) castling.wK = false;
  if (move.from === 56 || move.to === 56) castling.wQ = false;
  if (move.from === 7 || move.to === 7) castling.bK = false;
  if (move.from === 0 || move.to === 0) castling.bQ = false;

  let enPassant: number | null = null;
  if (move.piece === 'p' && Math.abs(squareRow(move.to) - squareRow(move.from)) === 2) {
    enPassant = makeSquare((squareRow(move.from) + squareRow(move.to)) >> 1, squareCol(move.from));
  }

  return {
    board,
    turn: oppositeColor(color),
    castling,
    enPassant,
    halfmoveClock: move.piece === 'p' || move.captured ? 0 : pos.halfmoveClock + 1,
  };
};

export const evaluateBoard = (board: (Piece | null)[], turn: Color): number => {
  let nonPawnMaterial = 0;
  let wBishops = 0;
  let bBishops = 0;
  const wKingSq = { sq: -1 };
  const bKingSq = { sq: -1 };
  let score = 0;

  for (let sq = 0; sq < 64; sq++) {
    const piece = board[sq];
    if (!piece) continue;
    const pstSq = piece.color === 'w' ? sq : makeSquare(7 - squareRow(sq), squareCol(sq));
    let val = MATERIAL_CP[piece.type];

    if (piece.type === 'p') {
      val += PAWN_PST[pstSq];
    } else if (piece.type === 'n') {
      val += KNIGHT_PST[pstSq];
      nonPawnMaterial += 320;
    } else if (piece.type === 'b') {
      val += BISHOP_PST[pstSq];
      nonPawnMaterial += 335;
      if (piece.color === 'w') wBishops += 1;
      else bBishops += 1;
    } else if (piece.type === 'r') {
      val += ROOK_PST[pstSq];
      nonPawnMaterial += 500;
    } else if (piece.type === 'q') {
      val += QUEEN_PST[pstSq];
      nonPawnMaterial += 900;
    } else {
      if (piece.color === 'w') wKingSq.sq = pstSq;
      else bKingSq.sq = pstSq;
    }

    score += piece.color === 'w' ? val : -val;
  }

  const endgameWeight = Math.max(0, Math.min(1, 1 - nonPawnMaterial / 3200));
  if (wKingSq.sq >= 0) {
    score += Math.round(
      KING_MID_PST[wKingSq.sq] * (1 - endgameWeight) + KING_END_PST[wKingSq.sq] * endgameWeight,
    );
  }
  if (bKingSq.sq >= 0) {
    score -= Math.round(
      KING_MID_PST[bKingSq.sq] * (1 - endgameWeight) + KING_END_PST[bKingSq.sq] * endgameWeight,
    );
  }

  if (wBishops >= 2) score += 28;
  if (bBishops >= 2) score -= 28;

  return turn === 'w' ? score : -score;
};

const moveOrderScore = (move: Move, bestFrom?: number, bestTo?: number): number => {
  if (move.from === bestFrom && move.to === bestTo) return 100_000;
  let score = 0;
  if (move.captured) {
    score += 10_000 + MATERIAL_CP[move.captured] * 10 - MATERIAL_CP[move.piece];
  }
  if (move.promotion) {
    score += 9_000 + MATERIAL_CP[move.promotion];
  }
  if (move.isCastle) score += 450;
  const row = squareRow(move.to);
  const col = squareCol(move.to);
  if (row >= 3 && row <= 4 && col >= 3 && col <= 4) score += 40;
  return score;
};

const MATE_SCORE = 900_000;

interface SearchDeadline {
  stopAt: number;
  nodes: number;
  aborted: boolean;
}

const quiescence = (
  pos: SearchPos,
  alpha: number,
  beta: number,
  qDepth: number,
  deadline: SearchDeadline,
): number => {
  deadline.nodes += 1;
  if ((deadline.nodes & 511) === 0 && performance.now() > deadline.stopAt) {
    deadline.aborted = true;
    return 0;
  }

  const standPat = evaluateBoard(pos.board, pos.turn);
  if (qDepth <= 0) return standPat;
  if (standPat >= beta) return beta;
  let bestAlpha = Math.max(alpha, standPat);

  const moves = generateLegalMovesFromState(pos.board, pos.turn, pos.castling, pos.enPassant)
    .filter((move) => Boolean(move.captured) || Boolean(move.promotion));
  moves.sort((a, b) => moveOrderScore(b) - moveOrderScore(a));

  for (const move of moves) {
    const next = stepSearchPos(pos, move);
    const score = -quiescence(next, -beta, -bestAlpha, qDepth - 1, deadline);
    if (deadline.aborted) return 0;
    if (score >= beta) return beta;
    if (score > bestAlpha) bestAlpha = score;
  }
  return bestAlpha;
};

const negamax = (
  pos: SearchPos,
  depth: number,
  ply: number,
  alpha: number,
  beta: number,
  deadline: SearchDeadline,
): number => {
  deadline.nodes += 1;
  if ((deadline.nodes & 511) === 0 && performance.now() > deadline.stopAt) {
    deadline.aborted = true;
    return 0;
  }

  if (pos.halfmoveClock >= 100 || hasInsufficientMaterial(pos.board)) return 0;

  const legalMoves = generateLegalMovesFromState(pos.board, pos.turn, pos.castling, pos.enPassant);
  if (legalMoves.length === 0) {
    return inCheck(pos.board, pos.turn) ? -MATE_SCORE + ply : 0;
  }
  if (depth <= 0) {
    return quiescence(pos, alpha, beta, 4, deadline);
  }

  legalMoves.sort((a, b) => moveOrderScore(b) - moveOrderScore(a));

  let bestAlpha = alpha;
  for (const move of legalMoves) {
    const next = stepSearchPos(pos, move);
    const score = -negamax(next, depth - 1, ply + 1, -beta, -bestAlpha, deadline);
    if (deadline.aborted) return 0;
    if (score >= beta) return beta;
    if (score > bestAlpha) bestAlpha = score;
  }
  return bestAlpha;
};

export interface EvaluatedMove {
  move: Move;
  score: number;
}

export const rankMoves = (
  game: GameState,
  maxDepth: number,
  timeBudgetMs: number,
): EvaluatedMove[] => {
  const rootPos: SearchPos = {
    board: game.board,
    turn: game.turn,
    castling: game.castling,
    enPassant: game.enPassant,
    halfmoveClock: game.halfmoveClock,
  };

  const legal = generateLegalMovesFromState(rootPos.board, rootPos.turn, rootPos.castling, rootPos.enPassant);
  if (legal.length === 0) return [];
  if (legal.length === 1) return [{ move: legal[0], score: 0 }];

  const start = performance.now();
  const deadline: SearchDeadline = { stopAt: start + timeBudgetMs, nodes: 0, aborted: false };

  let bestMove: Move = legal[0];
  let lastCompleted: EvaluatedMove[] = legal.map((move) => ({ move, score: 0 }));

  for (let depth = 1; depth <= maxDepth; depth++) {
    const ordered = legal.slice().sort(
      (a, b) => moveOrderScore(b, bestMove.from, bestMove.to) - moveOrderScore(a, bestMove.from, bestMove.to),
    );
    const results: EvaluatedMove[] = [];
    let alpha = -Infinity;
    const beta = Infinity;

    for (const move of ordered) {
      const next = stepSearchPos(rootPos, move);
      let score = -negamax(next, depth - 1, 1, -beta, -alpha, deadline);
      if (deadline.aborted) break;

      // Avoid repeating a position into a draw when not losing
      const key = positionRepetitionKey(next.board, next.turn, next.castling, next.enPassant);
      const count = game.positionCounts[key] ?? 0;
      if (count >= 2 && score > -50) score = -10;
      else if (count === 1 && score > 80) score -= 20;

      results.push({ move, score });
      if (score > alpha) alpha = score;
    }

    if (deadline.aborted) break;
    results.sort((a, b) => b.score - a.score);
    lastCompleted = results;
    bestMove = results[0].move;
    if (results[0].score > MATE_SCORE - 50) break;
  }

  return lastCompleted;
};

export const chooseBestMove = (
  game: GameState,
  difficulty: Difficulty,
  random: () => number = Math.random,
): Move | null => {
  const depth = difficulty === 'casual' ? 2 : difficulty === 'club' ? 3 : 4;
  const budgetMs = difficulty === 'casual' ? 80 : difficulty === 'club' ? 160 : 280;
  const ranked = rankMoves(game, depth, budgetMs);
  if (ranked.length === 0) return null;

  if (difficulty === 'casual' && ranked.length > 1) {
    // Pick randomly among moves within 90cp of best (never gifting a queen/mate)
    const topScore = ranked[0].score;
    const pool = ranked.filter((item) => topScore - item.score <= 90).slice(0, 3);
    return pool[Math.floor(random() * pool.length)]?.move ?? ranked[0].move;
  }

  return ranked[0].move;
};

export const getHintMove = (game: GameState): EvaluatedMove | null => {
  const ranked = rankMoves(game, 3, 180);
  return ranked[0] ?? null;
};
