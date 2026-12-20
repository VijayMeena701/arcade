export type Color = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type PromotionType = 'q' | 'r' | 'b' | 'n';

export interface Piece {
  color: Color;
  type: PieceType;
}

export interface CastlingRights {
  wK: boolean;
  wQ: boolean;
  bK: boolean;
  bQ: boolean;
}

export interface Move {
  from: number;
  to: number;
  piece: PieceType;
  captured?: PieceType;
  promotion?: PromotionType;
  isCastle?: 'k' | 'q';
  isEnPassant?: boolean;
}

export interface MoveRecord {
  move: Move;
  san: string;
  fenKey: string;
}

export type GameEndReason =
  | 'checkmate'
  | 'stalemate'
  | 'insufficient'
  | 'threefold'
  | 'fifty-move'
  | 'timeout'
  | 'resign';

export interface GameState {
  board: (Piece | null)[];
  turn: Color;
  castling: CastlingRights;
  enPassant: number | null;
  halfmoveClock: number;
  fullmoveNumber: number;
  history: MoveRecord[];
  positionCounts: Record<string, number>;
  capturedByWhite: PieceType[];
  capturedByBlack: PieceType[];
  lastMove: { from: number; to: number } | null;
  status: 'playing' | 'won' | 'draw';
  winner: Color | null;
  endReason: GameEndReason | null;
}

export const INITIAL_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const PIECE_VALUES: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export const oppositeColor = (color: Color): Color => (color === 'w' ? 'b' : 'w');

export const squareRow = (sq: number) => sq >> 3;
export const squareCol = (sq: number) => sq & 7;
export const makeSquare = (row: number, col: number) => (row << 3) | col;

export const squareToAlgebraic = (sq: number): string =>
  `${String.fromCharCode(97 + squareCol(sq))}${8 - squareRow(sq)}`;

export const algebraicToSquare = (coord: string): number | null => {
  if (coord.length !== 2) return null;
  const col = coord.charCodeAt(0) - 97;
  const row = 8 - Number(coord[1]);
  if (col < 0 || col > 7 || !Number.isInteger(row) || row < 0 || row > 7) return null;
  return makeSquare(row, col);
};

export const cloneGame = (game: GameState): GameState => ({
  board: game.board.map((piece) => (piece ? { ...piece } : null)),
  turn: game.turn,
  castling: { ...game.castling },
  enPassant: game.enPassant,
  halfmoveClock: game.halfmoveClock,
  fullmoveNumber: game.fullmoveNumber,
  history: game.history.map((entry) => ({
    move: { ...entry.move },
    san: entry.san,
    fenKey: entry.fenKey,
  })),
  positionCounts: { ...game.positionCounts },
  capturedByWhite: [...game.capturedByWhite],
  capturedByBlack: [...game.capturedByBlack],
  lastMove: game.lastMove ? { ...game.lastMove } : null,
  status: game.status,
  winner: game.winner,
  endReason: game.endReason,
});

const KNIGHT_OFFSETS: readonly [number, number][] = [
  [-2, -1], [-2, 1], [-1, -2], [-1, 2],
  [1, -2], [1, 2], [2, -1], [2, 1],
];

const BISHOP_DIRS: readonly [number, number][] = [
  [-1, -1], [-1, 1], [1, -1], [1, 1],
];

const ROOK_DIRS: readonly [number, number][] = [
  [-1, 0], [1, 0], [0, -1], [0, 1],
];

const KING_OFFSETS: readonly [number, number][] = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1],           [0, 1],
  [1, -1],  [1, 0],  [1, 1],
];

export const findKingSquare = (board: (Piece | null)[], color: Color): number => {
  for (let sq = 0; sq < 64; sq++) {
    const piece = board[sq];
    if (piece && piece.color === color && piece.type === 'k') return sq;
  }
  return -1;
};

export const isSquareAttacked = (
  board: (Piece | null)[],
  targetSq: number,
  byColor: Color,
): boolean => {
  const tr = squareRow(targetSq);
  const tc = squareCol(targetSq);

  // Pawns attacking targetSq
  const pawnSourceRow = byColor === 'w' ? tr + 1 : tr - 1;
  if (pawnSourceRow >= 0 && pawnSourceRow < 8) {
    if (tc - 1 >= 0) {
      const left = board[makeSquare(pawnSourceRow, tc - 1)];
      if (left && left.color === byColor && left.type === 'p') return true;
    }
    if (tc + 1 < 8) {
      const right = board[makeSquare(pawnSourceRow, tc + 1)];
      if (right && right.color === byColor && right.type === 'p') return true;
    }
  }

  // Knights
  for (const [dr, dc] of KNIGHT_OFFSETS) {
    const nr = tr + dr;
    const nc = tc + dc;
    if (nr < 0 || nr > 7 || nc < 0 || nc > 7) continue;
    const p = board[makeSquare(nr, nc)];
    if (p && p.color === byColor && p.type === 'n') return true;
  }

  // Kings
  for (const [dr, dc] of KING_OFFSETS) {
    const nr = tr + dr;
    const nc = tc + dc;
    if (nr < 0 || nr > 7 || nc < 0 || nc > 7) continue;
    const p = board[makeSquare(nr, nc)];
    if (p && p.color === byColor && p.type === 'k') return true;
  }

  // Diagonal rays (Bishops, Queens)
  for (const [dr, dc] of BISHOP_DIRS) {
    let nr = tr + dr;
    let nc = tc + dc;
    while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const p = board[makeSquare(nr, nc)];
      if (p) {
        if (p.color === byColor && (p.type === 'b' || p.type === 'q')) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  // Orthogonal rays (Rooks, Queens)
  for (const [dr, dc] of ROOK_DIRS) {
    let nr = tr + dr;
    let nc = tc + dc;
    while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const p = board[makeSquare(nr, nc)];
      if (p) {
        if (p.color === byColor && (p.type === 'r' || p.type === 'q')) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  return false;
};

export const inCheck = (board: (Piece | null)[], color: Color): boolean => {
  const kingSq = findKingSquare(board, color);
  if (kingSq < 0) return false;
  return isSquareAttacked(board, kingSq, oppositeColor(color));
};

const applyRawMoveToBoard = (
  board: (Piece | null)[],
  move: Move,
  color: Color,
): (Piece | null)[] => {
  const next = board.slice();
  const movingPiece: Piece = { color, type: move.promotion ?? move.piece };
  next[move.from] = null;
  next[move.to] = movingPiece;

  if (move.isEnPassant) {
    const capturedSq = makeSquare(squareRow(move.from), squareCol(move.to));
    next[capturedSq] = null;
  } else if (move.isCastle === 'k') {
    const rankRow = color === 'w' ? 7 : 0;
    next[makeSquare(rankRow, 7)] = null;
    next[makeSquare(rankRow, 5)] = { color, type: 'r' };
  } else if (move.isCastle === 'q') {
    const rankRow = color === 'w' ? 7 : 0;
    next[makeSquare(rankRow, 0)] = null;
    next[makeSquare(rankRow, 3)] = { color, type: 'r' };
  }
  return next;
};

const hasLegalEnPassant = (
  board: (Piece | null)[],
  turn: Color,
  enPassant: number | null,
): boolean => {
  if (enPassant === null) return false;
  const epRow = squareRow(enPassant);
  const epCol = squareCol(enPassant);
  const pawnRow = turn === 'w' ? epRow + 1 : epRow - 1;
  if (pawnRow < 0 || pawnRow > 7) return false;
  for (const dc of [-1, 1]) {
    const col = epCol + dc;
    if (col < 0 || col > 7) continue;
    const from = makeSquare(pawnRow, col);
    const p = board[from];
    if (p && p.color === turn && p.type === 'p') {
      const candidate: Move = {
        from,
        to: enPassant,
        piece: 'p',
        captured: 'p',
        isEnPassant: true,
      };
      const testBoard = applyRawMoveToBoard(board, candidate, turn);
      if (!inCheck(testBoard, turn)) return true;
    }
  }
  return false;
};

export const positionRepetitionKey = (
  board: (Piece | null)[],
  turn: Color,
  castling: CastlingRights,
  enPassant: number | null,
): string => {
  let rows = '';
  for (let row = 0; row < 8; row++) {
    let empty = 0;
    for (let col = 0; col < 8; col++) {
      const piece = board[makeSquare(row, col)];
      if (!piece) {
        empty += 1;
      } else {
        if (empty > 0) {
          rows += String(empty);
          empty = 0;
        }
        rows += piece.color === 'w' ? piece.type.toUpperCase() : piece.type;
      }
    }
    if (empty > 0) rows += String(empty);
    if (row < 7) rows += '/';
  }
  let cStr = '';
  if (castling.wK) cStr += 'K';
  if (castling.wQ) cStr += 'Q';
  if (castling.bK) cStr += 'k';
  if (castling.bQ) cStr += 'q';
  const epStr = hasLegalEnPassant(board, turn, enPassant) && enPassant !== null
    ? squareToAlgebraic(enPassant)
    : '-';
  return `${rows} ${turn} ${cStr || '-'} ${epStr}`;
};

export const generateLegalMovesFromState = (
  board: (Piece | null)[],
  turn: Color,
  castling: CastlingRights,
  enPassant: number | null,
): Move[] => {
  const pseudo: Move[] = [];
  const enemy = oppositeColor(turn);
  const promoTypes: PromotionType[] = ['q', 'r', 'b', 'n'];

  for (let from = 0; from < 64; from++) {
    const piece = board[from];
    if (!piece || piece.color !== turn) continue;
    const r = squareRow(from);
    const c = squareCol(from);

    if (piece.type === 'p') {
      const dir = turn === 'w' ? -1 : 1;
      const startRow = turn === 'w' ? 6 : 1;
      const promoRow = turn === 'w' ? 0 : 7;
      const oneRow = r + dir;

      if (oneRow >= 0 && oneRow < 8) {
        const oneSq = makeSquare(oneRow, c);
        if (!board[oneSq]) {
          if (oneRow === promoRow) {
            for (const promotion of promoTypes) {
              pseudo.push({ from, to: oneSq, piece: 'p', promotion });
            }
          } else {
            pseudo.push({ from, to: oneSq, piece: 'p' });
            if (r === startRow) {
              const twoSq = makeSquare(r + dir * 2, c);
              if (!board[twoSq]) {
                pseudo.push({ from, to: twoSq, piece: 'p' });
              }
            }
          }
        }

        for (const dc of [-1, 1]) {
          const nc = c + dc;
          if (nc < 0 || nc > 7) continue;
          const capSq = makeSquare(oneRow, nc);
          const target = board[capSq];
          if (target && target.color === enemy) {
            if (oneRow === promoRow) {
              for (const promotion of promoTypes) {
                pseudo.push({ from, to: capSq, piece: 'p', captured: target.type, promotion });
              }
            } else {
              pseudo.push({ from, to: capSq, piece: 'p', captured: target.type });
            }
          } else if (enPassant !== null && capSq === enPassant) {
            pseudo.push({ from, to: capSq, piece: 'p', captured: 'p', isEnPassant: true });
          }
        }
      }
      continue;
    }

    if (piece.type === 'n') {
      for (const [dr, dc] of KNIGHT_OFFSETS) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr > 7 || nc < 0 || nc > 7) continue;
        const to = makeSquare(nr, nc);
        const target = board[to];
        if (!target) pseudo.push({ from, to, piece: 'n' });
        else if (target.color === enemy) pseudo.push({ from, to, piece: 'n', captured: target.type });
      }
      continue;
    }

    if (piece.type === 'b' || piece.type === 'r' || piece.type === 'q') {
      const dirs = piece.type === 'b'
        ? BISHOP_DIRS
        : piece.type === 'r'
          ? ROOK_DIRS
          : [...BISHOP_DIRS, ...ROOK_DIRS];

      for (const [dr, dc] of dirs) {
        let nr = r + dr;
        let nc = c + dc;
        while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
          const to = makeSquare(nr, nc);
          const target = board[to];
          if (!target) {
            pseudo.push({ from, to, piece: piece.type });
          } else {
            if (target.color === enemy) {
              pseudo.push({ from, to, piece: piece.type, captured: target.type });
            }
            break;
          }
          nr += dr;
          nc += dc;
        }
      }
      continue;
    }

    // King moves
    for (const [dr, dc] of KING_OFFSETS) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr < 0 || nr > 7 || nc < 0 || nc > 7) continue;
      const to = makeSquare(nr, nc);
      const target = board[to];
      if (!target) pseudo.push({ from, to, piece: 'k' });
      else if (target.color === enemy) pseudo.push({ from, to, piece: 'k', captured: target.type });
    }

    // Castling
    const homeRow = turn === 'w' ? 7 : 0;
    if (r === homeRow && c === 4 && !isSquareAttacked(board, from, enemy)) {
      const canK = turn === 'w' ? castling.wK : castling.bK;
      if (canK) {
        const fSq = makeSquare(homeRow, 5);
        const gSq = makeSquare(homeRow, 6);
        const rookSq = makeSquare(homeRow, 7);
        const rook = board[rookSq];
        if (
          rook && rook.color === turn && rook.type === 'r'
          && !board[fSq] && !board[gSq]
          && !isSquareAttacked(board, fSq, enemy)
          && !isSquareAttacked(board, gSq, enemy)
        ) {
          pseudo.push({ from, to: gSq, piece: 'k', isCastle: 'k' });
        }
      }
      const canQ = turn === 'w' ? castling.wQ : castling.bQ;
      if (canQ) {
        const dSq = makeSquare(homeRow, 3);
        const cSq = makeSquare(homeRow, 2);
        const bSq = makeSquare(homeRow, 1);
        const rookSq = makeSquare(homeRow, 0);
        const rook = board[rookSq];
        if (
          rook && rook.color === turn && rook.type === 'r'
          && !board[dSq] && !board[cSq] && !board[bSq]
          && !isSquareAttacked(board, dSq, enemy)
          && !isSquareAttacked(board, cSq, enemy)
        ) {
          pseudo.push({ from, to: cSq, piece: 'k', isCastle: 'q' });
        }
      }
    }
  }

  const legal: Move[] = [];
  for (const move of pseudo) {
    const nextBoard = applyRawMoveToBoard(board, move, turn);
    if (!inCheck(nextBoard, turn)) legal.push(move);
  }
  return legal;
};

export const generateLegalMoves = (game: GameState): Move[] => {
  if (game.status !== 'playing') return [];
  return generateLegalMovesFromState(game.board, game.turn, game.castling, game.enPassant);
};

export const hasInsufficientMaterial = (board: (Piece | null)[]): boolean => {
  const minorWhite: { type: 'n' | 'b'; squareColor: number }[] = [];
  const minorBlack: { type: 'n' | 'b'; squareColor: number }[] = [];

  for (let sq = 0; sq < 64; sq++) {
    const piece = board[sq];
    if (!piece || piece.type === 'k') continue;
    if (piece.type === 'p' || piece.type === 'r' || piece.type === 'q') return false;
    const entry = { type: piece.type, squareColor: (squareRow(sq) + squareCol(sq)) & 1 };
    if (piece.color === 'w') minorWhite.push(entry);
    else minorBlack.push(entry);
  }

  if (minorWhite.length === 0 && minorBlack.length === 0) return true;
  if (minorWhite.length + minorBlack.length === 1) return true; // K+B vs K or K+N vs K
  if (
    minorWhite.length === 1
    && minorBlack.length === 1
    && minorWhite[0].type === 'b'
    && minorBlack[0].type === 'b'
    && minorWhite[0].squareColor === minorBlack[0].squareColor
  ) {
    return true;
  }
  return false;
};

const buildSan = (
  game: GameState,
  move: Move,
  legalMovesBefore: Move[],
  nextBoard: (Piece | null)[],
  opponentLegalMoves: Move[],
): string => {
  let san = '';
  if (move.isCastle === 'k') {
    san = 'O-O';
  } else if (move.isCastle === 'q') {
    san = 'O-O-O';
  } else if (move.piece === 'p') {
    if (move.captured || move.isEnPassant) {
      san += `${String.fromCharCode(97 + squareCol(move.from))}x`;
    }
    san += squareToAlgebraic(move.to);
    if (move.promotion) san += `=${move.promotion.toUpperCase()}`;
  } else {
    san += move.piece.toUpperCase();
    const peers = legalMovesBefore.filter(
      (other) => other.from !== move.from && other.piece === move.piece && other.to === move.to,
    );
    if (peers.length > 0) {
      const sameFile = peers.some((other) => squareCol(other.from) === squareCol(move.from));
      const sameRank = peers.some((other) => squareRow(other.from) === squareRow(move.from));
      if (!sameFile) san += String.fromCharCode(97 + squareCol(move.from));
      else if (!sameRank) san += String(8 - squareRow(move.from));
      else san += squareToAlgebraic(move.from);
    }
    if (move.captured) san += 'x';
    san += squareToAlgebraic(move.to);
  }

  const enemy = oppositeColor(game.turn);
  if (inCheck(nextBoard, enemy)) {
    san += opponentLegalMoves.length === 0 ? '#' : '+';
  }
  return san;
};

export const applyMove = (game: GameState, candidate: Move): GameState | null => {
  if (game.status !== 'playing') return null;
  const legalMoves = generateLegalMoves(game);
  const move = legalMoves.find(
    (m) => m.from === candidate.from && m.to === candidate.to && m.promotion === candidate.promotion,
  );
  if (!move) return null;

  const next = cloneGame(game);
  const color = next.turn;
  const enemy = oppositeColor(color);
  const nextBoard = applyRawMoveToBoard(next.board, move, color);
  next.board = nextBoard;

  // Update castling rights
  if (move.piece === 'k') {
    if (color === 'w') { next.castling.wK = false; next.castling.wQ = false; }
    else { next.castling.bK = false; next.castling.bQ = false; }
  }
  if (move.from === 63 || move.to === 63) next.castling.wK = false;
  if (move.from === 56 || move.to === 56) next.castling.wQ = false;
  if (move.from === 7 || move.to === 7) next.castling.bK = false;
  if (move.from === 0 || move.to === 0) next.castling.bQ = false;

  // En passant square
  if (move.piece === 'p' && Math.abs(squareRow(move.to) - squareRow(move.from)) === 2) {
    const midRow = (squareRow(move.from) + squareRow(move.to)) >> 1;
    next.enPassant = makeSquare(midRow, squareCol(move.from));
  } else {
    next.enPassant = null;
  }

  // Halfmove clock & captures
  if (move.captured) {
    if (color === 'w') next.capturedByWhite.push(move.captured);
    else next.capturedByBlack.push(move.captured);
  }
  if (move.piece === 'p' || move.captured) next.halfmoveClock = 0;
  else next.halfmoveClock += 1;

  if (color === 'b') next.fullmoveNumber += 1;
  next.turn = enemy;
  next.lastMove = { from: move.from, to: move.to };

  const oppLegal = generateLegalMovesFromState(next.board, next.turn, next.castling, next.enPassant);
  const san = buildSan(game, move, legalMoves, next.board, oppLegal);
  const fenKey = positionRepetitionKey(next.board, next.turn, next.castling, next.enPassant);
  next.positionCounts[fenKey] = (next.positionCounts[fenKey] ?? 0) + 1;
  next.history.push({ move, san, fenKey });

  if (oppLegal.length === 0) {
    if (inCheck(next.board, next.turn)) {
      next.status = 'won';
      next.winner = color;
      next.endReason = 'checkmate';
    } else {
      next.status = 'draw';
      next.winner = null;
      next.endReason = 'stalemate';
    }
  } else if (hasInsufficientMaterial(next.board)) {
    next.status = 'draw';
    next.winner = null;
    next.endReason = 'insufficient';
  } else if (next.positionCounts[fenKey] >= 3) {
    next.status = 'draw';
    next.winner = null;
    next.endReason = 'threefold';
  } else if (next.halfmoveClock >= 100) {
    next.status = 'draw';
    next.winner = null;
    next.endReason = 'fifty-move';
  }

  return next;
};

export const fromFen = (fen: string): GameState => {
  const parts = fen.trim().split(/\s+/);
  const [boardPart = '', turnPart = 'w', castlePart = '-', epPart = '-', halfPart = '0', fullPart = '1'] = parts;
  const board: (Piece | null)[] = Array.from({ length: 64 }, () => null);

  const rows = boardPart.split('/');
  if (rows.length !== 8) throw new Error('Invalid FEN board');

  for (let row = 0; row < 8; row++) {
    let col = 0;
    for (const ch of rows[row]) {
      const digit = Number(ch);
      if (digit >= 1 && digit <= 8) {
        col += digit;
      } else {
        const lower = ch.toLowerCase() as PieceType;
        const color: Color = ch === ch.toUpperCase() ? 'w' : 'b';
        board[makeSquare(row, col)] = { color, type: lower };
        col += 1;
      }
    }
    if (col !== 8) throw new Error(`Invalid FEN row ${row}`);
  }

  const turn: Color = turnPart === 'b' ? 'b' : 'w';
  const castling: CastlingRights = {
    wK: castlePart.includes('K'),
    wQ: castlePart.includes('Q'),
    bK: castlePart.includes('k'),
    bQ: castlePart.includes('q'),
  };
  const enPassant = epPart !== '-' ? algebraicToSquare(epPart) : null;
  const halfmoveClock = Math.max(0, Number.parseInt(halfPart, 10) || 0);
  const fullmoveNumber = Math.max(1, Number.parseInt(fullPart, 10) || 1);
  const fenKey = positionRepetitionKey(board, turn, castling, enPassant);

  const state: GameState = {
    board,
    turn,
    castling,
    enPassant,
    halfmoveClock,
    fullmoveNumber,
    history: [],
    positionCounts: { [fenKey]: 1 },
    capturedByWhite: [],
    capturedByBlack: [],
    lastMove: null,
    status: 'playing',
    winner: null,
    endReason: null,
  };

  const legal = generateLegalMoves(state);
  if (legal.length === 0) {
    if (inCheck(state.board, state.turn)) {
      state.status = 'won';
      state.winner = oppositeColor(state.turn);
      state.endReason = 'checkmate';
    } else {
      state.status = 'draw';
      state.endReason = 'stalemate';
    }
  } else if (hasInsufficientMaterial(state.board)) {
    state.status = 'draw';
    state.endReason = 'insufficient';
  }

  return state;
};

export const toFen = (game: GameState): string => {
  const key = positionRepetitionKey(game.board, game.turn, game.castling, game.enPassant);
  // positionRepetitionKey only preserves ep if legal capture exists; emit explicit ep square when set for full FEN
  const [boardStr, turnStr, castleStr] = key.split(' ');
  const epStr = game.enPassant !== null ? squareToAlgebraic(game.enPassant) : '-';
  return `${boardStr} ${turnStr} ${castleStr} ${epStr} ${game.halfmoveClock} ${game.fullmoveNumber}`;
};

export const createInitialGame = (): GameState => fromFen(INITIAL_FEN);

export const resignGame = (game: GameState, resigningColor: Color): GameState => {
  if (game.status !== 'playing') return game;
  const next = cloneGame(game);
  next.status = 'won';
  next.winner = oppositeColor(resigningColor);
  next.endReason = 'resign';
  return next;
};

export const timeoutGame = (game: GameState, flaggedColor: Color): GameState => {
  if (game.status !== 'playing') return game;
  const next = cloneGame(game);
  next.status = 'won';
  next.winner = oppositeColor(flaggedColor);
  next.endReason = 'timeout';
  return next;
};

export const replayFromMoves = (moves: Move[]): GameState | null => {
  let state = createInitialGame();
  for (const move of moves) {
    const next = applyMove(state, move);
    if (!next) return null;
    state = next;
  }
  return state;
};

export const perft = (game: GameState, depth: number): number => {
  if (depth === 0) return 1;
  const moves = generateLegalMovesFromState(game.board, game.turn, game.castling, game.enPassant);
  if (depth === 1) return moves.length;
  let nodes = 0;
  for (const move of moves) {
    const next = applyMove(game, move);
    if (next) nodes += perft(next, depth - 1);
  }
  return nodes;
};

export const isValidSavedState = (value: unknown): value is GameState => {
  if (typeof value !== 'object' || value === null) return false;
  const game = value as Partial<GameState>;
  if (!Array.isArray(game.board) || game.board.length !== 64) return false;
  if (game.turn !== 'w' && game.turn !== 'b') return false;
  if (!Array.isArray(game.history)) return false;
  if (game.status !== 'playing' && game.status !== 'won' && game.status !== 'draw') return false;

  let wKings = 0;
  let bKings = 0;
  for (const cell of game.board) {
    if (cell === null) continue;
    if (typeof cell !== 'object') return false;
    if (cell.color !== 'w' && cell.color !== 'b') return false;
    if (!['p', 'n', 'b', 'r', 'q', 'k'].includes(cell.type)) return false;
    if (cell.type === 'k') {
      if (cell.color === 'w') wKings += 1;
      else bKings += 1;
    }
  }
  return wKings === 1 && bKings === 1;
};
