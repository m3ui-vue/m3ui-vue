/** MActivityRings' geometry, as pure functions: how thick the rings are, and the arcs that draw a lap. Uses MGauge's arcs. */
import { arcPath, polar } from './_gauge'

/** Thickness, gap and center-line radius of `count` concentric rings that fit in `size`, the first one outside */
export function ringSizes(count: number, size: number, thickness: number | undefined, gap: number): { thickness: number; gap: number; radii: number[] } {
  const n = Math.max(1, count)
  // However many there are, gaps leave at least half of the radius to the rings
  const g = n > 1 ? Math.max(0, Math.min(gap, size / 4 / (n - 1))) : 0
  // Without a thickness of their own, the rings leave the middle quarter free
  const auto = Math.min(size * 0.13, ((size / 2) * 0.75 - g * (n - 1)) / n)
  const most = (size / 2 - g * (n - 1)) / n
  const t = Math.max(1, Math.min(thickness ?? auto, most))
  return { thickness: t, gap: g, radii: Array.from({ length: count }, (_, i) => Math.max(t / 2, size / 2 - t / 2 - i * (t + g))) }
}

export interface RingArcPiece {
  d: string
  /** How far along the whole way (every lap) it is, 0–1: its place in a gradient */
  at: number
}

export interface RingArcs {
  body: RingArcPiece[]
  /** The last stretch again, drawn over the shadow of the end */
  tip: RingArcPiece[]
  /** Centers of the round caps; there's no start cap once a lap is complete */
  start: { x: number; y: number } | null
  end: { x: number; y: number }
  /** Where the end's shadow falls, when it reaches over the start; null before that */
  shadow: { x: number; y: number } | null
}

/** Degrees the end is redrawn for, over its own shadow */
const TIP = 50

/**
 * The arcs of a ring filled to `fraction` (1 is the goal, 1.4 a lap and 40%). Only the last lap is drawn: the ones
 * under it are hidden by it. With `gradient` it's cut into short pieces, SVG having no conic gradient.
 */
export function ringArcs(size: number, radius: number, thickness: number, fraction: number, gradient = false): RingArcs | null {
  if (!(fraction > 0) || !Number.isFinite(fraction)) return null
  const c = size / 2
  const to = fraction * 360
  const from = Math.max(0, to - 360)
  // Angles are taken within a turn or two: at thousands of laps the numbers would lose their precision
  const turn = Math.floor(from / 360) * 360
  const pieces = (a: number, b: number): RingArcPiece[] => {
    const n = gradient ? Math.max(1, Math.ceil((b - a) / 6)) : 1
    return Array.from({ length: n }, (_, i) => {
      const s = a + ((b - a) * i) / n
      const e = a + ((b - a) * (i + 1)) / n
      // Each one runs a little under the next, or the page shows through the seams
      return { d: arcPath(c, c, radius, s - turn, Math.min(e + (n > 1 && i < n - 1 ? 1 : 0), s + 360) - turn), at: (s + e) / 2 / to }
    })
  }
  const cap = ((thickness / 2 / radius) * 180) / Math.PI
  const over = to + 2 * cap > 360
  return {
    body: pieces(from, to),
    tip: over ? pieces(Math.max(from, to - TIP), to) : [],
    start: from > 0 ? null : polar(c, c, radius, 0),
    end: polar(c, c, radius, to - turn),
    shadow: over ? polar(c, c, radius, to - turn + cap * 0.35) : null,
  }
}

/** The band a ring covers, as a path to clip with (even-odd) */
export function ringBand(size: number, radius: number, thickness: number): string {
  const c = size / 2
  return `${arcPath(c, c, radius + thickness / 2, 0, 360)}Z${arcPath(c, c, Math.max(0.01, radius - thickness / 2), 0, 360)}Z`
}
