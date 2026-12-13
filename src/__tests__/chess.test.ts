import { describe, it, expect } from 'vitest'
import {
  START_FEN, parseFen, toFen, legalMoves, makeMove, gameStatus, perft, isValidFen, isCheck, findMove, squareColor,
} from '../composables/chess'

const play = (fen: string, ...moves: string[]) => {
  let pos = parseFen(fen)
  const sans: string[] = []
  for (const m of moves) {
    const r = makeMove(pos, m)
    if (!r) throw new Error(`illegal ${m} in ${toFen(pos)}`)
    pos = r.position
    sans.push(r.move.san)
  }
  return { pos, sans }
}

describe('chess engine', () => {
  it('round-trips FEN', () => {
    expect(toFen(parseFen(START_FEN))).toBe(START_FEN)
    const kiwi = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1'
    expect(toFen(parseFen(kiwi))).toBe(kiwi)
    expect(isValidFen('8/8/8/8/8/8/8/8 w - - 0 1')).toBe(false)
    expect(isValidFen('nonsense')).toBe(false)
    expect(squareColor('a1')).toBe('dark')
    expect(squareColor('h1')).toBe('light')
  })

  it('matches perft counts (start, Kiwipete, positions 3 and 4)', () => {
    expect(perft(parseFen(START_FEN), 1)).toBe(20)
    expect(perft(parseFen(START_FEN), 2)).toBe(400)
    expect(perft(parseFen(START_FEN), 3)).toBe(8902)
    const kiwi = parseFen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1')
    expect(perft(kiwi, 1)).toBe(48)
    expect(perft(kiwi, 2)).toBe(2039)
    const p3 = parseFen('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1')
    expect(perft(p3, 3)).toBe(2812)
    const p4 = parseFen('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1')
    expect(perft(p4, 2)).toBe(264)
  })

  it('writes SAN with disambiguation, captures, check and mate', () => {
    const { pos, sans } = play(START_FEN, 'f3', 'e5', 'g4', 'Qh4')
    expect(sans).toEqual(['f3', 'e5', 'g4', 'Qh4#'])
    expect(gameStatus(pos)).toBe('checkmate')
    const twoKnights = parseFen('4k3/8/8/8/8/8/8/N1N1K3 w - - 0 1')
    expect(legalMoves(twoKnights, 'a1').map((m) => m.san)).toContain('Nab3')
    const rooks = parseFen('4k3/8/8/R7/8/8/8/R3K3 w - - 0 1')
    expect(legalMoves(rooks, 'a1').map((m) => m.san)).toContain('R1a3')
  })

  it('castles both ways, and not through check', () => {
    const fen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'
    const short = makeMove(parseFen(fen), 'O-O')!
    expect(short.move.castle).toBe('k')
    expect(toFen(short.position)).toBe('r3k2r/8/8/8/8/8/8/R4RK1 b kq - 1 1')
    const long = makeMove(parseFen(fen), { from: 'e1', to: 'c1' })!
    expect(long.move.san).toBe('O-O-O')
    expect(toFen(long.position).split(' ')[0]).toBe('r3k2r/8/8/8/8/8/8/2KR3R')
    // A black rook on f8 covers f1: no short castling
    const blocked = parseFen('5r1k/8/8/8/8/8/8/R3K2R w KQ - 0 1')
    expect(findMove(blocked, 'O-O')).toBeNull()
    expect(findMove(blocked, 'O-O-O')).not.toBeNull()
    // Moving the rook loses the right
    const { pos } = play(fen, 'Rh2', 'Rh7', 'Rh1', 'Rh8')
    expect(toFen(pos).split(' ')[2]).toBe('Qq')
  })

  it('takes en passant only right after the double step', () => {
    const { pos } = play(START_FEN, 'e4', 'a6', 'e5', 'd5')
    expect(pos.enPassant).toBe('d6')
    const ep = makeMove(pos, 'exd6')!
    expect(ep.move.enPassant).toBe(true)
    expect(ep.move.captured).toBe('p')
    expect(ep.position.board.filter(Boolean)).toHaveLength(31)
    const late = play(START_FEN, 'e4', 'd5', 'e5', 'a6', 'h3', 'f5', 'h4', 'h6').pos
    expect(findMove(late, 'exd6')).toBeNull()
    expect(findMove(parseFen(toFen(late)), 'exf6')).toBeNull()
  })

  it('promotes, to a queen by default', () => {
    const pos = parseFen('7k/P7/8/8/8/8/8/K7 w - - 0 1')
    expect(legalMoves(pos, 'a7').map((m) => m.san)).toEqual(['a8=Q+', 'a8=R+', 'a8=B', 'a8=N'])
    expect(makeMove(pos, { from: 'a7', to: 'a8' })!.move.promotion).toBe('q')
    expect(makeMove(pos, 'a7a8n')!.move.san).toBe('a8=N')
    expect(makeMove(pos, 'a8=R')!.position.board[0]).toEqual({ color: 'w', type: 'r' })
  })

  it('respects pins and check', () => {
    // The e2 knight is pinned by the rook on e8
    const pinned = parseFen('4r1k1/8/8/8/8/8/4N3/4K3 w - - 0 1')
    expect(legalMoves(pinned, 'e2')).toHaveLength(0)
    const checked = parseFen('4k3/8/8/8/8/8/3q4/4K3 w - - 0 1')
    expect(isCheck(checked)).toBe(true)
    expect(legalMoves(checked).map((m) => m.san).sort()).toEqual(['Kf1', 'Kxd2'])
  })

  it('tells stalemate and draws', () => {
    expect(gameStatus(parseFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'))).toBe('stalemate')
    expect(gameStatus(parseFen('8/8/4k3/8/8/3NK3/8/8 w - - 0 1'))).toBe('draw')
    expect(gameStatus(parseFen('4k3/8/8/8/8/8/4P3/4K3 w - - 100 80'))).toBe('draw')
    expect(gameStatus(parseFen(START_FEN))).toBe('playing')
  })
})
