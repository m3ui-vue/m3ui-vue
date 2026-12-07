// Matrix arithmetic for MMatrix (the /math entry). Row reduction runs on exact fractions (BigInt) whenever every
// entry is a fraction with a reasonable denominator (integers, 0.25, 1/3 typed in), so the steps read `R₂ ← R₂ − ⅓R₁`
// instead of 0.333333; with an irrational entry (√2) it runs on plain floats instead.

export type Matrix = number[][]

/** One row operation of a reduction, with the matrix right after it */
export interface MatrixStep {
  kind: 'swap' | 'scale' | 'add'
  /** The row changed (0-based) */
  target: number
  /** The other row: swapped with, or added from */
  source?: number
  /** The factor, as text (`-3/4`) */
  factor?: string
  /** The factor as a number */
  factorValue?: number
  /** The operation as text: `R2 ↔ R3`, `R1 ← 1/2·R1`, `R3 ← R3 − 2·R1` (rows counted from 1) */
  text: string
  /** The matrix after this step, as numbers */
  matrix: Matrix
}

export interface RrefResult {
  /** The reduced row echelon form */
  matrix: Matrix
  /** Each row operation, in order */
  steps: MatrixStep[]
  /** The pivot columns, one per nonzero row */
  pivots: number[]
  rank: number
  /** Whether the arithmetic was exact (fractions) rather than floating point */
  exact: boolean
}

// ─── Fractions ──────────────────────────────────────────────────────────────────────────────────────────────────

class Frac {
  constructor(readonly n: bigint, readonly d: bigint = 1n) {}
  static make(n: bigint, d: bigint): Frac {
    if (d < 0n) { n = -n; d = -d }
    const g = bgcd(n < 0n ? -n : n, d)
    return g > 1n ? new Frac(n / g, d / g) : new Frac(n, d)
  }
  add(o: Frac) { return Frac.make(this.n * o.d + o.n * this.d, this.d * o.d) }
  sub(o: Frac) { return Frac.make(this.n * o.d - o.n * this.d, this.d * o.d) }
  mul(o: Frac) { return Frac.make(this.n * o.n, this.d * o.d) }
  div(o: Frac) { return Frac.make(this.n * o.d, this.d * o.n) }
  neg() { return new Frac(-this.n, this.d) }
  isZero() { return this.n === 0n }
  toNumber() { return Number(this.n) / Number(this.d) }
  toString() { return this.d === 1n ? String(this.n) : `${this.n}/${this.d}` }
}

const bgcd = (a: bigint, b: bigint): bigint => { while (b) [a, b] = [b, a % b]; return a || 1n }

/**
 * The fraction closest to `x` with a denominator up to `maxDenominator`, as `[numerator, denominator]`, or null
 * when none is within `tolerance` (an irrational like √2)
 */
export function toFraction(x: number, maxDenominator = 10000, tolerance = 1e-9): [number, number] | null {
  if (!Number.isFinite(x)) return null
  if (Number.isInteger(x)) return [x, 1]
  const sign = Math.sign(x)
  let v = Math.abs(x)
  let h0 = 0, h1 = 1, k0 = 1, k1 = 0
  for (let i = 0; i < 40; i++) {
    const a = Math.floor(v)
    const h2 = a * h1 + h0, k2 = a * k1 + k0
    if (k2 > maxDenominator) break
    h0 = h1; h1 = h2; k0 = k1; k1 = k2
    if (Math.abs(h1 / k1 - Math.abs(x)) <= tolerance * Math.max(1, Math.abs(x))) return [sign * h1, k1]
    const frac = v - a
    if (frac < 1e-15) break
    v = 1 / frac
  }
  return null
}

/**
 * A number as text: a fraction when it is one (`-3/4`), else up to `digits` significant digits. `fractions: false`
 * always gives decimals
 */
export function formatMatrixValue(x: number, options: { fractions?: boolean; digits?: number } = {}): string {
  const { fractions = true, digits = 6 } = options
  if (Object.is(x, -0) || Math.abs(x) < 1e-12) return '0'
  if (fractions) {
    const f = toFraction(x)
    if (f) return f[1] === 1 ? String(f[0]) : `${f[0]}/${f[1]}`
  }
  return String(+x.toPrecision(digits))
}

// ─── Fields: exact fractions or floats, same algorithm ──────────────────────────────────────────────────────────

interface Field<T> {
  from(x: number): T
  add(a: T, b: T): T
  sub(a: T, b: T): T
  mul(a: T, b: T): T
  div(a: T, b: T): T
  isZero(a: T): boolean
  abs(a: T): number
  num(a: T): number
  text(a: T): string
  exact: boolean
}

const fracField: Field<Frac> = {
  from: (x) => { const f = toFraction(x, 1_000_000, 1e-12)!; return Frac.make(BigInt(f[0]), BigInt(f[1])) },
  add: (a, b) => a.add(b), sub: (a, b) => a.sub(b), mul: (a, b) => a.mul(b), div: (a, b) => a.div(b),
  isZero: (a) => a.isZero(), abs: (a) => Math.abs(a.toNumber()), num: (a) => a.toNumber(), text: (a) => a.toString(),
  exact: true,
}

const EPS = 1e-10
const floatField: Field<number> = {
  from: (x) => x,
  add: (a, b) => a + b, sub: (a, b) => a - b, mul: (a, b) => a * b, div: (a, b) => a / b,
  isZero: (a) => Math.abs(a) < EPS, abs: Math.abs, num: (a) => (Math.abs(a) < EPS ? 0 : a), text: (a) => formatMatrixValue(a, { fractions: false }),
  exact: false,
}

const canBeExact = (m: Matrix) => m.every((r) => r.every((x) => toFraction(x, 1_000_000, 1e-12) !== null))
const fieldFor = (m: Matrix): Field<any> => (canBeExact(m) ? fracField : floatField)

function rrefIn<T>(F: Field<T>, input: Matrix, columns = input[0]?.length ?? 0, recordSteps = true) {
  const rows = input.length
  const m: T[][] = input.map((r) => r.map((x) => F.from(x)))
  const steps: MatrixStep[] = []
  const pivots: number[] = []
  const snapshot = () => m.map((r) => r.map((x) => F.num(x)))
  let sign = 1
  const record = (s: Omit<MatrixStep, 'matrix'>) => { if (recordSteps) steps.push({ ...s, matrix: snapshot() }) }
  let r = 0
  for (let c = 0; c < columns && r < rows; c++) {
    // Exact: the first nonzero row (fewer swaps, nicer steps); floats: the largest (partial pivoting)
    let p = -1
    for (let i = r; i < rows; i++) {
      if (F.isZero(m[i]![c]!)) continue
      if (p < 0 || (!F.exact && F.abs(m[i]![c]!) > F.abs(m[p]![c]!))) p = i
      if (F.exact) break
    }
    if (p < 0) continue
    if (p !== r) {
      [m[p], m[r]] = [m[r]!, m[p]!]
      sign = -sign
      record({ kind: 'swap', target: r, source: p, text: `R${r + 1} ↔ R${p + 1}` })
    }
    const pv = m[r]![c]!
    if (F.exact ? F.text(pv) !== '1' : Math.abs(F.num(pv) - 1) > EPS) {
      const inv = F.div(F.from(1), pv)
      m[r] = m[r]!.map((x) => F.mul(x, inv))
      m[r]![c] = F.from(1)
      record({ kind: 'scale', target: r, factor: F.text(inv), factorValue: F.num(inv), text: `R${r + 1} ← ${F.text(inv)}·R${r + 1}` })
    }
    for (let i = 0; i < rows; i++) {
      if (i === r || F.isZero(m[i]![c]!)) continue
      const k = m[i]![c]!
      m[i] = m[i]!.map((x, j) => F.sub(x, F.mul(k, m[r]![j]!)))
      m[i]![c] = F.from(0)
      const kn = F.num(k)
      const kt = F.text(kn < 0 ? F.sub(F.from(0), k) : k)
      record({ kind: 'add', target: i, source: r, factor: F.text(F.sub(F.from(0), k)), factorValue: -kn, text: `R${i + 1} ← R${i + 1} ${kn < 0 ? '+' : '−'} ${kt === '1' ? '' : `${kt}·`}R${r + 1}` })
    }
    pivots.push(c)
    r++
  }
  return { m, steps, pivots, sign, snapshot }
}

/** The reduced row echelon form, with every row operation (Gauss–Jordan) */
export function matrixRref(m: Matrix): RrefResult {
  const F = fieldFor(m)
  const { steps, pivots, snapshot } = rrefIn(F, m)
  return { matrix: snapshot(), steps, pivots, rank: pivots.length, exact: F.exact }
}

/** The rank: how many independent rows */
export function matrixRank(m: Matrix): number {
  return rrefIn(fieldFor(m), m, undefined, false).pivots.length
}

/** The determinant of a square matrix (exact when its entries are fractions) */
export function matrixDeterminant(m: Matrix): number {
  const n = m.length
  if (!n || m.some((r) => r.length !== n)) throw new Error('The determinant needs a square matrix')
  const F = fieldFor(m)
  // Elimination to upper triangular, keeping the scale out: det = sign · product of the pivots
  const a = m.map((r) => r.map((x) => F.from(x)))
  let det = F.from(1)
  for (let c = 0; c < n; c++) {
    let p = -1
    for (let i = c; i < n; i++) if (!F.isZero(a[i]![c]!) && (p < 0 || (!F.exact && F.abs(a[i]![c]!) > F.abs(a[p]![c]!)))) { p = i; if (F.exact) break }
    if (p < 0) return 0
    if (p !== c) { [a[p], a[c]] = [a[c]!, a[p]!]; det = F.sub(F.from(0), det) }
    det = F.mul(det, a[c]![c]!)
    for (let i = c + 1; i < n; i++) {
      const k = F.div(a[i]![c]!, a[c]![c]!)
      if (F.isZero(k)) continue
      a[i] = a[i]!.map((x, j) => F.sub(x, F.mul(k, a[c]![j]!)))
    }
  }
  return F.num(det)
}

/** The inverse with the row operations that found it (reducing `[A | I]`), or null when the matrix is singular */
export function matrixInverseSteps(m: Matrix): { inverse: Matrix | null; steps: MatrixStep[]; exact: boolean } {
  const n = m.length
  if (!n || m.some((r) => r.length !== n)) throw new Error('The inverse needs a square matrix')
  const augmented = m.map((r, i) => [...r, ...r.map((_, j) => (i === j ? 1 : 0))])
  const F = fieldFor(m)
  const { steps, pivots, snapshot } = rrefIn(F, augmented, n)
  if (pivots.length < n) return { inverse: null, steps, exact: F.exact }
  return { inverse: snapshot().map((r) => r.slice(n)), steps, exact: F.exact }
}

/** The inverse, or null when the matrix is singular */
export function matrixInverse(m: Matrix): Matrix | null {
  return matrixInverseSteps(m).inverse
}

export function matrixTranspose(m: Matrix): Matrix {
  return (m[0] ?? []).map((_, j) => m.map((r) => r[j]!))
}

export function matrixMultiply(a: Matrix, b: Matrix): Matrix {
  if ((a[0]?.length ?? 0) !== b.length) throw new Error('Columns of the first must match rows of the second')
  return a.map((r) => (b[0] ?? []).map((_, j) => r.reduce((s, x, k) => s + x * b[k]![j]!, 0)))
}

export function matrixAdd(a: Matrix, b: Matrix, factor = 1): Matrix {
  return a.map((r, i) => r.map((x, j) => x + factor * (b[i]?.[j] ?? 0)))
}

/** The `n`×`n` identity */
export function matrixIdentity(n: number): Matrix {
  return Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)))
}

/** A matrix as TeX (`bmatrix` by default), its entries as fractions where they are */
export function matrixToTeX(m: Matrix, options: { brackets?: 'square' | 'round' | 'bar' | 'none'; fractions?: boolean } = {}): string {
  const env = { square: 'bmatrix', round: 'pmatrix', bar: 'vmatrix', none: 'matrix' }[options.brackets ?? 'square']
  const cell = (x: number) => {
    const s = formatMatrixValue(x, { fractions: options.fractions ?? true })
    const f = /^(-?)(\d+)\/(\d+)$/.exec(s)
    return f ? `${f[1]}\\tfrac{${f[2]}}{${f[3]}}` : s
  }
  return `\\begin{${env}}${m.map((r) => r.map(cell).join(' & ')).join(' \\\\ ')}\\end{${env}}`
}
