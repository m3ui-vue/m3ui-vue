// Sampling and axis helpers for MFunctionPlot (internal)

export interface PlotView {
  xMin: number
  xMax: number
  yMin: number
  yMax: number
}

/** A screen-space polyline: points in px, broken into runs where the curve isn't defined or jumps */
export type Runs = Array<Array<[number, number]>>

export interface Mapper {
  sx: (x: number) => number
  sy: (y: number) => number
  W: number
  H: number
}

export function mapper(view: PlotView, W: number, H: number): Mapper {
  const kx = W / (view.xMax - view.xMin)
  const ky = H / (view.yMax - view.yMin)
  return { sx: (x) => (x - view.xMin) * kx, sy: (y) => H - (y - view.yMin) * ky, W, H }
}

// Keep path coordinates near the view: a curve heading to ±∞ is cut far off screen instead of writing 1e300
const clampPx = (v: number, size: number) => Math.max(-size * 4, Math.min(size * 5, v))

/** y = f(x) across the view (or `domain`), two samples per pixel, broken at holes and jumps (tan x, 1/x) */
export function sampleCartesian(f: (x: number) => number, view: PlotView, m: Mapper, domain?: [number, number]): Runs {
  const a = Math.max(view.xMin, domain?.[0] ?? -Infinity)
  const b = Math.min(view.xMax, domain?.[1] ?? Infinity)
  if (!(b > a)) return []
  const n = Math.min(4000, Math.max(50, Math.ceil(((b - a) / (view.xMax - view.xMin)) * m.W * 2)))
  const dx = (b - a) / n
  const span = view.yMax - view.yMin
  const runs: Runs = []
  let run: Array<[number, number]> = []
  let px = NaN, py = NaN
  for (let i = 0; i <= n; i++) {
    const x = i === n ? b : a + i * dx
    const y = f(x)
    if (!Number.isFinite(y)) {
      if (run.length > 1) runs.push(run)
      run = []
      px = NaN
      continue
    }
    if (run.length && Math.abs(y - py) > span) {
      // A big jump: continuous but steep, or a pole? A pole's midpoint isn't between the two ends
      const ym = f((x + px) / 2)
      const lo = Math.min(y, py), hi = Math.max(y, py)
      if (!Number.isFinite(ym) || ym < lo - span * 0.01 || ym > hi + span * 0.01 || Math.sign(y) !== Math.sign(py) && Math.abs(ym) > Math.max(Math.abs(y), Math.abs(py))) {
        if (run.length > 1) runs.push(run)
        run = []
      }
    }
    run.push([m.sx(x), clampPx(m.sy(y), m.H)])
    px = x; py = y
  }
  if (run.length > 1) runs.push(run)
  return runs
}

/** A curve (x(t), y(t)) for t over `range`, subdivided where consecutive points are far apart on screen */
export function sampleParametric(fx: (t: number) => number, fy: (t: number) => number, range: [number, number], m: Mapper, view: PlotView): Runs {
  const [t0, t1] = range
  const base = 600
  const runs: Runs = []
  let run: Array<[number, number]> = []
  const span = Math.max(view.xMax - view.xMin, view.yMax - view.yMin)
  const point = (t: number): [number, number] | null => {
    const x = fx(t), y = fy(t)
    return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null
  }
  const toPx = (p: [number, number]): [number, number] => [clampPx(m.sx(p[0]), m.W), clampPx(m.sy(p[1]), m.H)]
  const refine = (ta: number, pa: [number, number], tb: number, pb: [number, number], depth: number) => {
    const sa = toPx(pa), sb = toPx(pb)
    if (depth > 7 || Math.hypot(sb[0] - sa[0], sb[1] - sa[1]) < 3) { run.push(sb); return }
    const tm = (ta + tb) / 2
    const pm = point(tm)
    if (!pm) { run.push(sb); return }
    refine(ta, pa, tm, pm, depth + 1)
    refine(tm, pm, tb, pb, depth + 1)
  }
  let prev: [number, number] | null = null
  let prevT = t0
  for (let i = 0; i <= base; i++) {
    const t = t0 + ((t1 - t0) * i) / base
    const p = point(t)
    if (!p) {
      if (run.length > 1) runs.push(run)
      run = []
      prev = null
      continue
    }
    if (prev && Math.hypot(p[0] - prev[0], p[1] - prev[1]) > span * 2) {
      if (run.length > 1) runs.push(run)
      run = []
      prev = null
    }
    if (!prev) run.push(toPx(p))
    else refine(prevT, prev, t, p, 0)
    prev = p
    prevT = t
  }
  if (run.length > 1) runs.push(run)
  return runs
}

export function runsToPath(runs: Runs): string {
  let d = ''
  for (const run of runs) {
    d += `M${run[0]![0].toFixed(1)},${run[0]![1].toFixed(1)}`
    for (let i = 1; i < run.length; i++) d += `L${run[i]![0].toFixed(1)},${run[i]![1].toFixed(1)}`
  }
  return d
}

/** A tick step near `span / count`: 1, 2 or 5 times a power of ten */
export function niceStep(span: number, count: number): number {
  const raw = span / Math.max(1, count)
  const p = 10 ** Math.floor(Math.log10(raw))
  const f = raw / p
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p
}

/** A step in multiples of π: π/12, π/6, π/4, π/2, π, 2π… */
export function piStep(span: number, count: number): number {
  const raw = span / Math.max(1, count) / Math.PI
  const options = [1 / 12, 1 / 6, 1 / 4, 1 / 2, 1]
  for (const o of options) if (raw <= o * 1.3) return o * Math.PI
  return niceStep(raw, 1) * Math.PI
}

export function ticks(min: number, max: number, step: number): number[] {
  const out: number[] = []
  const start = Math.ceil(min / step)
  const end = Math.floor(max / step)
  if (end - start > 400) return out
  for (let i = start; i <= end; i++) out.push(i * step)
  return out
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)

/** A tick label: decimals enough for the step, or a multiple of π */
export function formatTick(v: number, step: number, pi = false): string {
  if (Math.abs(v) < step * 1e-6) return '0'
  if (pi) {
    // v = (n/d)·π
    const q = v / Math.PI
    let d = 1
    while (d <= 12 && Math.abs(q * d - Math.round(q * d)) > 1e-6) d++
    if (d > 12) return formatTick(v, step)
    let n = Math.round(q * d)
    const g = gcd(Math.abs(n), d)
    n /= g; d /= g
    const sign = n < 0 ? '−' : ''
    const an = Math.abs(n)
    return `${sign}${an === 1 ? '' : an}π${d === 1 ? '' : `/${d}`}`
  }
  const decimals = Math.max(0, -Math.floor(Math.log10(step) + 1e-9))
  const s = Math.abs(v) >= 1e6 || Math.abs(v) < 1e-4 ? v.toExponential(1) : v.toFixed(Math.min(decimals, 10))
  return s.replace('-', '−')
}

/** A coordinate shown in the trace label, precise to about a pixel */
export function formatCoord(v: number, unitsPerPx: number): string {
  if (!Number.isFinite(v)) return '—'
  const decimals = Math.max(0, Math.min(10, -Math.floor(Math.log10(unitsPerPx))))
  const s = Math.abs(v) >= 1e7 ? v.toExponential(3) : v.toFixed(decimals)
  return (s.includes('.') ? s.replace(/\.?0+$/, '') : s).replace(/^-0$/, '0').replace('-', '−')
}
