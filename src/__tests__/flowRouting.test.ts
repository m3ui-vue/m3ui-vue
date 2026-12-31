import { describe, expect, it } from 'vitest'
import { createEdgeRouter, getAvoidingRoute, type FlowRect, type RouteRequest } from '../composables/flowRouting'
import { routePoints, smoothStepPoints } from '../composables/flowPaths'

const R = (x: number, y: number, width = 100, height = 60): FlowRect => ({ x, y, width, height })
const through = (pts: [number, number][], o: FlowRect) =>
  pts.slice(1).some((b, i) => {
    const a = pts[i]!
    return Math.min(a[0], b[0]) < o.x + o.width - 0.01 && Math.max(a[0], b[0]) > o.x + 0.01 && Math.min(a[1], b[1]) < o.y + o.height - 0.01 && Math.max(a[1], b[1]) > o.y + 0.01
  })
const orthogonal = (pts: [number, number][]) => pts.slice(1).every((b, i) => Math.abs(b[0] - pts[i]![0]) < 0.01 || Math.abs(b[1] - pts[i]![1]) < 0.01)
const LR = { sourcePosition: 'right', targetPosition: 'left' } as const

describe('getAvoidingRoute', () => {
  it('is the plain step route when nothing is in the way', () => {
    const p = { sourceX: 100, sourceY: 30, targetX: 400, targetY: 230, ...LR }
    const route = getAvoidingRoute({ ...p, obstacles: [R(0, 0), R(400, 200), R(0, 500)] })
    expect(routePoints({ ...p, route })).toEqual(smoothStepPoints(p))
  })

  it('goes around a box in the way, a margin off it', () => {
    const p = { sourceX: 100, sourceY: 30, targetX: 500, targetY: 30, ...LR }
    const wall = R(250, -20)
    const pts = routePoints({ ...p, route: getAvoidingRoute({ ...p, obstacles: [R(0, 0), wall, R(500, 0)], margin: 20 }) })
    expect(orthogonal(pts)).toBe(true)
    expect(through(pts, R(231, -39, 138, 98))).toBe(false)
    // The short way: under it (its bottom is 10 px below the wire, its top 50 above)
    expect(Math.max(...pts.map((q) => q[1]))).toBe(60)
  })

  it('leaves a handle that sits inside its box, as real ones do by the width of its border', () => {
    for (const inset of [1, 12]) {
      const p = { sourceX: 100 - inset, sourceY: 30, targetX: 500 + inset, targetY: 30, ...LR }
      const wall = R(250, 0)
      const pts = routePoints({ ...p, route: getAvoidingRoute({ ...p, obstacles: [R(0, 0), wall, R(500, 0)] }) })
      expect(through(pts, wall)).toBe(false)
    }
  })

  it('takes a gap narrower than the margin when it is the only way', () => {
    const p = { sourceX: 100, sourceY: 30, targetX: 500, targetY: 200, ...LR }
    const boxes = [R(0, 0), R(250, -5000, 100, 5080), R(250, 94, 100, 5000), R(500, 170)]
    const pts = routePoints({ ...p, route: getAvoidingRoute({ ...p, obstacles: boxes, margin: 20 }) })
    expect(boxes.slice(1, 3).some((o) => through(pts, o))).toBe(false)
  })

  it('never crosses a box over random graphs, from and to any side', () => {
    let seed = 7
    const rnd = (n: number) => { seed = (seed * 16807) % 2147483647; return seed % n }
    const sides = ['top', 'right', 'bottom', 'left'] as const
    for (let k = 0; k < 300; k++) {
      const boxes: FlowRect[] = []
      for (let i = 0; i < 12; i++) boxes.push(R((i % 4) * 240 + rnd(80), Math.floor(i / 4) * 180 + rnd(60)))
      const [a, b] = [rnd(12), rnd(12)]
      if (a === b) continue
      const end = (o: FlowRect, s: (typeof sides)[number]) => ({ x: o.x + (s === 'left' ? 0 : s === 'right' ? 100 : 50), y: o.y + (s === 'top' ? 0 : s === 'bottom' ? 60 : 30) })
      const [sp, tp] = [sides[rnd(4)]!, sides[rnd(4)]!]
      const [s, t] = [end(boxes[a]!, sp), end(boxes[b]!, tp)]
      const p = { sourceX: s.x, sourceY: s.y, sourcePosition: sp, targetX: t.x, targetY: t.y, targetPosition: tp }
      const pts = routePoints({ ...p, route: getAvoidingRoute({ ...p, obstacles: boxes }) })
      expect(orthogonal(pts)).toBe(true)
      boxes.forEach((o, i) => expect(through(pts, o), `case ${k} box ${i} ${JSON.stringify({ p, pts, o })}`).toBe(false))
    }
  })
})

const req = (id: string, sx: number, sy: number, tx: number, ty: number, extra: Partial<RouteRequest> = {}): RouteRequest => ({ id, ends: { sourceX: sx, sourceY: sy, targetX: tx, targetY: ty, ...LR }, source: id, through: new Set(), ...extra })

describe('createEdgeRouter', () => {
  it('routes again only what a moved box affects', () => {
    const router = createEdgeRouter()
    const boxes = new Map([['wall', R(250, 0)], ['far', R(250, 1000)]])
    const edges = [req('a', 100, 30, 500, 30), req('b', 100, 1030, 500, 1030), req('c', 100, 500, 500, 600)]
    router.route(edges, boxes, 20, 0)
    expect(router.routed).toBe(3)
    router.route(edges, boxes, 20, 0)
    expect(router.routed).toBe(3)
    router.route(edges, new Map(boxes).set('wall', R(260, 0)), 20, 0)
    expect(router.routed).toBe(4)
    // Into an edge it wasn't in the way of (and out of a's)
    router.route(edges, new Map(boxes).set('wall', R(250, 520)), 20, 0)
    expect(router.routed).toBe(6)
  })

  it('a bundle shares a trunk and opens near its targets, with each label where its edge runs alone', () => {
    const edges = [100, 300, 500].map((y, i) => req(`e${i}`, 100, 30, 700, y, { source: 's', bundle: 'n' }))
    const out = createEdgeRouter().route(edges, new Map([['s', R(0, 0)], ['t0', R(700, 70)], ['t1', R(700, 270)], ['t2', R(700, 470)]]), 40, 10)
    for (const e of out.values()) {
      expect(e.points[1]).toEqual([660, 30])
      expect(e.points).toHaveLength(4)
    }
    expect(new Set([...out.values()].map((e) => String(e.label))).size).toBe(3)
  })

  it('moves runs of different sources apart, and keeps off an edge with its own route', () => {
    const boxes = new Map([['w', R(250, -100, 100, 800)]])
    const inner = (pts: [number, number][]) => pts.slice(1, -2).map((p, i) => (p[0] === pts[i + 2]![0] ? `x${p[0]}` : `y${p[1]}`))
    const a = req('a', 100, 100, 600, 100)
    const b = req('b', 100, 150, 600, 150)
    const together = createEdgeRouter().route([a, b], boxes, 20, 0)
    expect(inner(together.get('a')!.points)).toEqual(inner(together.get('b')!.points))
    const apart = createEdgeRouter().route([a, b], boxes, 20, 10)
    inner(apart.get('a')!.points).forEach((run, i) => expect(run).not.toBe(inner(apart.get('b')!.points)[i]))
    const fixed = together.get('a')!.points
    const out = createEdgeRouter().route([{ ...a, fixed }, b], boxes, 20, 10)
    expect(out.has('a')).toBe(false)
    inner(out.get('b')!.points).forEach((run, i) => expect(run).not.toBe(inner(fixed)[i]))
  })

  it('handles a hundred edges between a hundred nodes quickly', () => {
    const boxes = new Map(Array.from({ length: 100 }, (_, i) => [`n${i}`, R((i % 10) * 220, Math.floor(i / 10) * 140)] as const))
    const edges = Array.from({ length: 100 }, (_, i) => {
      const a = boxes.get(`n${i}`)!
      const b = boxes.get(`n${(i * 37 + 11) % 100}`)!
      return req(`e${i}`, a.x + 100, a.y + 30, b.x, b.y + 30, { source: `n${i}` })
    })
    const router = createEdgeRouter()
    const t0 = performance.now()
    router.route(edges, boxes, 20, 10)
    const full = performance.now() - t0
    router.route(edges, new Map(boxes).set('n55', R(1105, 705)), 20, 10)
    expect(router.routed).toBeLessThan(130)
    expect(full).toBeLessThan(3000)
  })
})
