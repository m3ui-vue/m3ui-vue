// Internal: complex arithmetic and a complex evaluator for MathNode trees (parseMath), for MComplexPlane. `z` is the
// variable, `i` the imaginary unit; scope names are real numbers.
import { parseMath, mathConstants, MathExprError, type MathNode } from './mathExpr'

export type Complex = [number, number]

export const cAdd = (a: Complex, b: Complex): Complex => [a[0] + b[0], a[1] + b[1]]
export const cSub = (a: Complex, b: Complex): Complex => [a[0] - b[0], a[1] - b[1]]
export const cMul = (a: Complex, b: Complex): Complex => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]]
export function cDiv(a: Complex, b: Complex): Complex {
  const d = b[0] * b[0] + b[1] * b[1]
  return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]
}
export const cAbs = (a: Complex) => Math.hypot(a[0], a[1])
export const cArg = (a: Complex) => Math.atan2(a[1], a[0])
export const cConj = (a: Complex): Complex => [a[0], -a[1]]
export const cExp = (a: Complex): Complex => { const r = Math.exp(a[0]); return [r * Math.cos(a[1]), r * Math.sin(a[1])] }
export const cLog = (a: Complex): Complex => [Math.log(cAbs(a)), cArg(a)]
export function cPow(a: Complex, b: Complex): Complex {
  // Whole powers by multiplication: exact for z^2, and fine at z = 0
  if (b[1] === 0 && Number.isInteger(b[0]) && Math.abs(b[0]) <= 64) {
    let r: Complex = [1, 0]
    for (let k = 0; k < Math.abs(b[0]); k++) r = cMul(r, a)
    return b[0] < 0 ? cDiv([1, 0], r) : r
  }
  if (a[0] === 0 && a[1] === 0) return b[0] > 0 ? [0, 0] : [NaN, NaN]
  return cExp(cMul(b, cLog(a)))
}
const cSin = (a: Complex): Complex => [Math.sin(a[0]) * Math.cosh(a[1]), Math.cos(a[0]) * Math.sinh(a[1])]
const cCos = (a: Complex): Complex => [Math.cos(a[0]) * Math.cosh(a[1]), -Math.sin(a[0]) * Math.sinh(a[1])]
const cSinh = (a: Complex): Complex => [Math.sinh(a[0]) * Math.cos(a[1]), Math.cosh(a[0]) * Math.sin(a[1])]
const cCosh = (a: Complex): Complex => [Math.cosh(a[0]) * Math.cos(a[1]), Math.sinh(a[0]) * Math.sin(a[1])]
const cSqrt = (a: Complex): Complex => { const r = Math.sqrt(cAbs(a)), t = cArg(a) / 2; return [r * Math.cos(t), r * Math.sin(t)] }

const FUNCS: Record<string, (a: Complex) => Complex> = {
  sin: cSin, cos: cCos, tan: (a) => cDiv(cSin(a), cCos(a)),
  sinh: cSinh, cosh: cCosh, tanh: (a) => cDiv(cSinh(a), cCosh(a)),
  exp: cExp, ln: cLog, log: cLog, sqrt: cSqrt,
  abs: (a) => [cAbs(a), 0], arg: (a) => [cArg(a), 0], conj: cConj,
  re: (a) => [a[0], 0], im: (a) => [a[1], 0], Re: (a) => [a[0], 0], Im: (a) => [a[1], 0],
}

export const COMPLEX_FUNCTIONS = Object.keys(FUNCS)

/** Compiles an expression in z (and real scope names) to a function of a complex number */
export function compileComplex(src: string | MathNode, scope: Record<string, number> = {}): (z: Complex) => Complex {
  const node = typeof src === 'string' ? parseMath(src, { variables: ['z', 'i', ...Object.keys(scope)], functions: COMPLEX_FUNCTIONS }) : src
  type Fn = (z: Complex) => Complex
  const build = (n: MathNode): Fn => {
    switch (n.type) {
      case 'num': { const c: Complex = [n.value, 0]; return () => c }
      case 'sym': {
        if (n.name === 'z') return (z) => z
        if (n.name === 'i') return () => [0, 1]
        if (n.name in scope) { const v: Complex = [scope[n.name]!, 0]; return () => v }
        if (n.name in mathConstants) { const v: Complex = [mathConstants[n.name]!, 0]; return () => v }
        throw new MathExprError(`Unknown name "${n.name}"`, 0)
      }
      case 'neg': { const a = build(n.arg); return (z) => { const v = a(z); return [-v[0], -v[1]] } }
      case 'op': {
        const a = build(n.args[0]), b = build(n.args[1])
        const f = n.op === '+' ? cAdd : n.op === '-' ? cSub : n.op === '*' ? cMul : n.op === '/' ? cDiv : cPow
        return (z) => f(a(z), b(z))
      }
      case 'call': {
        const f = FUNCS[n.name]
        if (!f || n.args.length !== 1) throw new MathExprError(`"${n.name}" isn't a complex function`, 0)
        const a = build(n.args[0]!)
        return (z) => f(a(z))
      }
      default:
        throw new MathExprError('Not defined for complex numbers', 0)
    }
  }
  return build(node)
}

/** HSL (h in turns, s and l 0..1) to RGB 0..255 */
export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + h * 12) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))
  return [f(0) * 255, f(8) * 255, f(4) * 255]
}

/**
 * Domain coloring of w = f(z): hue from arg w (red at positive reals), lightness from |w| (black at zeros, white at
 * poles), with a soft band at every doubling of |w| so magnitude reads as contour lines
 */
export function domainColor(w: Complex): [number, number, number] {
  const r = cAbs(w)
  if (!Number.isFinite(r)) return Number.isNaN(r) ? [128, 128, 128] : [255, 255, 255]
  const h = ((cArg(w) / (2 * Math.PI)) % 1 + 1) % 1
  const base = (2 / Math.PI) * Math.atan(Math.sqrt(r))
  const band = r > 0 ? ((Math.log2(r) % 1) + 1) % 1 : 0
  const l = (0.1 + 0.8 * base) * (0.86 + 0.14 * band)
  return hslToRgb(h, 0.8, l)
}

/** a + bi, or r∠θ, with `digits` decimals at most */
export function formatComplex(z: Complex, form: 'cartesian' | 'polar' = 'cartesian', digits = 2): string {
  const f = (v: number) => {
    const s = (Math.abs(v) < 0.5 * 10 ** -digits ? 0 : v).toFixed(digits).replace(/\.?0+$/, '')
    return s.replace('-', '−')
  }
  if (!Number.isFinite(z[0]) || !Number.isFinite(z[1])) return '—'
  if (form === 'polar') {
    const deg = (cArg(z) * 180) / Math.PI
    return `${f(cAbs(z))}∠${f(deg)}°`
  }
  const [a, b] = z
  const bs = f(Math.abs(b))
  const im = bs === '1' ? 'i' : `${bs}i`
  if (f(b) === '0') return f(a)
  if (f(a) === '0') return b < 0 ? `−${im}` : im
  return `${f(a)} ${b < 0 ? '−' : '+'} ${im}`
}
