/**
 * MGauge's geometry, as pure functions so it's testable without mounting: value → fraction → angle, colored ranges,
 * the indicator/track pieces with M3's progress-indicator gaps, arc paths and ticks. Internal (not exported).
 */
import { colorOf, isColorRole } from './_colorRole'
import { waveOffset } from './_wavePath'

export type GaugeVariant = 'arc' | 'semicircle' | 'full' | 'linear' | 'signal'

/** A colored stretch of the scale */
export interface GaugeRange {
  /** Where it starts; defaults to the previous range's `to` (or `min` for the first) */
  from?: number
  /** Where it ends; defaults to `max` */
  to?: number
  /** An M3 color role (`success`, `warning`, `error`…) or any CSS color */
  color: string
  /** Read out with the value (`aria-valuetext`) and passed to the `#value` slot: "High", "Normal"… */
  label?: string
}

export interface NormalizedRange extends GaugeRange {
  from: number
  to: number
}

/** Degrees clockwise from 12 o'clock where each circular variant starts, and how far it sweeps */
const PRESETS: Record<'arc' | 'semicircle' | 'full', { start: number; sweep: number }> = {
  arc: { start: -120, sweep: 240 },
  semicircle: { start: -90, sweep: 180 },
  full: { start: 0, sweep: 360 },
}

export function gaugeAngles(variant: 'arc' | 'semicircle' | 'full', startAngle?: number, sweep?: number) {
  const p = PRESETS[variant]
  return { start: startAngle ?? p.start, sweep: Math.min(360, Math.max(1, sweep ?? p.sweep)) }
}

/** Where `value` sits between `min` and `max`, 0–1 (clamped; 0 when the scale is empty) */
export function gaugeFraction(value: number, min: number, max: number): number {
  if (!(max > min) || !Number.isFinite(value)) return 0
  return Math.min(1, Math.max(0, (value - min) / (max - min)))
}

/** The angle (degrees clockwise from 12 o'clock) of a value on a circular scale */
export function valueToAngle(value: number, min: number, max: number, start: number, sweep: number): number {
  return start + gaugeFraction(value, min, max) * sweep
}

/** Ranges with their ends filled in (each starts where the previous ended) and clamped to the scale */
export function normalizeRanges(ranges: readonly GaugeRange[] | undefined, min: number, max: number): NormalizedRange[] {
  const out: NormalizedRange[] = []
  let prev = min
  for (const r of ranges ?? []) {
    const from = Math.min(max, Math.max(min, r.from ?? prev))
    const to = Math.min(max, Math.max(from, r.to ?? max))
    out.push({ ...r, from, to })
    prev = to
  }
  return out
}

/** The range the value falls in (`from` ≤ value < `to`; the max belongs to the range ending at it) */
export function rangeAt(ranges: readonly NormalizedRange[], value: number): NormalizedRange | undefined {
  return ranges.find((r) => value >= r.from && (value < r.to || (value === r.to && !ranges.some((o) => o !== r && o.from === value && o.to > value))))
}

const CONTAINER_ROLES = /^(primary|secondary|tertiary|error|success|warning|info)$/

/** An M3 role or CSS color as a CSS value */
export const gaugeColor = (c: string) => colorOf(c) ?? c

/**
 * The tonal track for a color: secondary-container for primary (ProgressIndicatorTokens.TrackColor), a role's own
 * container, any other role or CSS color at 24% (as MProgressBar / MCircleProgressBar do)
 */
export function trackColorFor(c: string): string {
  const t = c.trim()
  if (t === 'primary') return 'var(--color-secondary-container)'
  if (CONTAINER_ROLES.test(t)) return `var(--color-${t}-container)`
  return `color-mix(in srgb, ${isColorRole(t) ? `var(--color-${t})` : t} 24%, transparent)`
}

export interface GaugePiece {
  kind: 'active' | 'track'
  /** Start and end along the scale, in px of path length */
  s: number
  e: number
  color: string
  /** The range it belongs to, if any */
  range?: number
}

export interface PieceOptions {
  /** Path length of the whole scale, px */
  length: number
  /** Fraction shown (0–1) */
  fraction: number
  /** Draw the filled indicator up to `fraction` */
  fill: boolean
  /** Range boundaries split the indicator and the track */
  segmented: boolean
  ranges: readonly NormalizedRange[]
  min: number
  max: number
  /** The indicator's color when not segmented */
  activeColor: string
  /** The track's color when not segmented */
  trackColor: string
  /** Track segment colors: the range colors themselves (no fill drawn over them) or their tonal containers */
  tonalSegments: boolean
  /** Space between pieces, px (TrackActiveSpace 4dp) */
  gap: number
  /** Stroke width: round caps reach half of it past each end */
  thickness: number
  /** A closed ring: the start and the end meet, so they're one more boundary */
  closed: boolean
}

/**
 * The indicator and the track as pieces along the scale. Like ProgressIndicator.kt, the indicator ends exactly at the
 * value (its round cap reaching past it) and the track starts `gap` past that cap; between two ranges of the same kind,
 * each side gives up half the gap plus its cap. Pieces with no length left are dropped (except a tiny indicator, which
 * stays a dot, as Compose's does).
 */
export function gaugePieces(o: PieceOptions): GaugePiece[] {
  const L = o.length
  const at = o.fill ? o.fraction * L : 0
  const cap = o.thickness / 2
  const span = o.max - o.min || 1
  const bounds = o.segmented
    ? o.ranges.map((r, i) => ({ s: ((r.from - o.min) / span) * L, e: ((r.to - o.min) / span) * L, i })).filter((b) => b.e > b.s)
    : [{ s: 0, e: L, i: -1 }]
  const raw: GaugePiece[] = []
  const colorFor = (kind: 'active' | 'track', i: number) => {
    if (i < 0) return kind === 'active' ? o.activeColor : o.trackColor
    const c = o.ranges[i]!.color
    return kind === 'active' || !o.tonalSegments ? gaugeColor(c) : trackColorFor(c)
  }
  // Parts of the scale no range covers keep the plain track color
  let cursor = 0
  const covered: { s: number; e: number; i: number }[] = []
  for (const b of bounds) {
    if (b.s > cursor + 1e-6) covered.push({ s: cursor, e: b.s, i: -1 })
    covered.push(b)
    cursor = Math.max(cursor, b.e)
  }
  if (cursor < L - 1e-6) covered.push({ s: cursor, e: L, i: -1 })
  for (const b of covered) {
    if (o.fill && at > b.s) raw.push({ kind: 'active', s: b.s, e: Math.min(at, b.e), color: o.segmented ? colorFor('active', b.i) : o.activeColor, range: b.i < 0 ? undefined : b.i })
    if (at < b.e) raw.push({ kind: 'track', s: Math.max(at, b.s), e: b.e, color: colorFor('track', b.i), range: b.i < 0 ? undefined : b.i })
  }

  const join = (a: GaugePiece, b: GaugePiece) => {
    if (a.kind === 'active' && b.kind === 'track') b.s += o.gap + 2 * cap
    else if (a.kind === 'track' && b.kind === 'active') a.e -= o.gap + 2 * cap
    else {
      a.e -= o.gap / 2 + cap
      b.s += o.gap / 2 + cap
    }
  }
  // An empty indicator (at 0) draws nothing and leaves the track whole: Compose closes the gap at 0
  const drawn = raw
  for (let i = 1; i < drawn.length; i++) join(drawn[i - 1]!, drawn[i]!)
  if (o.closed && drawn.length > 1) join(drawn[drawn.length - 1]!, drawn[0]!)
  return drawn.filter((p) => (p.kind === 'active' ? p.e >= p.s : p.e > p.s + 0.01))
}

const f = (n: number) => n.toFixed(2)

/** A point on a circle, `deg` clockwise from 12 o'clock */
export function polar(cx: number, cy: number, r: number, deg: number) {
  const a = ((deg - 90) * Math.PI) / 180
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) }
}

/** An SVG arc from `a0` to `a1` (degrees clockwise from 12 o'clock); a zero sweep is a dot (zero-length line) */
export function arcPath(cx: number, cy: number, r: number, a0: number, a1: number): string {
  const p0 = polar(cx, cy, r, a0)
  const sweep = a1 - a0
  if (sweep <= 1e-6) return `M${f(p0.x)},${f(p0.y)}L${f(p0.x)},${f(p0.y)}`
  if (sweep >= 359.999) {
    const mid = polar(cx, cy, r, a0 + 180)
    return `M${f(p0.x)},${f(p0.y)}A${f(r)},${f(r)} 0 1 1 ${f(mid.x)},${f(mid.y)}A${f(r)},${f(r)} 0 1 1 ${f(p0.x)},${f(p0.y)}`
  }
  const p1 = polar(cx, cy, r, a1)
  return `M${f(p0.x)},${f(p0.y)}A${f(r)},${f(r)} 0 ${sweep > 180 ? 1 : 0} 1 ${f(p1.x)},${f(p1.y)}`
}

/**
 * The M3 Expressive wave bent around a circle: the radius follows `_wavePath`'s chain of parabolic half-waves (the
 * same wave MProgressBar draws), sampled every ~2px of arc
 */
export function wavyArcPath(cx: number, cy: number, r: number, a0: number, a1: number, wavelength: number, amplitude: number): string {
  if (!amplitude) return arcPath(cx, cy, r, a0, a1)
  const len = ((a1 - a0) * Math.PI * r) / 180
  const n = Math.max(2, Math.ceil(len / 2))
  let d = ''
  for (let i = 0; i <= n; i++) {
    const along = (len * i) / n
    const p = polar(cx, cy, r - waveOffset(((a0 * Math.PI * r) / 180) + along, wavelength, amplitude), a0 + ((a1 - a0) * i) / n)
    d += `${i ? 'L' : 'M'}${f(p.x)},${f(p.y)}`
  }
  return d
}

/** The values of the major ticks: `count` equal steps (count + 1 ticks), or the given values inside the scale */
export function tickValues(ticks: number | readonly number[] | undefined, min: number, max: number): number[] {
  if (ticks == null || !(max > min)) return []
  if (Array.isArray(ticks)) return ticks.filter((v) => v >= min && v <= max)
  const n = Math.max(1, Math.round(ticks as number))
  return Array.from({ length: n + 1 }, (_, i) => min + ((max - min) * i) / n)
}

/** Minor ticks: `per` evenly spaced between each pair of major ticks */
export function minorTickValues(majors: readonly number[], per: number): number[] {
  const out: number[] = []
  if (!(per > 0)) return out
  for (let i = 1; i < majors.length; i++) {
    const a = majors[i - 1]!, b = majors[i]!
    for (let k = 1; k <= per; k++) out.push(a + ((b - a) * k) / (per + 1))
  }
  return out
}

/** How many of `bars` signal bars are lit for a fraction (rounded, so 0 lights none and 1 lights all) */
export function signalLevel(fraction: number, bars: number): number {
  return Math.round(Math.min(1, Math.max(0, fraction)) * bars)
}
