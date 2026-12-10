import { describe, expect, it } from 'vitest'
import { FormulaError, evaluateFormula, spreadsheetFunctions, type FormulaContext, type SpreadsheetValue } from '../composables/spreadsheetFormula'

// A1:A4 = 1, 2, blank, "x"; B1:B4 = TRUE, TRUE, blank, TRUE
const grid: SpreadsheetValue[][] = [
  [1, true],
  [2, true],
  [null, null],
  ['x', true],
]
const ctx: FormulaContext = { get: (r, c) => grid[r]?.[c] ?? null, rows: 4, cols: 2 }
const ev = (f: string) => evaluateFormula(f, ctx)
const err = (f: string) => {
  const v = ev(f)
  return v instanceof FormulaError ? v.code ?? String(v) : v
}

describe('spreadsheetFunctions', () => {
  it('is the table formulas call, and can be called directly', () => {
    expect(Object.keys(spreadsheetFunctions)).toContain('SUMIF')
    expect(spreadsheetFunctions.SUM!([1, [2, 3, 'a', null]])).toBe(6)
  })

  it('aggregates skip text and blanks in ranges', () => {
    expect(ev('SUM(A1:A4)')).toBe(3)
    expect(ev('AVERAGE(A1:A4)')).toBe(1.5)
    expect(ev('PRODUCT(A1:A4, 5)')).toBe(10)
    expect(ev('MIN(A3:A4)')).toBe(0)
    expect(ev('COUNT(A1:A4)')).toBe(2)
    expect(ev('COUNTA(A1:A4)')).toBe(3)
    expect(ev('COUNTBLANK(A1:A4)')).toBe(1)
    expect(err('AVERAGE(A3:A4)')).toEqual(err('1/0'))
  })

  it('INT floors, ABS', () => {
    expect(ev('INT(-1.5)')).toBe(-2)
    expect(ev('ABS(-3)')).toBe(3)
    expect(ev('ROUND(2.4)')).toBe(2)
    expect(ev('ROUND(2/3, 2)')).toBe(0.67)
  })

  it('MOD takes the sign of the divisor; SQRT of a negative is #VALUE!', () => {
    expect(ev('MOD(-1, 3)')).toBe(2)
    expect(ev('MOD(1, -3)')).toBe(-2)
    expect(ev('MOD(1, 0)')).toBeInstanceOf(FormulaError)
    expect(ev('SQRT(-4)')).toBeInstanceOf(FormulaError)
    expect(ev('POWER(2, 10)')).toBe(1024)
  })

  it('text functions', () => {
    expect(ev('TRIM("  a   b  ")')).toBe('a b')
    expect(ev('LEFT("hello")')).toBe('h')
    expect(ev('LEFT("hello", 3)')).toBe('hel')
    expect(ev('RIGHT("hello", 2)')).toBe('lo')
    expect(ev('RIGHT("hello", 0)')).toBe('')
    expect(ev('UPPER("abc") & LOWER("DEF")')).toBe('ABCdef')
    expect(ev('CONCATENATE(A1:A4)')).toBe('12x')
    expect(ev('LEN(1/4)')).toBe(4)
  })

  it('IF without an else, IFERROR passing a value through', () => {
    expect(ev('IF(FALSE, 1)')).toBe(false)
    expect(ev('IF(TRUE)')).toBe(true)
    expect(ev('IF("true", 1, 2)')).toBe(1)
    expect(ev('IF("maybe", 1, 2)')).toBeInstanceOf(FormulaError)
    expect(ev('IFERROR(5, 0)')).toBe(5)
    expect(ev('IFERROR(NOPE(), 0)')).toBe(0)
  })

  it('AND / OR with plain values', () => {
    expect(ev('AND(TRUE, 0)')).toBe(false)
    expect(ev('OR(FALSE, 1)')).toBe(true)
  })

  it('a range used as a single value is #VALUE! unless it is one cell', () => {
    expect(ev('A1:A1')).toBe(1)
    expect(ev('A1:A2')).toBeInstanceOf(FormulaError)
  })

  it('SUMIF sums another range where the condition holds', () => {
    expect(ev('SUMIF(B1:B4, TRUE, A1:A4)')).toBe(3)
    expect(ev('COUNTIF(A1:A4, "x")')).toBe(1)
  })

  it('custom functions in the context win over built-ins', () => {
    expect(evaluateFormula('SUM(1, 2)', { ...ctx, functions: { SUM: () => 42 } })).toBe(42)
  })
})
