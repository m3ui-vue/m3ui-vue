import { describe, expect, it } from 'vitest'
import { nextTick, ref } from 'vue'
import { evaluateMath, mathConstants, mathFunctions, numericDerivative } from '../composables/mathExpr'
import { matrixAdd } from '../composables/matrix'
import { useMathExpr } from '../composables/useMathExpr'

const f = mathFunctions

describe('mathFunctions and mathConstants', () => {
  it('integer helpers: gcd, lcm, a modulo that is never negative', () => {
    expect(f.gcd!(12, 18)).toBe(6)
    expect(f.gcd!(12, 18, 8)).toBe(2)
    expect(f.lcm!(4, 6)).toBe(12)
    expect(f.lcm!(2, 3, 4)).toBe(12)
    expect(f.mod!(-1, 3)).toBe(2)
    expect(f.mod!(7, 3)).toBe(1)
  })

  it('factorials, combinations and the gamma function', () => {
    expect(f.fact!(5)).toBe(120)
    expect(f.fact!(0)).toBe(1)
    expect(f.fact!(-1)).toBeNaN()
    expect(f.fact!(171)).toBe(Infinity)
    // 0.5! = Γ(1.5) = √π/2
    expect(f.fact!(0.5)).toBeCloseTo(Math.sqrt(Math.PI) / 2, 10)
    expect(f.gamma!(5)).toBeCloseTo(24, 8)
    // Reflection below 0.5: Γ(0.25)·Γ(0.75) = π√2
    expect(f.gamma!(0.25) * f.gamma!(0.75)).toBeCloseTo(Math.PI * Math.SQRT2, 8)
    expect(f.nCr!(5, 2)).toBe(10)
    expect(f.nPr!(5, 2)).toBe(20)
  })

  it('roots and logarithms', () => {
    expect(f.root!(-8, 3)).toBeCloseTo(-2)
    expect(f.root!(16, 4)).toBeCloseTo(2)
    expect(f.root!(-16, 4)).toBeNaN()
    expect(f.log!(1000)).toBeCloseTo(3)
    expect(f.log!(8, 2)).toBeCloseTo(3)
    expect(f.ln!(Math.E)).toBe(1)
    expect(f.sec!(0)).toBe(1)
    expect(f.cot!(Math.PI / 4)).toBeCloseTo(1)
  })

  it('the parser uses them by name, and the constants under every spelling', () => {
    expect(evaluateMath('gcd(12, 18) + lcm(4, 6)')).toBe(18)
    expect(evaluateMath('nCr(6, 3)')).toBe(20)
    expect(mathConstants.π).toBe(Math.PI)
    expect(mathConstants.tau).toBe(2 * Math.PI)
    expect(mathConstants.φ).toBeCloseTo(1.6180339887)
    expect(mathConstants['∞']).toBe(Infinity)
    expect(evaluateMath('2pi')).toBeCloseTo(mathConstants.tau!)
  })

  it('numericDerivative: the slope by central difference, relative step for large x', () => {
    expect(numericDerivative((x) => x * x, 3)).toBeCloseTo(6, 6)
    expect(numericDerivative(Math.sin, 0)).toBeCloseTo(1, 8)
    expect(numericDerivative((x) => x * x, 1e6)).toBeCloseTo(2e6, 0)
    expect(numericDerivative(Math.abs, 0)).toBe(0)
  })
})

describe('matrixAdd', () => {
  it('adds, subtracts with a factor, and treats missing entries of b as 0', () => {
    const a = [[1, 2], [3, 4]]
    expect(matrixAdd(a, [[10, 20], [30, 40]])).toEqual([[11, 22], [33, 44]])
    expect(matrixAdd(a, a, -1)).toEqual([[0, 0], [0, 0]])
    expect(matrixAdd(a, [[1]])).toEqual([[2, 2], [3, 4]])
    // a is left alone
    expect(a).toEqual([[1, 2], [3, 4]])
  })
})

describe('useMathExpr', () => {
  it('parses as the source changes: tree, TeX, variables, value', async () => {
    const src = ref('x^2 + 1')
    const m = useMathExpr(src)
    expect(m.error.value).toBeNull()
    expect(m.node.value).not.toBeNull()
    expect(m.variables.value).toEqual(['x'])
    expect(m.tex.value).toContain('x^{2}')
    expect(m.evaluate({ x: 3 })).toBe(10)
    expect(m.compile()(2)).toBe(5)
    expect(m.derivative()).not.toBeNull()
    src.value = 'sin(y)'
    await nextTick()
    expect(m.variables.value).toEqual(['y'])
    expect(m.evaluate({ y: 0 })).toBe(0)
  })

  it('never throws: an incomplete expression gives an error with its position and NaN', () => {
    const src = ref('2 * (x + ')
    const m = useMathExpr(src)
    expect(m.node.value).toBeNull()
    expect(m.error.value).not.toBeNull()
    expect(m.error.value!.index).toBeGreaterThan(0)
    expect(m.tex.value).toBe('')
    expect(m.variables.value).toEqual([])
    expect(m.evaluate({ x: 1 })).toBeNaN()
    expect(m.compile()(1)).toBeNaN()
    expect(m.derivative()).toBeNull()
  })

  it('an empty source is neither a tree nor an error; a missing variable evaluates to NaN', () => {
    const m = useMathExpr(ref('   '))
    expect(m.node.value).toBeNull()
    expect(m.error.value).toBeNull()
    expect(useMathExpr('x + y').evaluate({ x: 1 })).toBeNaN()
  })

  it('options keep a multi-letter variable whole', () => {
    expect(useMathExpr('rate * 2').variables.value).toEqual(['r', 'a', 't']) // e is the constant
    expect(useMathExpr('rate * 2', { variables: ['rate'] }).variables.value).toEqual(['rate'])
  })
})
