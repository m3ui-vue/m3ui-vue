import { describe, expect, it } from 'vitest'
import {
  parseMath, evaluateMath, compileMath, mathToString, mathToTeX, derivativeMath, simplifyMath, mathVariables,
  integrate, findRoots, MathExprError,
} from '../composables/mathExpr'

const ev = (s: string, scope = {}) => evaluateMath(s, scope)

describe('parseMath / evaluateMath', () => {
  it('follows precedence and associativity', () => {
    expect(ev('1 + 2 * 3')).toBe(7)
    expect(ev('2^3^2')).toBe(512)
    expect(ev('-2^2')).toBe(-4)
    expect(ev('2^-1')).toBe(0.5)
    expect(ev('10 - 4 - 3')).toBe(3)
    expect(ev('12 / 3 / 2')).toBe(2)
  })

  it('reads implicit multiplication', () => {
    expect(ev('2x', { x: 3 })).toBe(6)
    expect(ev('2(x+1)', { x: 3 })).toBe(8)
    expect(ev('(x)(x+1)', { x: 3 })).toBe(12)
    expect(ev('xy', { x: 2, y: 5 })).toBe(10)
    expect(ev('2pi')).toBeCloseTo(2 * Math.PI)
    expect(ev('3x^2', { x: 2 })).toBe(12)
  })

  it('reads functions with or without parentheses', () => {
    expect(ev('sin(pi/2)')).toBeCloseTo(1)
    expect(ev('sin x', { x: Math.PI / 2 })).toBeCloseTo(1)
    expect(ev('sin x cos x', { x: 0.3 })).toBeCloseTo(Math.sin(0.3) * Math.cos(0.3))
    expect(ev('sin^2 x + cos^2 x', { x: 1.2 })).toBeCloseTo(1)
    expect(ev('log(100)')).toBeCloseTo(2)
    expect(ev('log(8, 2)')).toBeCloseTo(3)
    expect(ev('max(1, 5, 3)')).toBe(5)
  })

  it('reads unicode and alternative symbols', () => {
    expect(ev('√(16) + 3² - 2×2 ÷ 4')).toBe(12)
    expect(ev('2π')).toBeCloseTo(2 * Math.PI)
    expect(ev('x⁻¹', { x: 4 })).toBe(0.25)
    expect(ev('2 ** 3')).toBe(8)
    expect(ev('|x - 5|', { x: 2 })).toBe(3)
    expect(ev('|x| + |y|', { x: -2, y: -3 })).toBe(5)
  })

  it('computes factorials and odd roots of negatives', () => {
    expect(ev('5!')).toBe(120)
    expect(ev('3!!')).toBe(720)
    expect(ev('(-8)^(1/3)')).toBeCloseTo(-2)
    expect(ev('cbrt(-27)')).toBeCloseTo(-3)
  })

  it('keeps declared multi-letter variables whole', () => {
    expect(ev('rate * t', { rate: 3, t: 2 })).toBe(6)
    expect(parseMath('x1 + x2', { variables: ['x1', 'x2'] })).toMatchObject({ type: 'op', op: '+' })
  })

  it('reports errors with their position', () => {
    const at = (s: string) => {
      try { parseMath(s); return null } catch (e) { return e instanceof MathExprError ? e.index : 'other' }
    }
    expect(at('2 + ')).toBe(4)
    expect(at('(1 + 2')).toBe(6)
    expect(at('1 + 2)')).toBe(5)
    expect(at('2 # 3')).toBe(2)
    expect(at('')).toBe(0)
    expect(() => ev('q + 1')).toThrow(/Unknown "q"/)
  })
})

describe('compileMath', () => {
  it('compiles to a fast function of its parameters', () => {
    const f = compileMath('a x^2 + b', ['x', 'a', 'b'])
    expect(f(3, 2, 1)).toBe(19)
    expect(f(1, 1, 1)).toBe(2)
  })

  it('takes custom functions', () => {
    const f = compileMath('double(x) + 1', ['x'], { double: (v) => v * 2 })
    expect(f(4)).toBe(9)
  })
})

describe('printing', () => {
  it('prints back with minimal parentheses', () => {
    expect(mathToString('(1 + 2) * x')).toBe('(1 + 2)*x')
    expect(mathToString('a - (b - c)')).toBe('a - (b - c)')
    expect(mathToString('a - (b + c)')).toBe('a - (b + c)')
    expect(mathToString('(-x)^2')).toBe('(-x)^2')
  })

  it('writes TeX', () => {
    expect(mathToTeX('x^2/2')).toBe('\\frac{x^{2}}{2}')
    expect(mathToTeX('sqrt(1 - x^2)')).toBe('\\sqrt{1 - x^{2}}')
    expect(mathToTeX('2 sin x')).toBe('2\\sin x')
    expect(mathToTeX('sin(x)^2')).toBe('\\sin^{2} x')
    expect(mathToTeX('|x| * pi')).toBe('\\left|x\\right|\\pi')
    expect(mathToTeX('2*3')).toBe('2 \\cdot 3')
    expect(mathToTeX('theta + x_max')).toBe('\\theta + x_{\\mathrm{max}}')
  })
})

describe('derivativeMath', () => {
  const check = (expr: string, x: number) => {
    const f = compileMath(expr)
    const df = compileMath(derivativeMath(expr))
    const h = 1e-6
    expect(df(x)).toBeCloseTo((f(x + h) - f(x - h)) / (2 * h), 4)
  }

  it('matches the numeric slope', () => {
    for (const e of ['x^3 - 2x', 'sin(x) * x^2', 'e^(2x)', 'ln(x^2 + 1)', '1/x', 'sqrt(x)', 'x^x', 'tan(x)', 'atan(x)/x', '2^x', 'cos(sin(x))']) check(e, 0.7)
  })

  it('simplifies the result', () => {
    expect(mathToString(derivativeMath('x^2'))).toBe('2*x')
    expect(mathToString(derivativeMath('3x + 5'))).toBe('3')
    expect(mathToString(derivativeMath('sin x'))).toBe('cos(x)')
    expect(mathToString(simplifyMath('0 + 1*x^1'))).toBe('x')
  })
})

describe('numeric helpers', () => {
  it('integrates', () => {
    expect(integrate((x) => x * x, 0, 3)).toBeCloseTo(9)
    expect(integrate(Math.sin, 0, Math.PI)).toBeCloseTo(2)
  })

  it('finds roots and skips poles', () => {
    const r = findRoots((x) => x * x - 2, -3, 3)
    expect(r).toHaveLength(2)
    expect(r[1]).toBeCloseTo(Math.SQRT2)
    expect(findRoots(Math.tan, 1, 2)).toEqual([])
  })

  it('lists variables', () => {
    expect(mathVariables('a x^2 + pi + sin(t)')).toEqual(['a', 'x', 't'])
  })
})
