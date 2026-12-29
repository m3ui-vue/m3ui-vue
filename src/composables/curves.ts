// Curves as data, for MCurveEditor and for the apps that use what it edits: cubic-bezier easings to and from CSS,
// springs and any easing function as CSS `linear()`, and curves through points (tone curves, automation) with their
// value at any x. No Vue here.
import type { SpringSpec } from './motion'
import { sampleSpring } from './_springAnimation'

/** A cubic-bezier easing's control points, `[x1, y1, x2, y2]`: both x in 0–1, y free (outside 0–1 it overshoots) */
export type BezierPoints = [number, number, number, number]

/** A point of a curve through points, in the curve's own units */
export interface CurvePoint {
  x: number
  y: number
}

/** `monotone`: smooth, never rising or falling past its points (what photo editors draw); `linear`: straight segments */
export type CurveInterpolation = 'monotone' | 'linear'

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
/** Rounds to `decimals` places, without `-0` */
export const roundTo = (v: number, decimals: number) => +v.toFixed(clamp(decimals, 0, 12)) + 0

// ── Cubic bezier ↔ CSS ──────────────────────────────────────────────────────────────────────────────────────────

const KEYWORDS: Record<string, BezierPoints> = {
  linear: [0, 0, 1, 1],
  ease: [0.25, 0.1, 0.25, 1],
  'ease-in': [0.42, 0, 1, 1],
  'ease-out': [0, 0, 0.58, 1],
  'ease-in-out': [0.42, 0, 0.58, 1],
}
const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i

/**
 * The control points of a CSS easing: `cubic-bezier(0.2, 0, 0, 1)` or a keyword (`ease`, `ease-in-out`, `linear`…).
 * Null for anything CSS wouldn't take as one, such as an x outside 0–1
 */
export function parseCubicBezier(css: string): BezierPoints | null {
  const text = css.trim().replace(/;$/, '').trim().toLowerCase()
  if (Object.hasOwn(KEYWORDS, text)) return [...KEYWORDS[text]!]
  const args = /^cubic-bezier\(([^()]*)\)$/.exec(text)?.[1]?.split(',').map((a) => a.trim())
  if (!args || args.length !== 4 || !args.every((a) => NUMBER.test(a))) return null
  const points = args.map(Number) as BezierPoints
  if (!points.every(Number.isFinite) || points[0] < 0 || points[0] > 1 || points[2] < 0 || points[2] > 1) return null
  return points
}

/** `cubic-bezier(0.2, 0, 0, 1)`, with the x values kept inside 0–1 as CSS requires */
export function formatCubicBezier(points: readonly number[], decimals = 3): string {
  const [x1 = 0, y1 = 0, x2 = 1, y2 = 1] = points
  return `cubic-bezier(${[clamp(x1, 0, 1), y1, clamp(x2, 0, 1), y2].map((v) => roundTo(v, decimals)).join(', ')})`
}

// ── CSS linear() ────────────────────────────────────────────────────────────────────────────────────────────────

/** Which samples to keep so straight lines between them stay within `tolerance` of the rest (Ramer–Douglas–Peucker) */
function keepSamples(values: readonly number[], tolerance: number): number[] {
  const keep = new Set([0, values.length - 1])
  const stack: [number, number][] = [[0, values.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()!
    let worst = tolerance
    let at = -1
    for (let i = a + 1; i < b; i++) {
      const line = values[a]! + ((values[b]! - values[a]!) * (i - a)) / (b - a)
      const error = Math.abs(values[i]! - line)
      if (error > worst) {
        worst = error
        at = i
      }
    }
    if (at < 0) continue
    keep.add(at)
    stack.push([a, at], [at, b])
  }
  return [...keep].sort((a, b) => a - b)
}

function samplesToLinear(values: readonly number[], tolerance: number): string {
  const last = values.length - 1
  const stops = keepSamples(values, tolerance).map((i) => {
    const v = roundTo(values[i]!, 4)
    return i === 0 || i === last ? `${v}` : `${v} ${roundTo((i / last) * 100, 2)}%`
  })
  return `linear(${stops.join(', ')})`
}

/**
 * Any easing function (progress 0–1 in, eased value out) as a CSS `linear()` easing, with only the stops needed to
 * stay within `tolerance` of it
 */
export function easingToLinear(easing: (t: number) => number, { tolerance = 0.002, samples = 240 } = {}): string {
  const n = Math.max(1, Math.round(samples))
  return samplesToLinear(Array.from({ length: n + 1 }, (_, i) => easing(i / n)), tolerance)
}

/** A spring from 0 to 1, simulated as the library's components do: one value per 60 Hz frame until it settles */
export interface SpringCurve {
  /** The position at each frame; the first is 0 and the last 1 */
  values: number[]
  /** How long it takes to settle, in ms */
  duration: number
  /** The furthest it goes past the end, as a fraction (0.05: 5% too far) */
  overshoot: number
}

export function springCurve(spring: SpringSpec): SpringCurve {
  // Bounds the integration stays stable in; outside them a spring isn't usable for motion anyway
  const spec = {
    dampingRatio: clamp(Number.isFinite(spring.dampingRatio) ? spring.dampingRatio : 1, 0.05, 2),
    stiffness: clamp(Number.isFinite(spring.stiffness) ? spring.stiffness : 700, 1, 10000),
  }
  // Finer than a frame: this one is drawn, and at 60Hz a stiff spring shows its corners
  const values = sampleSpring(0, 1, 0, spec, 0.001, { sampleMs: 4 })
  return { values, duration: (values.length - 1) * 4, overshoot: Math.max(0, Math.max(...values) - 1) }
}

/**
 * A spring for CSS: a `linear()` easing and the duration (ms) to run it with. CSS transitions can't take a spring
 * itself, so this is its curve; unlike a real spring it doesn't carry its velocity over when interrupted
 */
export function springToLinear(spring: SpringSpec, { tolerance = 0.002 } = {}): { easing: string; duration: number } {
  const { values, duration } = springCurve(spring)
  return { easing: samplesToLinear(values, tolerance), duration: Math.round(duration) }
}

/** The value at `t` (0–1) of evenly spaced samples, linear between them */
export function sampledAt(values: readonly number[], t: number): number {
  const at = clamp(t, 0, 1) * (values.length - 1)
  const i = Math.min(values.length - 1, Math.floor(at))
  const next = values[Math.min(values.length - 1, i + 1)]!
  return values[i]! + (next - values[i]!) * (at - i)
}

// ── Curves through points ───────────────────────────────────────────────────────────────────────────────────────

/** Sorted by x, without broken points; of several at the same x the last one stays (a curve has one value per x) */
export function sortCurvePoints(points: readonly CurvePoint[]): CurvePoint[] {
  const sorted = points
    .filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y))
    .map(({ x, y }) => ({ x, y }))
    .sort((a, b) => a.x - b.x)
  return sorted.filter((p, i) => sorted[i + 1]?.x !== p.x)
}

/** The slope at each point of a monotone cubic (Fritsch–Carlson) */
function monotoneSlopes(p: readonly CurvePoint[]): number[] {
  const n = p.length
  if (n < 2) return p.map(() => 0)
  const d = Array.from({ length: n - 1 }, (_, i) => (p[i + 1]!.y - p[i]!.y) / (p[i + 1]!.x - p[i]!.x))
  const m = p.map((_, i) => {
    if (i === 0) return d[0]!
    if (i === n - 1) return d[n - 2]!
    return d[i - 1]! * d[i]! <= 0 ? 0 : (d[i - 1]! + d[i]!) / 2
  })
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0
      m[i + 1] = 0
      continue
    }
    const a = m[i]! / d[i]!
    const b = m[i + 1]! / d[i]!
    const s = Math.hypot(a, b)
    if (s > 3) {
      m[i] = (3 / s) * a * d[i]!
      m[i + 1] = (3 / s) * b * d[i]!
    }
  }
  return m
}

/**
 * The curve through `points` as a function of x. Before the first point and after the last it holds their value.
 * Build it once and call it many times (per pixel, per audio frame); `curveValueAt` is the one-off version
 */
export function createCurve(points: readonly CurvePoint[], interpolation: CurveInterpolation = 'monotone'): (x: number) => number {
  const p = sortCurvePoints(points)
  if (!p.length) return () => 0
  const m = interpolation === 'monotone' ? monotoneSlopes(p) : []
  const last = p.length - 1
  return (x) => {
    if (!(x > p[0]!.x)) return p[0]!.y
    if (x >= p[last]!.x) return p[last]!.y
    let lo = 0
    let hi = last
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (p[mid]!.x <= x) lo = mid
      else hi = mid
    }
    const a = p[lo]!
    const b = p[hi]!
    const h = b.x - a.x
    const t = (x - a.x) / h
    if (interpolation === 'linear') return a.y + (b.y - a.y) * t
    const t2 = t * t
    const t3 = t2 * t
    return (2 * t3 - 3 * t2 + 1) * a.y + (t3 - 2 * t2 + t) * h * m[lo]! + (3 * t2 - 2 * t3) * b.y + (t3 - t2) * h * m[hi]!
  }
}

/** The curve's value at `x` */
export function curveValueAt(points: readonly CurvePoint[], x: number, interpolation: CurveInterpolation = 'monotone'): number {
  return createCurve(points, interpolation)(x)
}

/** `count` values evenly spaced over `domain`, both ends included: a lookup table (256 of them for an 8-bit tone curve) */
export function sampleCurve(
  points: readonly CurvePoint[],
  count: number,
  { interpolation = 'monotone', domain = [0, 1] }: { interpolation?: CurveInterpolation; domain?: readonly [number, number] } = {},
): number[] {
  const at = createCurve(points, interpolation)
  const n = Math.max(0, Math.floor(count))
  return Array.from({ length: n }, (_, i) => at(n === 1 ? domain[0] : domain[0] + ((domain[1] - domain[0]) * i) / (n - 1)))
}

/** The curve as an SVG path (a monotone cubic is exactly a run of bezier segments), through `px`/`py` to pixels */
export function curvePath(
  points: readonly CurvePoint[],
  interpolation: CurveInterpolation,
  px: (x: number) => number,
  py: (y: number) => number,
): string {
  const p = sortCurvePoints(points)
  if (!p.length) return ''
  const c = (x: number, y: number) => `${roundTo(px(x), 2)},${roundTo(py(y), 2)}`
  let d = `M${c(p[0]!.x, p[0]!.y)}`
  const m = interpolation === 'monotone' ? monotoneSlopes(p) : []
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1]!
    const b = p[i]!
    if (interpolation === 'linear') d += `L${c(b.x, b.y)}`
    else {
      const h = (b.x - a.x) / 3
      d += `C${c(a.x + h, a.y + m[i - 1]! * h)} ${c(b.x - h, b.y - m[i]! * h)} ${c(b.x, b.y)}`
    }
  }
  return d
}
