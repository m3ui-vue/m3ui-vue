// Graph theory helpers under MGraph, without dependencies: layouts (force-directed, circular; MGraph also borrows
// MFlow's layered and tree layouts) and shortest paths. Pure functions over nodes and edges.

export interface GraphNode {
  id: string
  label?: string
  /** Center, in graph px; set by the layout when missing (and written back after a drag, v-model:nodes) */
  x?: number
  y?: number
  /** An M3 color role or a CSS color */
  color?: string
  /** The layout leaves it where it is */
  fixed?: boolean
}

export interface GraphEdge {
  source: string
  target: string
  /** A number on the edge; shortest paths add these up (default 1) */
  weight?: number
  /** Text on the edge instead of the weight */
  label?: string
  /** An arrow toward `target`; by default MGraph's `directed` */
  directed?: boolean
  color?: string
}

export type GraphPositions = Record<string, { x: number; y: number }>

/** An edge drawn between two circles: the stroke, its arrowhead and where its label goes */
export interface GraphEdgeGeometry {
  /** SVG path of the stroke */
  d: string
  /** SVG path of the arrowhead ('' when undirected) */
  head: string
  /** Label anchor */
  lx: number
  ly: number
}

/**
 * The shape of an edge between circles of radius `r` centered at `a` and `b` (MGraph, MAutomaton): a straight line,
 * a curve bent to one side (`bend`, a fraction of the length: so both directions of a pair show), or a loop above
 * the node when `a` is `b`. The ends stop at the circles; `directed` adds a closed arrowhead at `b`.
 */
export function graphEdgeGeometry(
  a: { x: number; y: number },
  b: { x: number; y: number },
  r: number,
  opts: { directed?: boolean; bend?: number; self?: boolean; arrow?: (x: number, y: number, angle: number, size: number) => string; rb?: number } = {},
): GraphEdgeGeometry {
  const arrow = opts.arrow
  // The target's radius, when the circles differ
  const rb = opts.rb ?? r
  const directed = !!opts.directed && !!arrow
  if (opts.self ?? (a.x === b.x && a.y === b.y)) {
    // A loop above the node
    const lr = r * 0.75
    const cy = a.y - r - lr * 0.6
    const d = `M${a.x - r * 0.55},${a.y - r * 0.8} A${lr},${lr} 0 1 1 ${a.x + r * 0.55},${a.y - r * 0.8}`
    const head = directed ? arrow!(a.x + r * 0.55, a.y - r * 0.8, Math.PI * 0.6, 9) : ''
    return { d, head, lx: a.x, ly: cy - lr - 4 }
  }
  const dx = b.x - a.x, dy = b.y - a.y
  const len = Math.hypot(dx, dy) || 1
  const ux = dx / len, uy = dy / len
  const bend = opts.bend ?? 0
  if (!bend) {
    const x1 = a.x + ux * r, y1 = a.y + uy * r
    const x2 = b.x - ux * (rb + (directed ? 2 : 0)), y2 = b.y - uy * (rb + (directed ? 2 : 0))
    const head = directed ? arrow!(x2, y2, Math.atan2(uy, ux), 10) : ''
    return { d: `M${x1},${y1}L${x2},${y2}`, head, lx: (a.x + b.x) / 2, ly: (a.y + b.y) / 2 }
  }
  // Quadratic curve through a control point off the middle; the ends leave the circles along the curve
  const mx = (a.x + b.x) / 2 - uy * len * bend, my = (a.y + b.y) / 2 + ux * len * bend
  const sa = Math.atan2(my - a.y, mx - a.x), sb = Math.atan2(my - b.y, mx - b.x)
  const x1 = a.x + Math.cos(sa) * r, y1 = a.y + Math.sin(sa) * r
  const x2 = b.x + Math.cos(sb) * (rb + 2), y2 = b.y + Math.sin(sb) * (rb + 2)
  const head = directed ? arrow!(x2, y2, sb + Math.PI, 10) : ''
  return { d: `M${x1},${y1}Q${mx},${my} ${x2},${y2}`, head, lx: (a.x + 2 * mx + b.x) / 4, ly: (a.y + 2 * my + b.y) / 4 }
}

/** A small seeded random generator (mulberry32), so a layout comes out the same every time */
function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Nodes evenly around a circle of `radius` (default: enough for `spacing` px between neighbors) */
export function layoutCircular(nodes: GraphNode[], options: { spacing?: number; radius?: number } = {}): GraphPositions {
  const n = nodes.length
  const r = options.radius ?? Math.max(60, ((options.spacing ?? 90) * n) / (2 * Math.PI))
  const out: GraphPositions = {}
  nodes.forEach((node, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(1, n)
    out[node.id] = { x: r * Math.cos(a), y: r * Math.sin(a) }
  })
  return out
}

export interface ForceOptions {
  /** Ideal edge length, px (default 110) */
  distance?: number
  iterations?: number
  /** Starting positions (default: the nodes' own x / y, else a circle) */
  initial?: GraphPositions
  /** Nodes that don't move */
  pinned?: Set<string>
  /** Largest move per step at the start, px (it cools to nothing) */
  temperature?: number
  seed?: number
}

/**
 * Fruchterman–Reingold: edges pull like springs, every pair pushes apart, a pull to the center keeps separate
 * pieces together, and each step's moves shrink as it cools. Deterministic for the same input
 */
export function layoutForce(nodes: GraphNode[], edges: GraphEdge[], options: ForceOptions = {}): GraphPositions {
  const k = options.distance ?? 110
  const iterations = options.iterations ?? 300
  const random = rng(options.seed ?? 1)
  const circle = layoutCircular(nodes, { spacing: k })
  const ids = nodes.map((n) => n.id)
  const index = new Map(ids.map((id, i) => [id, i]))
  const xs = new Float64Array(ids.length), ys = new Float64Array(ids.length)
  nodes.forEach((n, i) => {
    const p = options.initial?.[n.id] ?? (n.x != null && n.y != null ? { x: n.x, y: n.y } : circle[n.id]!)
    // A little jitter so nodes on top of each other can separate
    xs[i] = p.x + (random() - 0.5)
    ys[i] = p.y + (random() - 0.5)
  })
  const pinned = new Set([...(options.pinned ?? []), ...nodes.filter((n) => n.fixed).map((n) => n.id)])
  const links = edges.map((e) => [index.get(e.source), index.get(e.target)] as const).filter(([a, b]) => a != null && b != null && a !== b) as Array<[number, number]>
  let t = options.temperature ?? k
  const cool = t / (iterations + 1)
  const dx = new Float64Array(ids.length), dy = new Float64Array(ids.length)
  for (let it = 0; it < iterations; it++) {
    dx.fill(0); dy.fill(0)
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        let ddx = xs[i]! - xs[j]!, ddy = ys[i]! - ys[j]!
        let d2 = ddx * ddx + ddy * ddy
        if (d2 < 0.01) { ddx = random() - 0.5; ddy = random() - 0.5; d2 = 0.01 }
        const f = (k * k) / d2
        dx[i]! += ddx * f; dy[i]! += ddy * f
        dx[j]! -= ddx * f; dy[j]! -= ddy * f
      }
    }
    for (const [a, b] of links) {
      const ddx = xs[a]! - xs[b]!, ddy = ys[a]! - ys[b]!
      const d = Math.hypot(ddx, ddy) || 0.01
      const f = d / k
      dx[a]! -= ddx * f; dy[a]! -= ddy * f
      dx[b]! += ddx * f; dy[b]! += ddy * f
    }
    for (let i = 0; i < ids.length; i++) {
      if (pinned.has(ids[i]!)) continue
      // Gravity toward the origin
      dx[i]! -= xs[i]! * 0.02; dy[i]! -= ys[i]! * 0.02
      const d = Math.hypot(dx[i]!, dy[i]!)
      if (d > 0) {
        const step = Math.min(d, t)
        xs[i]! += (dx[i]! / d) * step
        ys[i]! += (dy[i]! / d) * step
      }
    }
    t = Math.max(0, t - cool)
  }
  const out: GraphPositions = {}
  ids.forEach((id, i) => { out[id] = { x: xs[i]!, y: ys[i]! } })
  return out
}

/**
 * The shortest path between two nodes (Dijkstra; weights default to 1, negative ones count as 0), as node ids from
 * `from` to `to`, with its total; null when `to` can't be reached. Edges go both ways unless directed
 */
export function graphShortestPath(
  nodes: GraphNode[], edges: GraphEdge[], from: string, to: string, options: { directed?: boolean } = {},
): { path: string[]; distance: number } | null {
  const adj = new Map<string, Array<[string, number]>>(nodes.map((n) => [n.id, []]))
  for (const e of edges) {
    const w = Math.max(0, e.weight ?? 1)
    adj.get(e.source)?.push([e.target, w])
    if (!(e.directed ?? options.directed)) adj.get(e.target)?.push([e.source, w])
  }
  if (!adj.has(from) || !adj.has(to)) return null
  const dist = new Map<string, number>([[from, 0]])
  const prev = new Map<string, string>()
  const done = new Set<string>()
  while (true) {
    let u: string | null = null, best = Infinity
    for (const [id, d] of dist) if (!done.has(id) && d < best) { best = d; u = id }
    if (u == null) return null
    if (u === to) break
    done.add(u)
    for (const [v, w] of adj.get(u) ?? []) {
      const nd = best + w
      if (nd < (dist.get(v) ?? Infinity)) { dist.set(v, nd); prev.set(v, u) }
    }
  }
  const path = [to]
  while (path[0] !== from) path.unshift(prev.get(path[0]!)!)
  return { path, distance: dist.get(to)! }
}

/** Each node's number of edges (a self loop counts twice) */
export function graphDegrees(nodes: GraphNode[], edges: GraphEdge[]): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(nodes.map((n) => [n.id, 0]))
  for (const e of edges) {
    if (e.source in out) out[e.source]!++
    if (e.target in out) out[e.target]!++
  }
  return out
}
