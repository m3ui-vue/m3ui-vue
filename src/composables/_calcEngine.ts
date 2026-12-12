// MCalculator's engine: the expression as a list of key tokens (so ⌫ removes `sin(` whole), how each reads on the
// display, and evaluation through mathExpr with degrees or radians. Kept out of the component to test it plainly.
import { evaluateMath, type MathScope } from './mathExpr'

/** One key's worth of input: what the parser reads, and what the display shows */
export interface CalcToken {
  v: string
  d?: string
}

const DISPLAY: Record<string, string> = {
  '*': '×', '/': '÷', '-': '−', pi: 'π', 'sqrt(': '√(', 'cbrt(': '∛(', '^2': '²', '^3': '³', '^(-1)': '⁻¹',
  'asin(': 'sin⁻¹(', 'acos(': 'cos⁻¹(', 'atan(': 'tan⁻¹(', 'e^(': 'e^(', '10^(': '10^(', Ans: 'Ans',
}

/** The display text of a token list, with the language's decimal separator */
export function displayTokens(tokens: CalcToken[], decimal = '.'): string {
  return tokens.map((t) => t.d ?? (t.v === '.' ? decimal : DISPLAY[t.v] ?? t.v)).join('')
}

/** What the parser reads: `%` is a hundredth, open parentheses are closed */
export function tokensToSource(tokens: CalcToken[]): string {
  let src = tokens.map((t) => (t.v === '%' ? '/100' : t.v)).join('')
  let depth = 0
  for (const ch of src) depth += ch === '(' ? 1 : ch === ')' ? -1 : 0
  if (depth > 0) src += ')'.repeat(depth)
  return src
}

const D = Math.PI / 180
const tiny = (v: number) => (Math.abs(v) < 1e-14 ? 0 : v)

// Trig in degrees, exact at the multiples of 90° (sin 180° is 0, not 1.2e-16; tan 90° has no value)
function degTrig(): MathScope {
  const quarter = (x: number) => {
    const q = (((x / 90) % 4) + 4) % 4
    return Math.abs(q - Math.round(q)) < 1e-12 ? Math.round(q) % 4 : -1
  }
  return {
    sin: (x) => { const q = quarter(x); return q < 0 ? tiny(Math.sin(x * D)) : [0, 1, 0, -1][q]! },
    cos: (x) => { const q = quarter(x); return q < 0 ? tiny(Math.cos(x * D)) : [1, 0, -1, 0][q]! },
    tan: (x) => { const q = quarter(x); return q < 0 ? tiny(Math.tan(x * D)) : q % 2 ? NaN : 0 },
    asin: (x) => Math.asin(x) / D,
    acos: (x) => Math.acos(x) / D,
    atan: (x) => Math.atan(x) / D,
  }
}

const RAD_TRIG: MathScope = {
  sin: (x) => tiny(Math.sin(x)),
  cos: (x) => tiny(Math.cos(x)),
  tan: (x) => (Math.abs(Math.cos(x)) < 1e-15 ? NaN : tiny(Math.tan(x))),
}

/**
 * The value of the tokens, in degrees or radians, with `Ans` as the last answer. NaN when it doesn't parse or has no
 * value (`1/0` is Infinity, which the display shows as an error too)
 */
export function evaluateCalc(tokens: CalcToken[], options: { angle?: 'deg' | 'rad'; ans?: number } = {}): number {
  if (!tokens.length) return NaN
  try {
    const v = evaluateMath(tokensToSource(tokens), { Ans: options.ans ?? 0, ...(options.angle === 'rad' ? RAD_TRIG : degTrig()) })
    return Number.isFinite(v) ? +v.toPrecision(14) : NaN
  } catch {
    return NaN
  }
}

/** A number as a token to keep calculating with (`2.5`, `1e-20`; negatives in parentheses) */
export function numberToken(v: number, display: string): CalcToken {
  const raw = String(v)
  return { v: v < 0 ? `(${raw})` : raw, d: display }
}

const OPS = ['+', '-', '*', '/', '^']
/** Whether a token ends an operand (so a following operator applies to it) */
export const endsOperand = (t?: CalcToken) => !!t && !OPS.includes(t.v) && !t.v.endsWith('(')

/** The tokens after pressing a key, applying the small rules people expect from a calculator */
export function pressToken(tokens: CalcToken[], token: CalcToken): CalcToken[] {
  const last = tokens.at(-1)
  // Two operators in a row: the new one replaces the old (but `×−` makes a negative)
  if (OPS.includes(token.v) && last && OPS.includes(last.v) && !(token.v === '-' && last.v !== '-')) {
    return [...tokens.slice(0, -1), token]
  }
  // Only one decimal point per number
  if (token.v === '.') {
    for (let i = tokens.length - 1; i >= 0; i--) {
      const v = tokens[i]!.v
      if (v === '.') return tokens
      if (!/^\d$/.test(v)) break
    }
    if (!last || !/^\d$/.test(last.v)) return [...tokens, { v: '0' }, token]
  }
  return [...tokens, token]
}
