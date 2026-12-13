/*
 * A small chess rules engine, used by MChessboard and exported on its own (pure functions, no Vue): FEN in and out,
 * legal moves (castling, en passant, promotion, pins and checks), SAN, check / checkmate / stalemate / draw rules.
 * Positions are immutable: `makeMove` returns a new one. Not an engine that plays: no search, no evaluation.
 *
 * Squares are named ('e4'); internally a board is 64 cells from a8 to h1, the order FEN lists them in.
 */

export type ChessColor = 'w' | 'b'
export type ChessPieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k'
export type ChessPromotion = 'q' | 'r' | 'b' | 'n'
/** A square by name: 'a1' … 'h8' */
export type ChessSquare = string

export interface ChessPiece {
  color: ChessColor
  type: ChessPieceType
}

export interface ChessCastling {
  wK: boolean
  wQ: boolean
  bK: boolean
  bQ: boolean
}

export interface ChessPosition {
  /** 64 cells, a8 first and h1 last (FEN order) */
  board: (ChessPiece | null)[]
  turn: ChessColor
  castling: ChessCastling
  /** The square a pawn that just moved two steps skipped over, if any */
  enPassant: ChessSquare | null
  /** Half-moves since the last capture or pawn move (fifty-move rule) */
  halfmove: number
  fullmove: number
}

export interface ChessMove {
  from: ChessSquare
  to: ChessSquare
  color: ChessColor
  piece: ChessPieceType
  captured?: ChessPieceType
  promotion?: ChessPromotion
  /** 'k' kingside, 'q' queenside */
  castle?: 'k' | 'q'
  enPassant?: boolean
  /** Standard algebraic notation, with + or # */
  san: string
}

/** A move as asked for: squares (and the promotion piece), SAN ('Nf3', 'exd8=Q+', 'O-O') or UCI ('e2e4', 'e7e8q') */
export type ChessMoveInput = { from: ChessSquare; to: ChessSquare; promotion?: ChessPromotion } | string

export type ChessStatus = 'playing' | 'check' | 'checkmate' | 'stalemate' | 'draw'

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

const FILES = 'abcdefgh'

/** Board index (0 = a8) of a square name, or -1 */
export function squareIndex(sq: ChessSquare): number {
  if (typeof sq !== 'string' || sq.length !== 2) return -1
  const f = FILES.indexOf(sq[0]!)
  const r = Number(sq[1])
  if (f < 0 || !(r >= 1 && r <= 8)) return -1
  return (8 - r) * 8 + f
}

/** Square name of a board index (0 = a8) */
export function squareName(i: number): ChessSquare {
  return FILES[i % 8]! + (8 - Math.floor(i / 8))
}

const fileOf = (i: number) => i % 8
const rankOf = (i: number) => 7 - Math.floor(i / 8) // 0 = rank 1

/** Light or dark square */
export function squareColor(sq: ChessSquare): 'light' | 'dark' {
  const i = squareIndex(sq)
  return (fileOf(i) + rankOf(i)) % 2 === 0 ? 'dark' : 'light'
}

// ── FEN ─────────────────────────────────────────────────────────────────────

/** Reads a FEN string; throws on a malformed one */
export function parseFen(fen: string): ChessPosition {
  const parts = fen.trim().split(/\s+/)
  const rows = parts[0]?.split('/')
  if (!rows || rows.length !== 8) throw new Error(`Invalid FEN: ${fen}`)
  const board: (ChessPiece | null)[] = []
  for (const row of rows) {
    let n = 0
    for (const ch of row) {
      if (/[1-8]/.test(ch)) {
        for (let k = 0; k < Number(ch); k++) board.push(null)
        n += Number(ch)
      } else if (/[pnbrqkPNBRQK]/.test(ch)) {
        board.push({ color: ch === ch.toUpperCase() ? 'w' : 'b', type: ch.toLowerCase() as ChessPieceType })
        n++
      } else throw new Error(`Invalid FEN: ${fen}`)
    }
    if (n !== 8) throw new Error(`Invalid FEN: ${fen}`)
  }
  const turn = (parts[1] ?? 'w') as ChessColor
  if (turn !== 'w' && turn !== 'b') throw new Error(`Invalid FEN: ${fen}`)
  const c = parts[2] ?? '-'
  const ep = parts[3] ?? '-'
  return {
    board,
    turn,
    castling: { wK: c.includes('K'), wQ: c.includes('Q'), bK: c.includes('k'), bQ: c.includes('q') },
    enPassant: ep !== '-' && squareIndex(ep) >= 0 ? ep : null,
    halfmove: Number(parts[4] ?? 0) || 0,
    fullmove: Math.max(1, Number(parts[5] ?? 1) || 1),
  }
}

/** Writes a position as FEN */
export function toFen(pos: ChessPosition): string {
  const rows: string[] = []
  for (let r = 0; r < 8; r++) {
    let row = ''
    let empty = 0
    for (let f = 0; f < 8; f++) {
      const p = pos.board[r * 8 + f]
      if (!p) { empty++; continue }
      if (empty) { row += empty; empty = 0 }
      row += p.color === 'w' ? p.type.toUpperCase() : p.type
    }
    rows.push(row + (empty || ''))
  }
  const c = pos.castling
  const castling = `${c.wK ? 'K' : ''}${c.wQ ? 'Q' : ''}${c.bK ? 'k' : ''}${c.bQ ? 'q' : ''}` || '-'
  return `${rows.join('/')} ${pos.turn} ${castling} ${pos.enPassant ?? '-'} ${pos.halfmove} ${pos.fullmove}`
}

/** Whether a string is a well-formed FEN */
export function isValidFen(fen: string): boolean {
  try {
    const p = parseFen(fen)
    return p.board.filter((x) => x?.type === 'k' && x.color === 'w').length === 1
      && p.board.filter((x) => x?.type === 'k' && x.color === 'b').length === 1
  } catch {
    return false
  }
}

/** The piece on a square, or null */
export function pieceAt(pos: ChessPosition, sq: ChessSquare): ChessPiece | null {
  return pos.board[squareIndex(sq)] ?? null
}

// ── Attacks and moves ───────────────────────────────────────────────────────

const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]] as const
const KING = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const
const ROOK = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const
const BISHOP = [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const

/** Index of (file, rank 0-7), or -1 off the board */
const at = (f: number, r: number) => (f < 0 || f > 7 || r < 0 || r > 7 ? -1 : (7 - r) * 8 + f)

/** Whether `by` attacks board index `i` */
function attacked(board: (ChessPiece | null)[], i: number, by: ChessColor): boolean {
  const f = fileOf(i)
  const r = rankOf(i)
  const is = (j: number, types: string) => {
    if (j < 0) return false
    const p = board[j]
    return !!p && p.color === by && types.includes(p.type)
  }
  // Pawns attack diagonally forward (from their side)
  const pr = by === 'w' ? r - 1 : r + 1
  if (is(at(f - 1, pr), 'p') || is(at(f + 1, pr), 'p')) return true
  for (const [df, dr] of KNIGHT) if (is(at(f + df, r + dr), 'n')) return true
  for (const [df, dr] of KING) if (is(at(f + df, r + dr), 'k')) return true
  const slide = (dirs: readonly (readonly [number, number])[], types: string) => {
    for (const [df, dr] of dirs) {
      for (let k = 1; k < 8; k++) {
        const j = at(f + df * k, r + dr * k)
        if (j < 0) break
        const p = board[j]
        if (!p) continue
        if (p.color === by && types.includes(p.type)) return true
        break
      }
    }
    return false
  }
  return slide(ROOK, 'rq') || slide(BISHOP, 'bq')
}

function kingIndex(board: (ChessPiece | null)[], color: ChessColor) {
  return board.findIndex((p) => p?.type === 'k' && p.color === color)
}

/** Whether the side to move is in check */
export function isCheck(pos: ChessPosition): boolean {
  const k = kingIndex(pos.board, pos.turn)
  return k >= 0 && attacked(pos.board, k, pos.turn === 'w' ? 'b' : 'w')
}

interface RawMove {
  from: number
  to: number
  promotion?: ChessPromotion
  castle?: 'k' | 'q'
  enPassant?: boolean
}

/** Moves by the rules of movement, ignoring whether they leave the king in check */
function pseudoMoves(pos: ChessPosition, from?: number): RawMove[] {
  const out: RawMove[] = []
  const { board, turn } = pos
  const foe: ChessColor = turn === 'w' ? 'b' : 'w'
  const ep = pos.enPassant ? squareIndex(pos.enPassant) : -1
  for (let i = from ?? 0; i < (from === undefined ? 64 : from + 1); i++) {
    const p = board[i]
    if (!p || p.color !== turn) continue
    const f = fileOf(i)
    const r = rankOf(i)
    const push = (to: number) => {
      if (p.type === 'p' && (rankOf(to) === 7 || rankOf(to) === 0)) {
        for (const promotion of ['q', 'r', 'b', 'n'] as const) out.push({ from: i, to, promotion })
      } else out.push({ from: i, to })
    }
    if (p.type === 'p') {
      const dir = turn === 'w' ? 1 : -1
      const one = at(f, r + dir)
      if (one >= 0 && !board[one]) {
        push(one)
        const two = at(f, r + 2 * dir)
        if ((turn === 'w' ? r === 1 : r === 6) && two >= 0 && !board[two]) out.push({ from: i, to: two })
      }
      for (const df of [-1, 1]) {
        const to = at(f + df, r + dir)
        if (to < 0) continue
        if (board[to]?.color === foe) push(to)
        else if (to === ep) out.push({ from: i, to, enPassant: true })
      }
      continue
    }
    const steps = (dirs: readonly (readonly [number, number])[], slide: boolean) => {
      for (const [df, dr] of dirs) {
        for (let k = 1; k < 8; k++) {
          const to = at(f + df * k, r + dr * k)
          if (to < 0) break
          const q = board[to]
          if (q?.color === turn) break
          out.push({ from: i, to })
          if (q || !slide) break
        }
      }
    }
    if (p.type === 'n') steps(KNIGHT, false)
    else if (p.type === 'b') steps(BISHOP, true)
    else if (p.type === 'r') steps(ROOK, true)
    else if (p.type === 'q') { steps(ROOK, true); steps(BISHOP, true) }
    else if (p.type === 'k') {
      steps(KING, false)
      // Castling: rights kept, the squares between empty, the king not in, through or into check
      const home = turn === 'w' ? 60 : 4
      if (i === home && !attacked(board, home, foe)) {
        const c = pos.castling
        const rook = (j: number) => board[j]?.type === 'r' && board[j]?.color === turn
        if ((turn === 'w' ? c.wK : c.bK) && rook(home + 3) && !board[home + 1] && !board[home + 2]
          && !attacked(board, home + 1, foe) && !attacked(board, home + 2, foe)) out.push({ from: i, to: home + 2, castle: 'k' })
        if ((turn === 'w' ? c.wQ : c.bQ) && rook(home - 4) && !board[home - 1] && !board[home - 2] && !board[home - 3]
          && !attacked(board, home - 1, foe) && !attacked(board, home - 2, foe)) out.push({ from: i, to: home - 2, castle: 'q' })
      }
    }
  }
  return out
}

/** The position after a raw move (no legality check, no SAN) */
function apply(pos: ChessPosition, m: RawMove): ChessPosition {
  const board = pos.board.slice()
  const p = board[m.from]!
  const captured = board[m.to]
  board[m.to] = m.promotion ? { color: p.color, type: m.promotion } : p
  board[m.from] = null
  if (m.enPassant) board[m.to + (p.color === 'w' ? 8 : -8)] = null
  if (m.castle) {
    const rookFrom = m.castle === 'k' ? m.to + 1 : m.to - 2
    const rookTo = m.castle === 'k' ? m.to - 1 : m.to + 1
    board[rookTo] = board[rookFrom]!
    board[rookFrom] = null
  }
  const castling = { ...pos.castling }
  if (p.type === 'k') {
    if (p.color === 'w') { castling.wK = false; castling.wQ = false } else { castling.bK = false; castling.bQ = false }
  }
  // A rook leaving or captured on its corner loses that side's right
  for (const sq of [m.from, m.to]) {
    if (sq === 63) castling.wK = false
    if (sq === 56) castling.wQ = false
    if (sq === 7) castling.bK = false
    if (sq === 0) castling.bQ = false
  }
  const double = p.type === 'p' && Math.abs(m.to - m.from) === 16
  return {
    board,
    turn: pos.turn === 'w' ? 'b' : 'w',
    castling,
    enPassant: double ? squareName((m.from + m.to) / 2) : null,
    halfmove: p.type === 'p' || captured || m.enPassant ? 0 : pos.halfmove + 1,
    fullmove: pos.fullmove + (pos.turn === 'b' ? 1 : 0),
  }
}

function legalRaw(pos: ChessPosition, from?: number): RawMove[] {
  return pseudoMoves(pos, from).filter((m) => {
    const next = apply(pos, m)
    const k = kingIndex(next.board, pos.turn)
    return k >= 0 && !attacked(next.board, k, next.turn)
  })
}

function sanOf(pos: ChessPosition, m: RawMove, all: RawMove[]): string {
  const p = pos.board[m.from]!
  let san: string
  if (m.castle) san = m.castle === 'k' ? 'O-O' : 'O-O-O'
  else {
    const capture = !!pos.board[m.to] || !!m.enPassant
    if (p.type === 'p') {
      san = (capture ? `${FILES[fileOf(m.from)]}x` : '') + squareName(m.to) + (m.promotion ? `=${m.promotion.toUpperCase()}` : '')
    } else {
      // Disambiguate between same pieces that can reach the same square: by file, else rank, else both
      const rivals = all.filter((o) => o.to === m.to && o.from !== m.from && pos.board[o.from]?.type === p.type)
      let dis = ''
      if (rivals.length) {
        const sameFile = rivals.some((o) => fileOf(o.from) === fileOf(m.from))
        const sameRank = rivals.some((o) => rankOf(o.from) === rankOf(m.from))
        if (!sameFile) dis = FILES[fileOf(m.from)]!
        else if (!sameRank) dis = String(rankOf(m.from) + 1)
        else dis = squareName(m.from)
      }
      san = p.type.toUpperCase() + dis + (capture ? 'x' : '') + squareName(m.to)
    }
  }
  const next = apply(pos, m)
  if (isCheck(next)) san += legalRaw(next).length ? '+' : '#'
  return san
}

function toMove(pos: ChessPosition, m: RawMove, all: RawMove[]): ChessMove {
  const p = pos.board[m.from]!
  const cap = m.enPassant ? 'p' : pos.board[m.to]?.type
  return {
    from: squareName(m.from),
    to: squareName(m.to),
    color: p.color,
    piece: p.type,
    ...(cap ? { captured: cap } : {}),
    ...(m.promotion ? { promotion: m.promotion } : {}),
    ...(m.castle ? { castle: m.castle } : {}),
    ...(m.enPassant ? { enPassant: true } : {}),
    san: sanOf(pos, m, all),
  }
}

/** Legal moves for the side to move, or only those of the piece on `from` */
export function legalMoves(pos: ChessPosition, from?: ChessSquare): ChessMove[] {
  const all = legalRaw(pos)
  const fi = from === undefined ? undefined : squareIndex(from)
  return all.filter((m) => fi === undefined || m.from === fi).map((m) => toMove(pos, m, all))
}

/** Finds the legal move a request names (squares, SAN or UCI), or null */
export function findMove(pos: ChessPosition, input: ChessMoveInput): ChessMove | null {
  const moves = legalMoves(pos)
  if (typeof input !== 'string') {
    const cands = moves.filter((m) => m.from === input.from && m.to === input.to)
    return cands.find((m) => (m.promotion ?? null) === (cands[0]?.promotion ? input.promotion ?? 'q' : null)) ?? null
  }
  const s = input.trim()
  const uci = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(s)
  if (uci) return findMove(pos, { from: uci[1]!, to: uci[2]!, promotion: uci[3] as ChessPromotion | undefined })
  const clean = (x: string) => x.replace(/[+#!?]+$/, '').replace(/0/g, 'O').replace(/=?([QRBN])$/, '=$1')
  return moves.find((m) => clean(m.san) === clean(s)) ?? null
}

/** Plays a move. Returns the new position and the move (with its SAN), or null when it isn't legal */
export function makeMove(pos: ChessPosition, input: ChessMoveInput): { position: ChessPosition; move: ChessMove } | null {
  const move = findMove(pos, input)
  if (!move) return null
  const raw: RawMove = {
    from: squareIndex(move.from),
    to: squareIndex(move.to),
    promotion: move.promotion,
    castle: move.castle,
    enPassant: move.enPassant,
  }
  return { position: apply(pos, raw), move }
}

/** Whether neither side can ever mate (K v K, K+minor v K, bishops all on one color) */
export function insufficientMaterial(pos: ChessPosition): boolean {
  const rest: { type: ChessPieceType; i: number }[] = []
  pos.board.forEach((p, i) => { if (p && p.type !== 'k') rest.push({ type: p.type, i }) })
  if (rest.length === 0) return true
  if (rest.length === 1 && (rest[0]!.type === 'n' || rest[0]!.type === 'b')) return true
  if (rest.every((p) => p.type === 'b')) {
    const colors = new Set(rest.map((p) => (fileOf(p.i) + rankOf(p.i)) % 2))
    return colors.size === 1
  }
  return false
}

/** Where the game stands for the side to move */
export function gameStatus(pos: ChessPosition): ChessStatus {
  const moves = legalRaw(pos).length
  const check = isCheck(pos)
  if (!moves) return check ? 'checkmate' : 'stalemate'
  if (pos.halfmove >= 100 || insufficientMaterial(pos)) return 'draw'
  return check ? 'check' : 'playing'
}

export const isCheckmate = (pos: ChessPosition) => gameStatus(pos) === 'checkmate'
export const isStalemate = (pos: ChessPosition) => gameStatus(pos) === 'stalemate'

/** Counts leaf positions `depth` plies deep (perft), for testing the move generator */
export function perft(pos: ChessPosition, depth: number): number {
  if (depth === 0) return 1
  const moves = legalRaw(pos)
  if (depth === 1) return moves.length
  let n = 0
  for (const m of moves) n += perft(apply(pos, m), depth - 1)
  return n
}
