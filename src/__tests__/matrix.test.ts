import { describe, expect, it } from 'vitest'
import {
  matrixDeterminant, matrixInverse, matrixInverseSteps, matrixRref, matrixRank, matrixMultiply, matrixTranspose,
  matrixIdentity, toFraction, formatMatrixValue, matrixToTeX,
} from '../composables/matrix'

describe('matrix', () => {
  it('computes determinants exactly', () => {
    expect(matrixDeterminant([[1, 2], [3, 4]])).toBe(-2)
    expect(matrixDeterminant([[2, 0, 1], [1, 3, 2], [1, 1, 2]])).toBe(6)
    expect(matrixDeterminant([[1, 2], [2, 4]])).toBe(0)
    expect(matrixDeterminant([[0, 1], [1, 0]])).toBe(-1)
    expect(matrixDeterminant([[1 / 3, 1], [1, 1]])).toBeCloseTo(-2 / 3, 12)
    expect(matrixDeterminant([[Math.SQRT2, 1], [1, Math.SQRT2]])).toBeCloseTo(1)
  })

  it('inverts, and multiplying back gives the identity', () => {
    const a = [[4, 7], [2, 6]]
    const inv = matrixInverse(a)!
    expect(formatMatrixValue(inv[0]![0]!)).toBe('3/5')
    const id = matrixMultiply(a, inv)
    id.forEach((r, i) => r.forEach((x, j) => expect(x).toBeCloseTo(i === j ? 1 : 0)))
    expect(matrixInverse([[1, 2], [2, 4]])).toBeNull()
  })

  it('records the row operations', () => {
    const { steps, exact } = matrixInverseSteps([[2, 1], [1, 1]])
    expect(exact).toBe(true)
    expect(steps.map((s) => s.text)).toEqual(['R1 ← 1/2·R1', 'R2 ← R2 − R1', 'R2 ← 2·R2', 'R1 ← R1 − 1/2·R2'])
    expect(steps.at(-1)!.matrix).toEqual([[1, 0, 1, -1], [0, 1, -1, 2]])
  })

  it('swaps a zero pivot away', () => {
    const r = matrixRref([[0, 1], [1, 0]])
    expect(r.steps[0]!.text).toBe('R1 ↔ R2')
    expect(r.matrix).toEqual([[1, 0], [0, 1]])
  })

  it('finds rank and pivots', () => {
    const r = matrixRref([[1, 2, 3], [2, 4, 6], [1, 0, 1]])
    expect(r.rank).toBe(2)
    expect(r.pivots).toEqual([0, 1])
    expect(matrixRank([[0, 0], [0, 0]])).toBe(0)
  })

  it('transposes and builds identities', () => {
    expect(matrixTranspose([[1, 2, 3]])).toEqual([[1], [2], [3]])
    expect(matrixIdentity(2)).toEqual([[1, 0], [0, 1]])
  })

  it('formats fractions', () => {
    expect(toFraction(0.75)).toEqual([3, 4])
    expect(toFraction(Math.SQRT2)).toBeNull()
    expect(formatMatrixValue(-1 / 3)).toBe('-1/3')
    expect(formatMatrixValue(Math.PI)).toBe('3.14159')
    expect(matrixToTeX([[0.5, 1]])).toBe('\\begin{bmatrix}\\tfrac{1}{2} & 1\\end{bmatrix}')
  })
})
