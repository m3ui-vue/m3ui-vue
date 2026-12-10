import { describe, expect, it } from 'vitest'
import { FormulaError, evaluateFormula, type FormulaContext, type SpreadsheetValue } from '../composables/spreadsheetFormula'

// A1:A4 = 1, 2, blank, "x"; B1:B4 = TRUE, TRUE, blank, TRUE
const grid: SpreadsheetValue[][] = [
  [1, true],
  [2, true],
  [null, null],
  ['x', true],
]
const ctx: FormulaContext = { get: (r, c) => grid[r]?.[c] ?? null, rows: 4, cols: 2 }
const ev = (f: string) => evaluateFormula(f, ctx)

describe('spreadsheet functions behave like Excel / Sheets', () => {
  it('ROUND rounds half away from zero, without float noise', () => {
    expect(ev('ROUND(2.5)')).toBe(3)
    expect(ev('ROUND(-2.5)')).toBe(-3)
    expect(ev('ROUND(2.345, 2)')).toBe(2.35)
    expect(ev('ROUND(1.005, 2)')).toBe(1.01)
    expect(ev('ROUND(-1.005, 2)')).toBe(-1.01)
    expect(ev('ROUND(1234.5, -2)')).toBe(1200)
    expect(ev('ROUND(-0.4)')).toBe(0)
  })

  it('AND / OR skip blank and text cells in a range; nothing left is #VALUE!', () => {
    expect(ev('AND(B1:B4)')).toBe(true)
    expect(ev('OR(A3:A4, FALSE)')).toBe(false)
    expect(ev('AND(A1:A4)')).toBe(true)
    expect(ev('AND(A3:A4)')).toBeInstanceOf(FormulaError)
    // A direct text argument is still an error
    expect(ev('AND("x")')).toBeInstanceOf(FormulaError)
    expect(ev('OR(FALSE, 1)')).toBe(true)
  })
})
