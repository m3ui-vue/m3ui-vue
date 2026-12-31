// Orthogonal routes that go around boxes, for MFlow's `routing="avoid"` and for edges of your own
// (`getAvoidingRoute`). Pure functions, in flow coordinates.
//
// One edge: the plain step route when nothing is in its way; otherwise the cheapest walk over a small grid whose
// lines run a margin away from the boxes in the way. Boxes join that grid only once a route runs into them, so it
// stays small however many nodes there are.
import { cleanPoints, pointsToRoute, smoothStepPoints, type FlowEdgePathParams, type FlowPosition } from './flowPaths'

/** A box in flow coordinates */
export interface FlowRect { x: number; y: number; width: number; height: number }

type Pt = [number, number]
type Ends = Required<FlowEdgePathParams>

export interface FlowAvoidOptions extends FlowEdgePathParams {
  /** The boxes to go around. The ones the edge leaves from and arrives at may be among them */
  obstacles: FlowRect[]
  /** How far from the boxes it runs, px (default 20). In a gap too narrow for it, as far as there's room */
  margin?: number
}

const NORMAL: Record<FlowPosition, Pt> = { top: [0, -1], right: [1, 0], bottom: [0, 1], left: [-1, 0] }
const EPS = 0.01
/** A corner costs as much as this many px more of wire */
const BEND = 60
/** What a px along the bundle's own wires costs: they share a run as long as it's worth it */
const SHARED = 0.12

/** Whether an axis-aligned segment goes through a box grown by `grow` (running along its rim isn't through it) */
function crosses(a: Pt, b: Pt, o: FlowRect, grow: number) {
  return Math.min(a[0], b[0]) < o.x + o.width + grow - EPS && Math.max(a[0], b[0]) > o.x - grow + EPS
    && Math.min(a[1], b[1]) < o.y + o.height + grow - EPS && Math.max(a[1], b[1]) > o.y - grow + EPS
}
/** Whether an end is on a box, or in it */
const onBox = (p: Pt, o: FlowRect) => p[0] >= o.x - 1 && p[0] <= o.x + o.width + 1 && p[1] >= o.y - 1 && p[1] <= o.y + o.height + 1
/**
 * The boxes a polyline runs through. The legs at the ends touch the boxes they belong to (a handle sits on, or a bit
 * inside, its side), so each skips the box its end is on
 */
function hits(pts: Pt[], obstacles: FlowRect[], grow: number): number[] {
  const out: number[] = []
  const last = pts.length - 1
  obstacles.forEach((o, k) => {
    for (let i = 0; i < last; i++) {
      if (i === 0 && onBox(pts[0]!, o)) continue
      if (i === last - 1 && onBox(pts[last]!, o)) continue
      if (crosses(pts[i]!, pts[i + 1]!, o, grow)) { out.push(k); return }
    }
  })
  return out
}

/** A run of wire already laid by an edge's bundle */
interface Wire { vertical: boolean; c: number; lo: number; hi: number }
function wiresOf(pts: Pt[]): Wire[] {
  const out: Wire[] = []
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1]!
    const [bx, by] = pts[i]!
    const vertical = Math.abs(ax - bx) < EPS
    out.push({ vertical, c: vertical ? ax : ay, lo: vertical ? Math.min(ay, by) : Math.min(ax, bx), hi: vertical ? Math.max(ay, by) : Math.max(ax, bx) })
  }
  return out
}

const sorted = (v: number[]) => v.sort((a, b) => a - b).filter((x, i, all) => i === 0 || x - all[i - 1]! > EPS)

/** The cheapest walk from one stub to the other over the lines around `boxes`, or null when there's no way through */
function walk(p: Ends, boxes: FlowRect[], margin: number, wires: Wire[], late: boolean): Pt[] | null {
  const ns = NORMAL[p.sourcePosition]
  const nt = NORMAL[p.targetPosition]
  // A handle may sit inside its box (by the border's width, or wherever a node puts it): the stubs reach past the side
  const stub = (x: number, y: number, n: Pt): Pt => {
    const inside = boxes.filter((o) => onBox([x, y], o)).map((o) => (n[0] > 0 ? o.x + o.width - x : n[0] < 0 ? x - o.x : n[1] > 0 ? o.y + o.height - y : y - o.y))
    const d = margin + Math.max(0, ...inside)
    return [x + n[0] * d, y + n[1] * d]
  }
  const s = stub(p.sourceX, p.sourceY, ns)
  const t = stub(p.targetX, p.targetY, nt)
  const xs = sorted([s[0], t[0], (p.sourceX + p.targetX) / 2, ...boxes.flatMap((o) => [o.x - margin, o.x + o.width + margin]), ...wires.map((w) => (w.vertical ? [w.c] : [w.lo, w.hi])).flat()])
  const ys = sorted([s[1], t[1], (p.sourceY + p.targetY) / 2, ...boxes.flatMap((o) => [o.y - margin, o.y + o.height + margin]), ...wires.map((w) => (w.vertical ? [w.lo, w.hi] : [w.c])).flat()])
  const W = xs.length
  const H = ys.length
  const at = (list: number[], v: number) => list.findIndex((x) => Math.abs(x - v) <= EPS)
  const start = at(ys, s[1]) * W + at(xs, s[0])
  const goal = at(ys, t[1]) * W + at(xs, t[0])
  const free = (a: Pt, b: Pt) => !boxes.some((o) => crosses(a, b, o, margin - 0.5))
  const shared = (a: Pt, b: Pt, vertical: boolean) => {
    const c = vertical ? a[0] : a[1]
    const lo = vertical ? Math.min(a[1], b[1]) : Math.min(a[0], b[0])
    const hi = vertical ? Math.max(a[1], b[1]) : Math.max(a[0], b[0])
    return wires.some((w) => w.vertical === vertical && Math.abs(w.c - c) < EPS && w.lo <= lo + EPS && w.hi >= hi - EPS)
  }
  // Directions: 0 right, 1 down, 2 left, 3 up. The state is a crossing and the way it was reached
  const DX = [1, 0, -1, 0]
  const DY = [0, 1, 0, -1]
  const dirOf = (n: Pt) => (n[0] > 0 ? 0 : n[0] < 0 ? 2 : n[1] > 0 ? 1 : 3)
  const first = dirOf(ns)
  const final = dirOf([-nt[0], -nt[1]])
  const cost = new Float64Array(W * H * 4).fill(Infinity)
  const from = new Int32Array(W * H * 4).fill(-1)
  const heap: [number, number][] = []
  const push = (c: number, state: number) => {
    let i = heap.push([c, state]) - 1
    while (i > 0) {
      const up = (i - 1) >> 1
      if (heap[up]![0] <= heap[i]![0]) break
      ;[heap[up], heap[i]] = [heap[i]!, heap[up]!]
      i = up
    }
  }
  const pop = () => {
    const top = heap[0]!
    const end = heap.pop()!
    if (heap.length) {
      heap[0] = end
      for (let i = 0; ;) {
        let m = i
        for (const k of [2 * i + 1, 2 * i + 2]) if (k < heap.length && heap[k]![0] < heap[m]![0]) m = k
        if (m === i) break
        ;[heap[m], heap[i]] = [heap[i]!, heap[m]!]
        i = m
      }
    }
    return top
  }
  // Among routes that cost the same: a bundle opens up late, near its targets; a lone edge turns halfway
  const turn = (x: number, y: number) => {
    const ds = Math.abs(x - s[0]) + Math.abs(y - s[1])
    const dt = Math.abs(x - t[0]) + Math.abs(y - t[1])
    return BEND + 0.001 * (late ? dt : Math.abs(ds - dt))
  }
  cost[start * 4 + first] = 0
  push(0, start * 4 + first)
  let end = -1
  while (heap.length) {
    const [c, state] = pop()
    if (c > cost[state]!) continue
    const cell = state >> 2
    const dir = state & 3
    if (cell === goal && dir === final) { end = state; break }
    const cx = cell % W
    const cy = (cell - cx) / W
    const a: Pt = [xs[cx]!, ys[cy]!]
    for (let d = 0; d < 4; d++) {
      if (((d + 2) & 3) === dir) continue
      if (d !== dir) {
        // Turning on the spot, so arriving at the end the right way round costs its corner too
        const next = cell * 4 + d
        const nc = c + turn(a[0], a[1])
        if (nc < cost[next]!) { cost[next] = nc; from[next] = state; push(nc, next) }
        continue
      }
      const nx = cx + DX[d]!
      const ny = cy + DY[d]!
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue
      const b: Pt = [xs[nx]!, ys[ny]!]
      if (!free(a, b)) continue
      const len = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1])
      const nc = c + (wires.length && shared(a, b, d % 2 === 1) ? len * SHARED : len)
      const next = (ny * W + nx) * 4 + d
      if (nc < cost[next]!) { cost[next] = nc; from[next] = state; push(nc, next) }
    }
  }
  if (end < 0) return null
  const pts: Pt[] = []
  for (let st = end; st >= 0; st = from[st]!) {
    const cell = st >> 2
    const x = cell % W
    pts.push([xs[x]!, ys[(cell - x) / W]!])
  }
  return cleanPoints([[p.sourceX, p.sourceY], ...pts.reverse(), [p.targetX, p.targetY]])
}

/** The corners of a route around the boxes, and which boxes shaped it */
function avoid(p: Ends, obstacles: FlowRect[], margin: number, wires: Wire[], bundled: boolean): { points: Pt[]; used: number[] } {
  const plain = smoothStepPoints(p)
  if (!bundled) {
    // Clear as it is. A bit of slack: a box a few px closer than the margin isn't worth a detour
    if (!hits(plain, obstacles, Math.min(margin, 8)).length) return { points: plain, used: [] }
  }
  // Gaps narrower than the margin asks for: try closer to the boxes before giving up
  for (const m of [margin, margin / 2, margin / 4]) {
    const used = new Set<number>()
    // The boxes around the ends always count: the legs have to clear them
    hits(plain, obstacles, m).forEach((k) => used.add(k))
    obstacles.forEach((o, k) => {
      if (onBox([p.sourceX, p.sourceY], o) || onBox([p.targetX, p.targetY], o)) used.add(k)
    })
    for (;;) {
      const points = walk(p, [...used].map((k) => obstacles[k]!), m, wires, bundled)
      if (!points) break
      const more = hits(points, obstacles, m - 0.5).filter((k) => !used.has(k))
      if (!more.length) return { points, used: [...used] }
      more.forEach((k) => used.add(k))
    }
  }
  return { points: plain, used: obstacles.map((_, k) => k) }
}

const ends = (p: FlowEdgePathParams): Ends => ({ ...p, sourcePosition: p.sourcePosition ?? 'bottom', targetPosition: p.targetPosition ?? 'top' })

/**
 * The `route` of a step edge that goes around `obstacles`, to give an edge as its `route` or draw with
 * `getRoutedPath`. When no way through is found it's the plain step route
 */
export function getAvoidingRoute(p: FlowAvoidOptions): number[] {
  const e = ends(p)
  return pointsToRoute(avoid(e, p.obstacles, p.margin ?? 20, [], false).points, e.sourcePosition, e.targetPosition)
}

// ── A whole graph (MFlow) ─────────────────────────────────────────────────────────────────────────────────

/** An edge to route: its ends, and the boxes it may go through (by id: the groups its ends are in) */
export interface RouteRequest {
  id: string
  ends: Ends
  /** Edges with the same source key may share a run */
  source: string
  bundle?: string
  /** Boxes that aren't in its way */
  through: ReadonlySet<string>
  /** A route of its own: it stays, and the others keep off it */
  fixed?: Pt[]
}
export interface RoutedEdge {
  points: Pt[]
  route: number[]
  /** A bundled edge's label goes on the part it runs alone */
  label?: Pt
}

interface Cached { key: string; points: Pt[]; used: [id: string, rect: string][] }
const rectKey = (o: FlowRect | undefined) => (o ? `${o.x},${o.y},${o.width},${o.height}` : '-')

/**
 * Routes a graph's edges, keeping what it found: an edge is routed again only when its ends moved, a box that shaped
 * its route did, or one now stands in its way. So dragging a node costs its own edges and the ones it gets in the
 * way of.
 */
export function createEdgeRouter() {
  const cache = new Map<string, Cached>()
  let routedCount = 0

  function one(r: RouteRequest, boxes: Map<string, FlowRect>, margin: number, wires: Wire[], context: string): Pt[] {
    const ids: string[] = []
    const rects: FlowRect[] = []
    for (const [id, o] of boxes) if (!r.through.has(id)) { ids.push(id); rects.push(o) }
    const key = `${Object.values(r.ends).join()}|${margin}|${context}`
    const old = cache.get(r.id)
    if (old && old.key === key) {
      const list = old.used
      const same = list.every(([id, k]) => !r.through.has(id) && rectKey(boxes.get(id)) === k)
      if (same && !hits(old.points, rects, Math.min(margin / 4, 8) - 0.5).some((k) => !list.some(([id]) => id === ids[k]))) return old.points
    }
    routedCount++
    const { points, used } = avoid(r.ends, rects, margin, wires, r.bundle !== undefined)
    cache.set(r.id, { key, points, used: used.map((k) => [ids[k]!, rectKey(rects[k])]) })
    return points
  }

  function route(requests: RouteRequest[], boxes: Map<string, FlowRect>, margin: number, gap: number): Map<string, RoutedEdge> {
    const out = new Map<string, Pt[]>()
    const bundles = new Map<string, RouteRequest[]>()
    const alive = new Set<string>()
    for (const r of requests) {
      alive.add(r.id)
      if (r.fixed) out.set(r.id, r.fixed)
      else if (r.bundle !== undefined) (bundles.get(r.bundle) ?? bundles.set(r.bundle, []).get(r.bundle)!).push(r)
      else out.set(r.id, one(r, boxes, margin, [], ''))
    }
    for (const id of [...cache.keys()]) if (!alive.has(id)) cache.delete(id)
    // A bundle: the edge that goes farthest lays the trunk, the others ride it as far as it helps
    const reach = (r: RouteRequest) => Math.abs(r.ends.sourceX - r.ends.targetX) + Math.abs(r.ends.sourceY - r.ends.targetY)
    for (const list of bundles.values()) {
      list.sort((a, b) => reach(b) - reach(a) || (a.id < b.id ? -1 : 1))
      const wires: Wire[] = []
      let context = ''
      for (const r of list) {
        const points = one(r, boxes, margin, wires, context)
        out.set(r.id, points)
        wires.push(...wiresOf(points))
        context += `;${points.join()}`
      }
    }
    const spaced = gap > 0 ? spread(requests, out, boxes, gap) : out
    const result = new Map<string, RoutedEdge>()
    for (const r of requests) {
      if (r.fixed) continue
      const points = spaced.get(r.id)!
      const siblings = r.bundle !== undefined ? bundles.get(r.bundle)! : []
      result.set(r.id, {
        points,
        route: pointsToRoute(points, r.ends.sourcePosition, r.ends.targetPosition),
        label: siblings.length > 1 ? aloneAt(points, siblings.filter((o) => o !== r).flatMap((o) => wiresOf(spaced.get(o.id)!))) : undefined,
      })
    }
    return result
  }
  return { route, /** How many edges were routed so far, for tests */ get routed() { return routedCount } }
}

/** The middle of the longest stretch a bundled edge runs by itself */
function aloneAt(pts: Pt[], others: Wire[]): Pt | undefined {
  let best: { a: Pt; b: Pt; len: number } | null = null
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1]!, pts[i]!]
    const vertical = Math.abs(a[0] - b[0]) < EPS
    const k = vertical ? 1 : 0
    const c = vertical ? a[0] : a[1]
    // What's left of the segment once the others' runs over it are taken out
    let parts: [number, number][] = [[Math.min(a[k], b[k]), Math.max(a[k], b[k])]]
    for (const w of others) {
      if (w.vertical !== vertical || Math.abs(w.c - c) > EPS) continue
      parts = parts.flatMap(([lo, hi]) => ([[lo, Math.min(hi, w.lo)], [Math.max(lo, w.hi), hi]] as [number, number][]).filter(([x, y]) => y - x > EPS))
    }
    for (const [lo, hi] of parts) if (!best || hi - lo > best.len) best = { a: vertical ? [c, lo] : [lo, c], b: vertical ? [c, hi] : [hi, c], len: hi - lo }
  }
  return best ? [(best.a[0] + best.b[0]) / 2, (best.a[1] + best.b[1]) / 2] : undefined
}

/**
 * Moves runs of different edges off each other when they'd lie on the same line, `gap` px at a time to either side,
 * where there's room between the boxes. A bundle moves as one; edges from the same source may share a run.
 */
function spread(requests: RouteRequest[], paths: Map<string, Pt[]>, boxes: Map<string, FlowRect>, gap: number): Map<string, Pt[]> {
  const out = new Map(paths)
  const units = new Map<string, RouteRequest[]>()
  for (const r of requests) {
    const key = r.fixed ? `f${r.id}` : r.bundle !== undefined ? `b${r.bundle}` : `e${r.id}`
    ;(units.get(key) ?? units.set(key, []).get(key)!).push(r)
  }
  const placed: (Wire & { unit: string; source: string })[] = []
  const place = (unit: string, list: RouteRequest[]) => { for (const r of list) for (const w of wiresOf(out.get(r.id)!)) placed.push({ ...w, unit, source: r.source }) }
  // What doesn't move first, then bundles, then the longest edges: the short ones fit around them
  const length = (list: RouteRequest[]) => Math.max(...list.map((r) => wiresOf(paths.get(r.id)!).reduce((n, w) => n + w.hi - w.lo, 0)))
  const rank = (k: string) => (k[0] === 'f' ? 0 : k[0] === 'b' ? 1 : 2)
  const order = [...units].map(([k, list]) => ({ k, list, len: length(list) })).sort((a, b) => rank(a.k) - rank(b.k) || b.len - a.len || (a.k < b.k ? -1 : 1))
  for (const { k, list } of order) {
    if (k[0] !== 'f') {
      const clash = (w: Wire, c: number, sources: Set<string>) => placed.some((o) =>
        o.vertical === w.vertical && !(sources.size === 1 && sources.has(o.source)) && Math.abs(o.c - c) < gap - EPS && Math.min(o.hi, w.hi) - Math.max(o.lo, w.lo) > 0.5)
      // The runs between corners, by the line they're on (the legs at the ends stay with their handles)
      const lines = new Map<string, { vertical: boolean; c: number }>()
      for (const r of list) wiresOf(out.get(r.id)!).slice(1, -1).forEach((w) => lines.set(`${w.vertical}${w.c.toFixed(2)}`, { vertical: w.vertical, c: w.c }))
      const sources = new Set(list.map((r) => r.source))
      for (const line of lines.values()) {
        const on = (w: Wire) => w.vertical === line.vertical && Math.abs(w.c - line.c) < EPS
        const runs = list.flatMap((r) => wiresOf(out.get(r.id)!).slice(1, -1).filter(on))
        if (!runs.some((w) => clash(w, line.c, sources))) continue
        for (let i = 1; i <= 16; i++) {
          const c = line.c + Math.ceil(i / 2) * gap * (i % 2 ? 1 : -1)
          if (runs.some((w) => clash(w, c, sources))) continue
          const moved = list.map((r) => shifted(r, out.get(r.id)!, line, c))
          if (moved.some((m, j) => m && !fits(list[j]!, m, boxes))) continue
          moved.forEach((m, j) => m && out.set(list[j]!.id, m))
          break
        }
      }
    }
    place(k, list)
  }
  return out
}
function shifted(r: RouteRequest, pts: Pt[], line: { vertical: boolean; c: number }, c: number): Pt[] | null {
  const k = line.vertical ? 0 : 1
  let changed = false
  const next = pts.map((p) => [p[0], p[1]] as Pt)
  for (let i = 1; i < pts.length - 2; i++) {
    if (Math.abs(pts[i]![k] - line.c) < EPS && Math.abs(pts[i + 1]![k] - line.c) < EPS) {
      next[i]![k] = c
      next[i + 1]![k] = c
      changed = true
    }
  }
  return changed ? next : null
}
/** Whether a moved route still leaves and arrives the right way round and keeps off the boxes */
function fits(r: RouteRequest, pts: Pt[], boxes: Map<string, FlowRect>) {
  const ns = NORMAL[r.ends.sourcePosition]
  const nt = NORMAL[r.ends.targetPosition]
  const [a, b] = [pts[0]!, pts[1]!]
  const [y, z] = [pts[pts.length - 2]!, pts[pts.length - 1]!]
  if ((b[0] - a[0]) * ns[0] + (b[1] - a[1]) * ns[1] < 8 || (y[0] - z[0]) * nt[0] + (y[1] - z[1]) * nt[1] < 12) return false
  return !hits(pts, [...boxes].filter(([id]) => !r.through.has(id)).map(([, o]) => o), 3).length
}
