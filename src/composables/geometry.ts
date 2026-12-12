// The construction engine under MGeometryBoard, without dependencies: a construction is a list of objects (free
// points, and things defined from other objects: midpoints, intersections, segments, lines, rays, circles,
// polygons, perpendicular and parallel lines). `solveGeometry` works out where everything is, in dependency order, so
// moving a free point moves whatever depends on it. Plain JSON in, plain shapes out.

interface GeoBase {
  id: string
  /** Shown beside it (points: A, B…; others: a, b…) */
  label?: string
  /** An M3 color role or a CSS color */
  color?: string
  hidden?: boolean
}

export type GeoObject =
  | (GeoBase & { type: 'point'; x: number; y: number; /** Can't be dragged */ fixed?: boolean })
  | (GeoBase & { type: 'midpoint'; of: [string, string] })
  /** Where two lines / circles meet; `index` picks one of two crossings (0 or 1) */
  | (GeoBase & { type: 'intersection'; of: [string, string]; index?: 0 | 1 })
  | (GeoBase & { type: 'segment' | 'line' | 'ray'; points: [string, string] })
  | (GeoBase & { type: 'circle'; center: string; through: string })
  | (GeoBase & { type: 'polygon'; points: string[] })
  /** The line through `point` perpendicular / parallel to `line` (a segment, line, ray or another such line) */
  | (GeoBase & { type: 'perpendicular' | 'parallel'; line: string; point: string })

export type GeoObjectType = GeoObject['type']

export type GeoShape =
  | { kind: 'point'; x: number; y: number }
  /** Through (x1, y1) and (x2, y2): the segment between them, the ray from the first, or the whole line */
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; mode: 'segment' | 'line' | 'ray' }
  | { kind: 'circle'; cx: number; cy: number; r: number }
  | { kind: 'polygon'; points: Array<[number, number]> }

/** Where each object is; an object that can't be placed (two parallel lines' intersection) is missing */
export type GeoSolution = Map<string, GeoShape>

const EPS = 1e-12

/** What an object is built from */
export function geoDependencies(o: GeoObject): string[] {
  switch (o.type) {
    case 'point': return []
    case 'midpoint': case 'intersection': return [...o.of]
    case 'segment': case 'line': case 'ray': return [...o.points]
    case 'circle': return [o.center, o.through]
    case 'polygon': return [...o.points]
    case 'perpendicular': case 'parallel': return [o.line, o.point]
  }
}

/** The object and everything built on it, directly or not (what deleting it takes along) */
export function geoDependents(objects: GeoObject[], id: string): Set<string> {
  const out = new Set([id])
  let grew = true
  while (grew) {
    grew = false
    for (const o of objects) {
      if (out.has(o.id)) continue
      if (geoDependencies(o).some((d) => out.has(d))) { out.add(o.id); grew = true }
    }
  }
  return out
}

type Line = Extract<GeoShape, { kind: 'line' }>
type Circle = Extract<GeoShape, { kind: 'circle' }>

/** Parameter range of a line's points (t = 0 at the first point, 1 at the second) */
const inRange = (l: Line, t: number) => (l.mode === 'segment' ? t >= -1e-9 && t <= 1 + 1e-9 : l.mode === 'ray' ? t >= -1e-9 : true)

export function intersectLines(a: Line, b: Line): Array<[number, number]> {
  const dx1 = a.x2 - a.x1, dy1 = a.y2 - a.y1, dx2 = b.x2 - b.x1, dy2 = b.y2 - b.y1
  const den = dx1 * dy2 - dy1 * dx2
  if (Math.abs(den) < EPS) return []
  const t = ((b.x1 - a.x1) * dy2 - (b.y1 - a.y1) * dx2) / den
  const u = ((b.x1 - a.x1) * dy1 - (b.y1 - a.y1) * dx1) / den
  if (!inRange(a, t) || !inRange(b, u)) return []
  return [[a.x1 + t * dx1, a.y1 + t * dy1]]
}

export function intersectLineCircle(l: Line, c: Circle): Array<[number, number]> {
  const dx = l.x2 - l.x1, dy = l.y2 - l.y1
  const fx = l.x1 - c.cx, fy = l.y1 - c.cy
  const A = dx * dx + dy * dy
  if (A < EPS) return []
  const B = 2 * (fx * dx + fy * dy)
  const C = fx * fx + fy * fy - c.r * c.r
  const disc = B * B - 4 * A * C
  if (disc < -EPS) return []
  const s = Math.sqrt(Math.max(0, disc))
  // Ordered along the line, so index 0 / 1 stay put as things move
  return [(-B - s) / (2 * A), (-B + s) / (2 * A)].filter((t) => inRange(l, t)).map((t) => [l.x1 + t * dx, l.y1 + t * dy])
}

export function intersectCircles(a: Circle, b: Circle): Array<[number, number]> {
  const dx = b.cx - a.cx, dy = b.cy - a.cy
  const d = Math.hypot(dx, dy)
  if (d < EPS || d > a.r + b.r + 1e-9 || d < Math.abs(a.r - b.r) - 1e-9) return []
  const along = (a.r * a.r - b.r * b.r + d * d) / (2 * d)
  const h = Math.sqrt(Math.max(0, a.r * a.r - along * along))
  const mx = a.cx + (along * dx) / d, my = a.cy + (along * dy) / d
  // Left then right of the line between the centers
  return [[mx - (h * dy) / d, my + (h * dx) / d], [mx + (h * dy) / d, my - (h * dx) / d]]
}

/** Works out every object's shape, in dependency order (cycles and missing references leave objects out) */
export function solveGeometry(objects: GeoObject[]): GeoSolution {
  const byId = new Map(objects.map((o) => [o.id, o]))
  const out: GeoSolution = new Map()
  const visiting = new Set<string>()
  const done = new Set<string>()

  const point = (id: string): [number, number] | null => {
    const s = solve(id)
    return s?.kind === 'point' ? [s.x, s.y] : null
  }
  const lineOf = (id: string): Line | null => { const s = solve(id); return s?.kind === 'line' ? s : null }

  function compute(o: GeoObject): GeoShape | null {
    switch (o.type) {
      case 'point':
        return Number.isFinite(o.x) && Number.isFinite(o.y) ? { kind: 'point', x: o.x, y: o.y } : null
      case 'midpoint': {
        const a = point(o.of[0]), b = point(o.of[1])
        return a && b ? { kind: 'point', x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 } : null
      }
      case 'segment': case 'line': case 'ray': {
        const a = point(o.points[0]), b = point(o.points[1])
        if (!a || !b || (Math.abs(a[0] - b[0]) < EPS && Math.abs(a[1] - b[1]) < EPS && o.type !== 'segment')) return null
        return { kind: 'line', x1: a[0], y1: a[1], x2: b[0], y2: b[1], mode: o.type }
      }
      case 'circle': {
        const c = point(o.center), p = point(o.through)
        return c && p ? { kind: 'circle', cx: c[0], cy: c[1], r: Math.hypot(p[0] - c[0], p[1] - c[1]) } : null
      }
      case 'polygon': {
        const pts = o.points.map(point)
        return pts.length >= 3 && pts.every(Boolean) ? { kind: 'polygon', points: pts as Array<[number, number]> } : null
      }
      case 'perpendicular': case 'parallel': {
        const l = lineOf(o.line), p = point(o.point)
        if (!l || !p) return null
        let dx = l.x2 - l.x1, dy = l.y2 - l.y1
        const len = Math.hypot(dx, dy)
        if (len < EPS) return null
        dx /= len; dy /= len
        if (o.type === 'perpendicular') [dx, dy] = [-dy, dx]
        return { kind: 'line', x1: p[0], y1: p[1], x2: p[0] + dx, y2: p[1] + dy, mode: 'line' }
      }
      case 'intersection': {
        const a = solve(o.of[0]), b = solve(o.of[1])
        if (!a || !b) return null
        let hits: Array<[number, number]> = []
        if (a.kind === 'line' && b.kind === 'line') hits = intersectLines(a, b)
        else if (a.kind === 'line' && b.kind === 'circle') hits = intersectLineCircle(a, b)
        else if (a.kind === 'circle' && b.kind === 'line') hits = intersectLineCircle(b, a)
        else if (a.kind === 'circle' && b.kind === 'circle') hits = intersectCircles(a, b)
        const h = hits[o.index ?? 0]
        return h ? { kind: 'point', x: h[0], y: h[1] } : null
      }
    }
  }

  function solve(id: string): GeoShape | undefined {
    if (done.has(id)) return out.get(id)
    const o = byId.get(id)
    if (!o || visiting.has(id)) return undefined
    visiting.add(id)
    const s = compute(o)
    visiting.delete(id)
    done.add(id)
    if (s) out.set(id, s)
    return s ?? undefined
  }

  for (const o of objects) solve(o.id)
  return out
}

/** How many crossings two shapes can have (for the intersection tool: one for two lines, two otherwise) */
export function geoCrossings(a: GeoShape, b: GeoShape): number {
  if (a.kind === 'line' && b.kind === 'line') return 1
  if ((a.kind === 'line' || a.kind === 'circle') && (b.kind === 'line' || b.kind === 'circle')) return 2
  return 0
}

/** Distance from (x, y) to a shape's outline, in plot units */
export function geoDistance(s: GeoShape, x: number, y: number): number {
  switch (s.kind) {
    case 'point': return Math.hypot(x - s.x, y - s.y)
    case 'circle': return Math.abs(Math.hypot(x - s.cx, y - s.cy) - s.r)
    case 'line': {
      const dx = s.x2 - s.x1, dy = s.y2 - s.y1
      const L = dx * dx + dy * dy
      let t = L ? ((x - s.x1) * dx + (y - s.y1) * dy) / L : 0
      if (s.mode === 'segment') t = Math.max(0, Math.min(1, t))
      else if (s.mode === 'ray') t = Math.max(0, t)
      return Math.hypot(x - (s.x1 + t * dx), y - (s.y1 + t * dy))
    }
    case 'polygon': {
      let best = Infinity
      for (let i = 0; i < s.points.length; i++) {
        const [x1, y1] = s.points[i]!, [x2, y2] = s.points[(i + 1) % s.points.length]!
        best = Math.min(best, geoDistance({ kind: 'line', x1, y1, x2, y2, mode: 'segment' }, x, y))
      }
      return best
    }
  }
}

/** Area of a polygon (shoelace), always positive */
export function polygonArea(points: Array<[number, number]>): number {
  let a = 0
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i]!, [x2, y2] = points[(i + 1) % points.length]!
    a += x1 * y2 - x2 * y1
  }
  return Math.abs(a) / 2
}

/** The next free label: points A, B, …, Z, A₁…; others a, b, … */
export function nextGeoLabel(objects: GeoObject[], kind: 'point' | 'other'): string {
  const used = new Set(objects.map((o) => o.label).filter(Boolean))
  const letters = kind === 'point' ? 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' : 'fghjklmnpqrstuvwxyzabcde'
  for (let n = 0; n < 100; n++) {
    for (const l of letters) {
      const label = n ? `${l}${String(n).replace(/\d/g, (d) => '₀₁₂₃₄₅₆₇₈₉'[+d]!)}` : l
      if (!used.has(label)) return label
    }
  }
  return '?'
}

/** A new id not used yet: p1, p2… (points) or o1, o2… */
export function nextGeoId(objects: GeoObject[], prefix: string): string {
  const used = new Set(objects.map((o) => o.id))
  for (let n = 1; ; n++) if (!used.has(`${prefix}${n}`)) return `${prefix}${n}`
}
