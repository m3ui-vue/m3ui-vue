// Descriptive statistics for MStatsSummary, MHistogram and MBoxPlot (the /math entry): plain functions over arrays of
// numbers, no dependency. Non-finite values (NaN, ±Infinity, null from a sparse array) are dropped everywhere, so a
// column with gaps can be passed as it is. Quantiles interpolate linearly between order statistics (R's type 7, what
// spreadsheets' QUARTILE / PERCENTILE.INC and NumPy compute by default).

import { niceStep } from './_plotSampling'

/** Every summary statistic of a sample */
export interface StatsSummary {
  /** How many finite values there are */
  n: number
  sum: number
  mean: number
  median: number
  /** The most frequent values (several on a tie), empty when no value repeats */
  mode: number[]
  /** Sample variance (divides by n − 1); 0 for a single value */
  variance: number
  /** Sample standard deviation (√variance) */
  sd: number
  min: number
  max: number
  /** max − min */
  range: number
  /** First quartile (25th percentile) */
  q1: number
  /** Third quartile (75th percentile) */
  q3: number
  /** Interquartile range, q3 − q1 */
  iqr: number
}

export type StatKey = keyof StatsSummary

/** The finite values of `data`, sorted ascending (a new array) */
export function sortedValues(data: readonly (number | null | undefined)[]): number[] {
  const out: number[] = []
  for (const v of data) if (typeof v === 'number' && Number.isFinite(v)) out.push(v)
  return out.sort((a, b) => a - b)
}

/** The `p` quantile (0–1) of values already sorted ascending, interpolated linearly (type 7). NaN when empty */
export function quantileSorted(sorted: readonly number[], p: number): number {
  const n = sorted.length
  if (!n) return NaN
  const pos = (n - 1) * Math.min(1, Math.max(0, p))
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo)
}

/** The `p` quantile (0–1) of `data` (unsorted is fine), interpolated linearly. NaN when empty */
export function quantile(data: readonly number[], p: number): number {
  return quantileSorted(sortedValues(data), p)
}

export function mean(data: readonly number[]): number {
  const v = sortedValues(data)
  return v.length ? kahanSum(v) / v.length : NaN
}

export function median(data: readonly number[]): number {
  return quantile(data, 0.5)
}

/** Sample standard deviation (n − 1). NaN when empty, 0 for one value */
export function standardDeviation(data: readonly number[]): number {
  return statsSummary(data).sd
}

/** The most frequent values, ascending; empty when every value appears once */
export function mode(data: readonly number[]): number[] {
  return modeSorted(sortedValues(data))
}

function modeSorted(sorted: readonly number[]): number[] {
  let best = 1
  let out: number[] = []
  for (let i = 0; i < sorted.length; ) {
    let j = i
    while (j < sorted.length && sorted[j] === sorted[i]) j++
    const count = j - i
    if (count > best) {
      best = count
      out = [sorted[i]!]
    } else if (count === best && best > 1) out.push(sorted[i]!)
    i = j
  }
  return out
}

// Compensated summation: adding many small values to a large running total keeps its last digits
function kahanSum(values: readonly number[]): number {
  let sum = 0
  let c = 0
  for (const v of values) {
    const y = v - c
    const t = sum + y
    c = t - sum - y
    sum = t
  }
  return sum
}

/** Every summary statistic at once (one sort). For an empty sample, n is 0 and the rest NaN (mode empty) */
export function statsSummary(data: readonly (number | null | undefined)[]): StatsSummary {
  const v = sortedValues(data)
  const n = v.length
  if (!n) {
    return { n: 0, sum: 0, mean: NaN, median: NaN, mode: [], variance: NaN, sd: NaN, min: NaN, max: NaN, range: NaN, q1: NaN, q3: NaN, iqr: NaN }
  }
  const sum = kahanSum(v)
  const m = sum / n
  // Two-pass variance: subtracting the mean first avoids the cancellation of Σx² − n·mean²
  let ss = 0
  for (const x of v) ss += (x - m) ** 2
  const variance = n > 1 ? ss / (n - 1) : 0
  const q1 = quantileSorted(v, 0.25)
  const q3 = quantileSorted(v, 0.75)
  return {
    n,
    sum,
    mean: m,
    median: quantileSorted(v, 0.5),
    mode: modeSorted(v),
    variance,
    sd: Math.sqrt(variance),
    min: v[0]!,
    max: v[n - 1]!,
    range: v[n - 1]! - v[0]!,
    q1,
    q3,
    iqr: q3 - q1,
  }
}

/** The density of the normal distribution N(mean, sd²) at x */
export function normalPdf(x: number, mean: number, sd: number): number {
  if (!(sd > 0)) return NaN
  const z = (x - mean) / sd
  return Math.exp(-0.5 * z * z) / (sd * Math.sqrt(2 * Math.PI))
}

// ─── Histogram ──────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * How to pick the bins: a count, explicit edges (ascending, n + 1 numbers for n bins), or a rule for the count:
 * `sturges` (⌈log₂ n⌉ + 1), `scott` (width 3.49·sd·n^(−1/3)), `fd` (Freedman–Diaconis, width 2·IQR·n^(−1/3)), `auto`
 * (the larger count of Sturges and Freedman–Diaconis, NumPy's default)
 */
export type HistogramBinning = number | readonly number[] | 'auto' | 'sturges' | 'scott' | 'fd'

export interface HistogramOptions {
  bins?: HistogramBinning
  /** Start of the first bin (otherwise the data's min, rounded down to the bin width) */
  min?: number
  /** End of the last bin (otherwise the data's max, rounded up) */
  max?: number
  /** Round the edges to 1, 2 or 5 × a power of ten (default true; explicit edges are kept as they are) */
  nice?: boolean
}

export interface HistogramBin {
  /** Start of the bin (included) */
  x0: number
  /** End of the bin (excluded, except the last bin, which includes its end) */
  x1: number
  count: number
  /** count / n */
  fraction: number
  /** fraction / width: the bars' areas add up to 1, comparable with a probability density */
  density: number
}

/** The bin count a rule gives for a sample (sorted ascending), at least 1 */
export function binCount(sorted: readonly number[], rule: 'auto' | 'sturges' | 'scott' | 'fd' = 'auto'): number {
  const n = sorted.length
  if (n < 2) return 1
  const span = sorted[n - 1]! - sorted[0]!
  if (!(span > 0)) return 1
  const sturges = Math.ceil(Math.log2(n)) + 1
  if (rule === 'sturges') return sturges
  const byWidth = (w: number) => (w > 0 ? Math.ceil(span / w) : 0)
  const iqr = quantileSorted(sorted, 0.75) - quantileSorted(sorted, 0.25)
  const fd = byWidth(2 * iqr * n ** (-1 / 3))
  if (rule === 'fd') return Math.max(1, fd || sturges)
  if (rule === 'scott') {
    const s = statsSummary(sorted).sd
    return Math.max(1, byWidth(3.49 * s * n ** (-1 / 3)) || sturges)
  }
  // Capped so a tiny IQR among wide outliers doesn't ask for thousands of bars
  return Math.min(200, Math.max(sturges, fd))
}

/** The bin edges (n + 1 numbers for n bins) for a sample */
export function histogramEdges(data: readonly number[], options: HistogramOptions = {}): number[] {
  const { bins = 'auto', nice = true } = options
  if (Array.isArray(bins)) {
    const edges = sortedValues(bins)
    return edges.length >= 2 ? edges : []
  }
  const v = sortedValues(data)
  let lo = options.min ?? v[0]
  let hi = options.max ?? v[v.length - 1]
  if (lo === undefined || hi === undefined) return []
  if (hi < lo) [lo, hi] = [hi, lo]
  const count = typeof bins === 'number' ? Math.max(1, Math.round(bins)) : binCount(v, bins as 'auto')
  if (hi === lo) {
    // One value (or all the same): one bin of width 1 around it
    return [lo - 0.5, lo + 0.5]
  }
  if (!nice) {
    const w = (hi - lo) / count
    return Array.from({ length: count + 1 }, (_, i) => (i === count ? hi : lo + i * w))
  }
  const w = niceStep(hi - lo, count)
  const start = options.min ?? Math.floor(lo / w) * w
  const end = options.max ?? Math.ceil(hi / w) * w
  const edges: number[] = []
  // Rounded to the width's decimals, so 0.1 steps read 0.3 and not 0.30000000000000004
  const decimals = Math.max(0, -Math.floor(Math.log10(w)) + 1)
  for (let x = start, i = 0; x < end - w * 1e-9 && i < 10000; i++, x = start + i * w) edges.push(+x.toFixed(decimals))
  edges.push(end)
  return edges.length >= 2 ? edges : [start, end]
}

/** Counts the sample into bins. Values outside the first and last edge are left out */
export function histogram(data: readonly number[], options: HistogramOptions = {}): HistogramBin[] {
  const edges = histogramEdges(data, options)
  if (edges.length < 2) return []
  const v = sortedValues(data)
  const counts = new Array<number>(edges.length - 1).fill(0)
  const last = edges.length - 2
  let k = 0
  for (const x of v) {
    if (x < edges[0]! || x > edges[last + 1]!) continue
    while (k < last && x >= edges[k + 1]!) k++
    counts[k]!++
  }
  const n = v.length
  return counts.map((count, i) => {
    const x0 = edges[i]!
    const x1 = edges[i + 1]!
    const fraction = n ? count / n : 0
    return { x0, x1, count, fraction, density: x1 > x0 ? fraction / (x1 - x0) : 0 }
  })
}

// ─── Box plot ───────────────────────────────────────────────────────────────────────────────────────────────────

export interface BoxPlotStats {
  n: number
  min: number
  q1: number
  median: number
  q3: number
  max: number
  mean: number
  iqr: number
  /** End of the lower whisker: the lowest value within q1 − k·IQR */
  lowerWhisker: number
  /** End of the upper whisker: the highest value within q3 + k·IQR */
  upperWhisker: number
  /** The values beyond the whiskers, ascending */
  outliers: number[]
}

/**
 * The five numbers, mean and outliers of a box plot. `whisker` is Tukey's k (1.5 by default): the whiskers reach the
 * farthest values within k·IQR of the box, the rest are outliers; `'minmax'` stretches them to the extremes
 */
export function boxPlotStats(data: readonly number[], whisker: number | 'minmax' = 1.5): BoxPlotStats {
  const v = sortedValues(data)
  const s = statsSummary(v)
  if (!s.n) return { n: 0, min: NaN, q1: NaN, median: NaN, q3: NaN, max: NaN, mean: NaN, iqr: NaN, lowerWhisker: NaN, upperWhisker: NaN, outliers: [] }
  let lowerWhisker = s.min
  let upperWhisker = s.max
  const outliers: number[] = []
  if (whisker !== 'minmax') {
    const loFence = s.q1 - whisker * s.iqr
    const hiFence = s.q3 + whisker * s.iqr
    lowerWhisker = v.find((x) => x >= loFence) ?? s.q1
    for (let i = v.length - 1; i >= 0; i--) if (v[i]! <= hiFence) { upperWhisker = v[i]!; break }
    for (const x of v) if (x < loFence || x > hiFence) outliers.push(x)
  }
  return { n: s.n, min: s.min, q1: s.q1, median: s.median, q3: s.q3, max: s.max, mean: s.mean, iqr: s.iqr, lowerWhisker, upperWhisker, outliers }
}
