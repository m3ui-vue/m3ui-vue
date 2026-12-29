// MSunburst's geometry: angles (radians, clockwise from 12 o'clock) and rings, the arc shapes, the zoom between two
// views and where a label fits. The page's direction doesn't change it, like any other chart.
import type { HierarchyItem } from './chartHierarchy'
import { textWidth } from './_treemapLayout'

const TAU = Math.PI * 2

export interface SunburstArc<T = unknown> {
  key: string
  item: HierarchyItem<T>
  /** Ring, 1 being the innermost */
  level: number
  a0: number
  a1: number
}

export interface SunburstRings {
  /** Radius of the hole in the middle */
  hole: number
  /** Thickness of a ring */
  ring: number
  /** How many there are */
  count: number
}

/** Arcs of `root`'s descendants down to `depth` rings, parents before their children */
export function sunburstLayout<T>(root: HierarchyItem<T>, depth: number): SunburstArc<T>[] {
  const out: SunburstArc<T>[] = []
  function place(parent: HierarchyItem<T>, from: number, to: number, level: number) {
    let a = from
    for (const item of parent.children) {
      const end = a + ((to - from) * item.value) / parent.value
      // Under a twentieth of a degree there's nothing to see
      if (end - a > 0.0009) {
        out.push({ key: item.key, item, level, a0: a, a1: end })
        if (level < depth && item.children.length) place(item, a, end, level + 1)
      }
      a = end
    }
  }
  if (root.value > 0) place(root, 0, TAU, 1)
  return out
}

/** Inner and outer radius of ring `level`; the hole is ring 0, and rings out of the chart collapse at its edges */
export function ringRadii(level: number, r: SunburstRings): [number, number] {
  if (level < 0) return [0, 0]
  if (level === 0) return [0, r.hole]
  const at = (l: number) => r.hole + Math.min(l, r.count) * r.ring
  return [at(level - 1), at(level)]
}

type Span = { a0: number; a1: number; level: number }

/** An arc carried along when the camera goes into `pivot`: its slice opens to the full circle, its rings move in */
export function zoomIntoArc(arc: Span, pivot: Span): Span {
  const k = TAU / (pivot.a1 - pivot.a0 || TAU)
  const at = (a: number) => Math.max(0, Math.min(TAU, (a - pivot.a0) * k))
  return { a0: at(arc.a0), a1: at(arc.a1), level: arc.level - pivot.level }
}

/** The way back: the full circle closes into `pivot`'s slice, its rings move out */
export function zoomOutOfArc(arc: Span, pivot: Span): Span {
  const k = (pivot.a1 - pivot.a0) / TAU
  return { a0: pivot.a0 + arc.a0 * k, a1: pivot.a0 + arc.a1 * k, level: arc.level + pivot.level }
}

const n = (v: number) => +v.toFixed(2)
const pt = (r: number, a: number) => `${n(r * Math.sin(a))},${n(-r * Math.cos(a))}`

/**
 * An annular sector around 0,0 with `gap` px between neighbors (the same at both radii, so gaps have straight sides)
 * and corners of up to `corner` px. A full turn is a ring
 */
export function sectorPath(a0: number, a1: number, r0: number, r1: number, gap = 0, corner = 0): string {
  const thick = r1 - r0
  if (thick < 0.05 || a1 - a0 < 1e-5) return ''
  if (a1 - a0 > TAU - 1e-4) {
    const ring = (r: number, sweep: 0 | 1) => `M0,${n(-r)}A${n(r)},${n(r)} 0 1 ${sweep} 0,${n(r)}A${n(r)},${n(r)} 0 1 ${sweep} 0,${n(-r)}Z`
    return ring(r1, 1) + (r0 > 0.05 ? ring(r0, 0) : '')
  }
  // The gap as an angle at each radius, never more than a third of the arc
  const inset = (r: number) => Math.min((a1 - a0) / 3, r > 0 ? gap / 2 / r : Infinity)
  const o0 = a0 + inset(r1)
  const o1 = a1 - inset(r1)
  const i0 = a0 + inset(r0)
  const i1 = a1 - inset(r0)
  const big = (x: number, y: number) => (y - x > Math.PI ? 1 : 0)
  const c = Math.max(0, Math.min(corner, thick / 2, ((o1 - o0) * r1) / 2.5))
  const ci = Math.max(0, Math.min(c, ((i1 - i0) * r0) / 2.5))
  const co = c / r1
  const cn = r0 > 0 ? ci / r0 : 0
  let d = `M${pt(r1 - c, o0)}Q${pt(r1, o0)} ${pt(r1, o0 + co)}A${n(r1)},${n(r1)} 0 ${big(o0 + co, o1 - co)} 1 ${pt(r1, o1 - co)}Q${pt(r1, o1)} ${pt(r1 - c, o1)}`
  if (r0 < 0.5) d += 'L0,0Z'
  else d += `L${pt(r0 + ci, i1)}Q${pt(r0, i1)} ${pt(r0, i1 - cn)}A${n(r0)},${n(r0)} 0 ${big(i0 + cn, i1 - cn)} 0 ${pt(r0, i0 + cn)}Q${pt(r0, i0)} ${pt(r0 + ci, i0)}Z`
  return d
}

/** The curve a label runs along at radius `r`: clockwise in the upper half, the other way below so it isn't upside down */
export function labelCurve(a0: number, a1: number, r: number): string {
  const mid = (a0 + a1) / 2
  // Never a full turn (an arc's ends would meet) nor further than half a turn from the middle
  const half = Math.min((a1 - a0) / 2, Math.PI * 0.98)
  const below = Math.cos(mid) < -1e-9
  const big = half * 2 > Math.PI ? 1 : 0
  const [from, to] = below ? [mid + half, mid - half] : [mid - half, mid + half]
  return `M${pt(r, from)}A${n(r)},${n(r)} 0 ${big} ${below ? 0 : 1} ${pt(r, to)}`
}

/** Where a radial label goes: centered in the ring, reading outward on the right half and inward on the left */
export function labelSpoke(a0: number, a1: number, r0: number, r1: number): string {
  const mid = (a0 + a1) / 2
  const deg = (mid * 180) / Math.PI - 90
  return `rotate(${n(deg)})translate(${n((r0 + r1) / 2)},0)${mid > Math.PI ? 'rotate(180)' : ''}`
}

/** Whether a label fits whole along its arc, across its ring, or not at all */
export function arcLabelFit(text: string, a0: number, a1: number, r0: number, r1: number, mode: 'auto' | 'curved' | 'radial', size = 12): 'curved' | 'radial' | null {
  const w = textWidth(text, size)
  const thick = r1 - r0
  const sweep = a1 - a0
  if (mode !== 'radial' && thick >= size + 6 && Math.min(sweep, Math.PI * 1.9) * ((r0 + r1) / 2) >= w + 14) return 'curved'
  if (mode !== 'curved' && thick >= w + 10 && sweep * r0 >= size + 4) return 'radial'
  return null
}
