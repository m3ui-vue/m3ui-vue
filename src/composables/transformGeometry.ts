// The geometry of rotated rectangles and polygons, under MTransformBox and MImageAnnotator: corners and bounds,
// resizing a turned box without its opposite corner moving, alignment guides, limits, pinching, hit tests. Pure
// functions in whatever unit the caller uses, no Vue and no DOM. Angles are degrees, clockwise (y points down).

export interface Point2D { x: number; y: number }

/** An upright rectangle */
export interface TransformRect { x: number; y: number; width: number; height: number }

/**
 * A box as CSS lays it out: `x` / `y` are the top-left corner and `width` / `height` the size before turning, and
 * `rotation` (degrees, clockwise) turns it around its center. `flipX` / `flipY` mirror what's inside it
 */
export interface TransformBoxValue extends TransformRect {
  rotation?: number
  flipX?: boolean
  flipY?: boolean
}

/** A handle, by the box's own sides (before turning): `top` is the box's top even when it's upside down */
export type TransformHandle =
  | 'top' | 'right' | 'bottom' | 'left'
  | 'top-left' | 'top-right' | 'bottom-right' | 'bottom-left'

/** All eight, edges first so the corners end up on top */
export const TRANSFORM_HANDLES: readonly TransformHandle[] = [
  'top', 'right', 'bottom', 'left', 'top-left', 'top-right', 'bottom-right', 'bottom-left',
]

const EPS = 1e-6
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(lo, hi), Math.max(lo, v))

/** Which way a handle pulls: -1 left / up, 1 right / down, 0 not along that axis */
export function handleDirection(h: TransformHandle): { sx: -1 | 0 | 1; sy: -1 | 0 | 1 } {
  return {
    sx: h.endsWith('left') ? -1 : h.endsWith('right') ? 1 : 0,
    sy: h.startsWith('top') ? -1 : h.startsWith('bottom') ? 1 : 0,
  }
}

// ── Angles ──

/** An angle in (-180, 180] */
export function normalizeAngle(deg: number): number {
  const a = ((deg % 360) + 360) % 360
  return a > 180 ? a - 360 : a
}

// Exact at quarter turns, where cos(90°) = 6e-17 would leave the corners a hair off
function trig(deg: number): { c: number; s: number } {
  const a = ((deg % 360) + 360) % 360
  if (a === 0) return { c: 1, s: 0 }
  if (a === 90) return { c: 0, s: 1 }
  if (a === 180) return { c: -1, s: 0 }
  if (a === 270) return { c: 0, s: -1 }
  const r = (a * Math.PI) / 180
  return { c: Math.cos(r), s: Math.sin(r) }
}

/** `p` turned by `deg` around `center` (the origin by default) */
export function rotatePoint(p: Point2D, deg: number, center: Point2D = { x: 0, y: 0 }): Point2D {
  const { c, s } = trig(deg)
  const x = p.x - center.x
  const y = p.y - center.y
  return { x: center.x + x * c - y * s, y: center.y + x * s + y * c }
}

/** The angle from `a` to `b` */
export const angleBetween = (a: Point2D, b: Point2D) => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI

/** The multiple of `step` nearest to `deg` when it's within `tolerance` of it, else `deg` */
export function snapAngle(deg: number, step: number, tolerance = Infinity): number {
  if (!(step > 0)) return deg
  const near = Math.round(deg / step) * step
  return Math.abs(near - deg) <= tolerance ? near : deg
}

/** Whether the box's sides are parallel to the axes */
export function isUpright(rotation = 0): boolean {
  const r = Math.abs(rotation % 90)
  return r < EPS || 90 - r < EPS
}

// ── Boxes ──

export const boxCenter = (b: TransformRect): Point2D => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })

/** The box's four corners where they show, clockwise from its own top-left */
export function boxCorners(b: TransformBoxValue): [Point2D, Point2D, Point2D, Point2D] {
  const c = boxCenter(b)
  const at = (x: number, y: number) => rotatePoint({ x, y }, b.rotation ?? 0, c)
  return [at(b.x, b.y), at(b.x + b.width, b.y), at(b.x + b.width, b.y + b.height), at(b.x, b.y + b.height)]
}

/** The upright rectangle around a set of points */
export function pointsBounds(points: readonly Point2D[]): TransformRect {
  if (!points.length) return { x: 0, y: 0, width: 0, height: 0 }
  let x1 = Infinity
  let y1 = Infinity
  let x2 = -Infinity
  let y2 = -Infinity
  for (const p of points) {
    x1 = Math.min(x1, p.x)
    y1 = Math.min(y1, p.y)
    x2 = Math.max(x2, p.x)
    y2 = Math.max(y2, p.y)
  }
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 }
}

/** The upright rectangle a turned box takes up */
export function boxBounds(b: TransformBoxValue): TransformRect {
  if (!b.rotation) return { x: b.x, y: b.y, width: b.width, height: b.height }
  return pointsBounds(boxCorners(b))
}

/** Whether a point is on a turned box, `tolerance` around it included */
export function pointInBox(p: Point2D, b: TransformBoxValue, tolerance = 0): boolean {
  const l = rotatePoint(p, -(b.rotation ?? 0), boxCenter(b))
  return l.x >= b.x - tolerance && l.x <= b.x + b.width + tolerance && l.y >= b.y - tolerance && l.y <= b.y + b.height + tolerance
}

// ── Resizing ──

export interface BoxLimits {
  minWidth?: number
  maxWidth?: number
  minHeight?: number
  maxHeight?: number
}

export interface BoxResizeOptions extends BoxLimits {
  /** Width / height to keep */
  ratio?: number | null
  /** Both sides move, around the center */
  fromCenter?: boolean
  /** Dragging past the opposite side mirrors the box (`flipX` / `flipY`) instead of stopping at the smallest size */
  flip?: boolean
  /** Lines (in the parent's coordinates) the moving sides stick to within `threshold`, while the box is upright */
  lines?: { x: readonly number[]; y: readonly number[] }
  threshold?: number
  /** Sizes (turned boxes) or side positions (upright ones) go in multiples of this */
  grid?: number
}

/**
 * `start` with a new size (`w` / `h` may be negative: past the opposite side), its fixed point where it was: the
 * opposite corner for a corner, the middle of the opposite side for an edge, or the center
 */
function sized(start: TransformBoxValue, h: TransformHandle, w: number, hh: number, fromCenter: boolean): TransformBoxValue {
  const { sx, sy } = handleDirection(h)
  const rot = start.rotation ?? 0
  const c = boxCenter(start)
  let center = c
  if (!fromCenter) {
    const anchor = rotatePoint({ x: c.x - (sx * start.width) / 2, y: c.y - (sy * start.height) / 2 }, rot, c)
    const off = rotatePoint({ x: (sx * w) / 2, y: (sy * hh) / 2 }, rot)
    center = { x: anchor.x + off.x, y: anchor.y + off.y }
  }
  const out: TransformBoxValue = {
    ...start,
    x: center.x - Math.abs(w) / 2,
    y: center.y - Math.abs(hh) / 2,
    width: Math.abs(w),
    height: Math.abs(hh),
  }
  if (w < 0) out.flipX = !start.flipX
  if (hh < 0) out.flipY = !start.flipY
  return out
}

/**
 * The box after dragging one of its handles by `dx`, `dy` (in the parent's coordinates) from where it was in `start`.
 * The opposite corner or side stays exactly where it shows, whatever the rotation
 */
export function resizeBox(start: TransformBoxValue, handle: TransformHandle, dx: number, dy: number, o: BoxResizeOptions = {}): TransformBoxValue {
  const { sx, sy } = handleDirection(handle)
  const rot = start.rotation ?? 0
  const d = rotatePoint({ x: dx, y: dy }, -rot)
  const k = o.fromCenter ? 2 : 1
  const minW = Math.max(0, o.minWidth ?? 0)
  const minH = Math.max(0, o.minHeight ?? 0)
  const maxW = Math.max(minW, o.maxWidth ?? Infinity)
  const maxH = Math.max(minH, o.maxHeight ?? Infinity)
  const ratio = o.ratio && o.ratio > 0 && Number.isFinite(o.ratio) ? o.ratio : 0
  let w = start.width + sx * d.x * k
  let h = start.height + sy * d.y * k
  // Without `flip`, past the opposite side is just the smallest size
  if (!o.flip) {
    w = Math.max(0, w)
    h = Math.max(0, h)
  }

  // What each side sticks to, as the signed size that puts the side there (upright boxes)
  const upright = isUpright(rot)
  const snapSize = (axis: 'w' | 'h', size: number): { size: number; diff: number } | null => {
    const s = axis === 'w' ? sx : sy
    if (!s || !upright) return null
    const dir = rotatePoint(axis === 'w' ? { x: s, y: 0 } : { x: 0, y: s }, rot)
    const alongX = Math.abs(dir.x) > 0.5
    const sign = Math.sign(alongX ? dir.x : dir.y)
    const c = boxCenter(start)
    const c0 = alongX ? c.x : c.y
    const startSize = axis === 'w' ? start.width : start.height
    // The side shows at `base + sign * size / k`
    const base = o.fromCenter ? c0 : c0 - (sign * startSize) / 2
    const side = base + (sign * size) / k
    let best: { size: number; diff: number } | null = null
    for (const line of (alongX ? o.lines?.x : o.lines?.y) ?? []) {
      const diff = Math.abs(line - side)
      if (diff <= (o.threshold ?? 0) && (!best || diff < best.diff)) best = { size: (line - base) * sign * k, diff }
    }
    if (!best && o.grid && o.grid > 0) {
      const line = Math.round(side / o.grid) * o.grid
      best = { size: (line - base) * sign * k, diff: Math.abs(line - side) }
    }
    return best
  }
  const turnedGrid = (v: number) => (o.grid && o.grid > 0 && !upright ? Math.round(v / o.grid) * o.grid : v)
  const limit = (v: number, lo: number, hi: number) => (v < 0 ? -1 : 1) * clamp(Math.abs(v), lo, hi)

  if (ratio) {
    const byWidth = sx && sy
      ? Math.abs(Math.abs(w) / Math.max(EPS, start.width) - 1) >= Math.abs(Math.abs(h) / Math.max(EPS, start.height) - 1)
      : !!sx
    let lead = byWidth ? Math.abs(turnedGrid(w)) : Math.abs(turnedGrid(h)) * ratio
    // One degree of freedom left: the side nearest to a line wins it
    const a = snapSize('w', (w < 0 ? -1 : 1) * lead)
    const b = snapSize('h', ((h < 0 ? -1 : 1) * lead) / ratio)
    if (a && (!b || a.diff <= b.diff)) lead = Math.abs(a.size)
    else if (b) lead = Math.abs(b.size) * ratio
    const lo = Math.max(minW, minH * ratio)
    lead = clamp(lead, lo, Math.max(lo, Math.min(maxW, maxH * ratio)))
    return sized(start, handle, (w < 0 ? -1 : 1) * lead, ((h < 0 ? -1 : 1) * lead) / ratio, !!o.fromCenter)
  }
  if (sx) w = limit(snapSize('w', w)?.size ?? turnedGrid(w), minW, maxW)
  if (sy) h = limit(snapSize('h', h)?.size ?? turnedGrid(h), minH, maxH)
  return sized(start, handle, w, h, !!o.fromCenter)
}

// ── Limits ──

/** Whether the turned box is all inside `area` */
export function boxInside(b: TransformBoxValue, area: TransformRect, tolerance = 1e-3): boolean {
  const r = boxBounds(b)
  return r.x >= area.x - tolerance && r.y >= area.y - tolerance &&
    r.x + r.width <= area.x + area.width + tolerance && r.y + r.height <= area.y + area.height + tolerance
}

/** `b` moved the least that puts it inside `area`; on an axis where it doesn't fit, centered on it */
export function keepInside<T extends TransformBoxValue>(b: T, area: TransformRect): T {
  const r = boxBounds(b)
  const shift = (pos: number, size: number, lo: number, len: number) =>
    size > len + EPS ? lo + (len - size) / 2 - pos : clamp(pos, lo, lo + len - size) - pos
  const dx = shift(r.x, r.width, area.x, area.width)
  const dy = shift(r.y, r.height, area.y, area.height)
  return dx || dy ? { ...b, x: b.x + dx, y: b.y + dy } : b
}

/**
 * The most of a resize that stays inside `area`: from `start` (which fits) toward `next`. Each side goes on by itself
 * once the other has reached the edge, so a corner slides along it; with `locked` proportions both stop together
 */
export function limitResize(
  start: TransformBoxValue, next: TransformBoxValue, handle: TransformHandle, area: TransformRect,
  o: { fromCenter?: boolean; locked?: boolean } = {},
): TransformBoxValue {
  if (boxInside(next, area) || !boxInside(start, area)) return next
  const w0 = start.width
  const h0 = start.height
  const w1 = next.width * (!!next.flipX !== !!start.flipX ? -1 : 1)
  const h1 = next.height * (!!next.flipY !== !!start.flipY ? -1 : 1)
  const at = (tw: number, th: number) => sized(start, handle, w0 + (w1 - w0) * tw, h0 + (h1 - h0) * th, !!o.fromCenter)
  const search = (from: number, f: (t: number) => TransformBoxValue) => {
    if (boxInside(f(1), area)) return 1
    let lo = from
    let hi = 1
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2
      if (boxInside(f(mid), area, 0)) lo = mid
      else hi = mid
    }
    return lo
  }
  const t = search(0, (v) => at(v, v))
  if (o.locked) return at(t, t)
  const tw = search(t, (v) => at(v, t))
  return at(tw, search(t, (v) => at(tw, v)))
}

// ── Alignment guides ──

/** A line two boxes line up on: `axis: 'x'` is a vertical line at x = `position`, drawn from `from` to `to` */
export interface AlignmentGuide { axis: 'x' | 'y'; position: number; from: number; to: number }

const edges = (r: TransformRect, axis: 'x' | 'y') =>
  axis === 'x' ? [r.x, r.x + r.width / 2, r.x + r.width] : [r.y, r.y + r.height / 2, r.y + r.height]

/** The lines `targets` offer: their sides and centers */
export function guideLines(targets: readonly TransformRect[]): { x: number[]; y: number[] } {
  return { x: targets.flatMap((r) => edges(r, 'x')), y: targets.flatMap((r) => edges(r, 'y')) }
}

/** How far to move `rect` so its nearest side or center sits on a target's, 0 where none is within `threshold` */
export function snapToTargets(rect: TransformRect, targets: readonly TransformRect[], threshold: number): { dx: number; dy: number } {
  const best = (axis: 'x' | 'y') => {
    let d = 0
    let dist = Infinity
    for (const t of targets) {
      for (const line of edges(t, axis)) {
        for (const e of edges(rect, axis)) {
          const v = line - e
          if (Math.abs(v) <= threshold && Math.abs(v) < dist) {
            d = v
            dist = Math.abs(v)
          }
        }
      }
    }
    return d
  }
  return { dx: best('x'), dy: best('y') }
}

/** The lines `rect` shares with the targets as it is now, each long enough to reach every box on it */
export function alignmentGuides(rect: TransformRect, targets: readonly TransformRect[], tolerance = 0.01): AlignmentGuide[] {
  const found: AlignmentGuide[] = []
  for (const axis of ['x', 'y'] as const) {
    const [pos, len] = axis === 'x' ? (['y', 'height'] as const) : (['x', 'width'] as const)
    for (const e of edges(rect, axis)) {
      let from = rect[pos]
      let to = rect[pos] + rect[len]
      let hit = false
      for (const t of targets) {
        if (!edges(t, axis).some((line) => Math.abs(line - e) <= tolerance)) continue
        hit = true
        from = Math.min(from, t[pos])
        to = Math.max(to, t[pos] + t[len])
      }
      if (hit && !found.some((g) => g.axis === axis && Math.abs(g.position - e) <= tolerance)) found.push({ axis, position: e, from, to })
    }
  }
  return found
}

// ── Two fingers ──

export interface PinchOptions extends BoxLimits { scale?: boolean; rotate?: boolean; rotationSnap?: number; rotationTolerance?: number }

/** The box under two fingers that went from `a0`, `b0` to `a`, `b`: scaled, turned and moved with them */
export function pinchBox(start: TransformBoxValue, a0: Point2D, b0: Point2D, a: Point2D, b: Point2D, o: PinchOptions = {}): TransformBoxValue {
  const m0 = { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 }
  const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  const w = Math.max(EPS, start.width)
  const h = Math.max(EPS, start.height)
  const lo = Math.max((o.minWidth ?? 0) / w, (o.minHeight ?? 0) / h)
  const hi = Math.max(lo, Math.min((o.maxWidth ?? Infinity) / w, (o.maxHeight ?? Infinity) / h))
  const k = o.scale === false ? 1 : clamp(Math.hypot(b.x - a.x, b.y - a.y) / (Math.hypot(b0.x - a0.x, b0.y - a0.y) || 1), lo, hi)
  const rot0 = start.rotation ?? 0
  const rotation = o.rotate === false
    ? rot0
    : normalizeAngle(snapAngle(rot0 + normalizeAngle(angleBetween(a, b) - angleBetween(a0, b0)), o.rotationSnap ?? 0, o.rotationTolerance))
  const c = boxCenter(start)
  const v = rotatePoint({ x: (c.x - m0.x) * k, y: (c.y - m0.y) * k }, rotation - rot0)
  const width = start.width * k
  const height = start.height * k
  return { ...start, x: m.x + v.x - width / 2, y: m.y + v.y - height / 2, width, height, rotation }
}

// ── Cursors ──

/** The CSS cursor of a side or corner facing `deg` (0 is right, 90 down) once the box has turned */
export function resizeCursorAt(deg: number): string {
  const a = ((Math.round(deg / 45) % 4) + 4) % 4
  return ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][a]!
}
/** Which way each handle faces before turning */
export const HANDLE_ANGLE: Record<TransformHandle, number> = {
  right: 0, 'bottom-right': 45, bottom: 90, 'bottom-left': 135, left: 180, 'top-left': 225, top: 270, 'top-right': 315,
}

// ── Polygons and paths ──

/** The area inside a polygon (0 for fewer than 3 points) */
export function polygonArea(points: readonly Point2D[]): number {
  let sum = 0
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) sum += points[j]!.x * points[i]!.y - points[i]!.x * points[j]!.y
  return Math.abs(sum) / 2
}

/** Whether a point is inside a polygon (even-odd) */
export function pointInPolygon(p: Point2D, points: readonly Point2D[]): boolean {
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i]!
    const b = points[j]!
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

/** How far `p` is from the segment `a`–`b` */
export function segmentDistance(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = dx * dx + dy * dy
  const t = len ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / len, 0, 1) : 0
  return Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y)
}

/** How far `p` is from a line of points (`closed`: the last one joins the first) */
export function pathDistance(p: Point2D, points: readonly Point2D[], closed = false): number {
  if (!points.length) return Infinity
  let best = Math.hypot(points[0]!.x - p.x, points[0]!.y - p.y)
  for (let i = 1; i < points.length; i++) best = Math.min(best, segmentDistance(p, points[i - 1]!, points[i]!))
  if (closed && points.length > 2) best = Math.min(best, segmentDistance(p, points[points.length - 1]!, points[0]!))
  return best
}

/** A hand-drawn line with the points that don't change its shape by more than `tolerance` left out (Douglas–Peucker) */
export function simplifyPath(points: readonly Point2D[], tolerance: number): Point2D[] {
  if (points.length < 3) return [...points]
  const keep = new Uint8Array(points.length)
  keep[0] = keep[points.length - 1] = 1
  // A stack instead of recursion: a long scribble has thousands of points
  const stack: [number, number][] = [[0, points.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()!
    let far = 0
    let at = -1
    for (let i = a + 1; i < b; i++) {
      const d = segmentDistance(points[i]!, points[a]!, points[b]!)
      if (d > far) {
        far = d
        at = i
      }
    }
    if (at > 0 && far > tolerance) {
      keep[at] = 1
      stack.push([a, at], [at, b])
    }
  }
  return points.filter((_, i) => keep[i])
}
