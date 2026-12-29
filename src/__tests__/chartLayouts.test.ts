import { describe, expect, it, vi } from 'vitest'
import { buildHierarchy } from '../composables/chartHierarchy'
import { textWidth } from '../composables/_chartFormat'
import { fitTile, mapBox, nearestTile, squarify, treemapLayout, wrapLines } from '../composables/_treemapLayout'
import { arcLabelFit, labelCurve, ringRadii, sectorPath, sunburstLayout, zoomIntoArc, zoomOutOfArc } from '../composables/_sunburstLayout'
import { colorScale, valueRange } from '../composables/_colorScale'
import { heatmapGrid, heatmapTotals } from '../composables/_heatmapGrid'
import { useKeyedSprings } from '../composables/_useKeyedSprings'

const box = { x: 0, y: 0, w: 600, h: 400 }

describe('squarify', () => {
  it('lays out the paper\'s example', () => {
    const r = squarify([6, 6, 4, 3, 2, 2, 1], { x: 0, y: 0, w: 6, h: 4 })
    expect(r[0]).toMatchObject({ x: 0, y: 0, w: 3, h: 2 })
    expect(r[1]).toMatchObject({ x: 0, y: 2, w: 3, h: 2 })
    expect(r[2]!.x).toBe(3)
  })
  it('fills the box with areas in proportion', () => {
    const values = Array.from({ length: 60 }, (_, i) => 60 - i)
    const rects = squarify(values, box)
    const total = values.reduce((a, b) => a + b, 0)
    rects.forEach((r, i) => {
      expect(r.w * r.h).toBeCloseTo((values[i]! / total) * 240000, 3)
      expect(r.x).toBeGreaterThanOrEqual(0)
      expect(r.x + r.w).toBeLessThanOrEqual(600.001)
      expect(r.y + r.h).toBeLessThanOrEqual(400.001)
    })
  })
  it('survives nothing to place and nowhere to place it', () => {
    expect(squarify([], box)).toEqual([])
    expect(squarify([0, 0], box).every((r) => r.w === 0)).toBe(true)
    expect(squarify([1, 2], { ...box, w: 0 }).every((r) => r.w === 0 && r.h === 0)).toBe(true)
    expect(squarify(Array(5000).fill(1), box)).toHaveLength(5000)
  })
})

describe('treemapLayout', () => {
  const { root } = buildHierarchy([
    { label: 'A', children: [{ label: 'a1', value: 30 }, { label: 'a2', value: 20 }] },
    { label: 'B', value: 50 },
  ])
  const o = { depth: 2, gap: 4, padding: 4, header: 24 }
  it('nests children under the header, inside the group', () => {
    const tiles = treemapLayout(root, 600, 400, o)
    expect(tiles.map((t) => t.item.label)).toEqual(['A', 'a1', 'a2', 'B'])
    const [a, a1] = tiles
    expect(a).toMatchObject({ group: true, header: 24, level: 1 })
    expect(a1!.y).toBe(a!.y + 24)
    expect(a1!.x).toBe(a!.x + 4)
    expect(tiles[3]!.x + tiles[3]!.w).toBeCloseTo(600)
  })
  it('stops at the depth, and where there is no room', () => {
    expect(treemapLayout(root, 600, 400, { ...o, depth: 1 }).every((t) => !t.group)).toBe(true)
    expect(treemapLayout(root, 40, 20, o).every((t) => !t.group)).toBe(true)
    expect(treemapLayout(root, 0, 0, o)).toEqual([])
  })
  it('moves by arrows to what is next to it, a group being its header', () => {
    const tiles = treemapLayout(root, 600, 400, o)
    const at = (label: string) => tiles.find((t) => t.item.label === label)!
    expect(nearestTile(tiles, at('A'), 'down')!.item.label).toBe('a1')
    expect(nearestTile(tiles, at('a1'), 'up')!.item.label).toBe('A')
    expect(nearestTile(tiles, at('a1'), 'right')!.item.label).toBe('B')
    expect(nearestTile(tiles, at('B'), 'right')).toBeUndefined()
  })
  it('maps boxes with the camera', () => {
    expect(mapBox({ x: 10, y: 10, w: 10, h: 10 }, { x: 10, y: 10, w: 20, h: 20 }, box)).toEqual({ x: 0, y: 0, w: 300, h: 200 })
  })
})

describe('tile labels', () => {
  it('wraps by words, East Asian text anywhere', () => {
    expect(wrapLines('hi', 100, 12)).toBe(1)
    expect(wrapLines('research and development', 90, 12)).toBe(2)
    expect(wrapLines('infrastructure', 40, 12)).toBe(0)
    expect(wrapLines('研究開発部門', 40, 12)).toBe(2)
    expect(wrapLines(' ', 40, 12)).toBe(0)
  })
  it('shows whole, cut or not at all', () => {
    expect(fitTile('Search', '1,200', 300, 200)).toEqual({ type: 'title', lines: 1, value: true })
    expect(fitTile('Search', '1,200', 60, 26)).toEqual({ type: 'medium', lines: 1, value: false })
    expect(fitTile('Infrastructure', '1', 50, 40)).toBeNull()
    expect(fitTile('Infrastructure', '1', 50, 40, true)).toEqual({ type: 'small', lines: 1, value: true })
    expect(fitTile('Infrastructure', '1', 20, 10, true)).toBeNull()
  })
})

describe('sunburst', () => {
  const { root } = buildHierarchy([{ label: 'A', children: [{ label: 'a1', value: 1 }, { label: 'a2', value: 1 }] }, { label: 'B', value: 2 }], { sort: false })
  const TAU = Math.PI * 2
  it('splits the circle, children within their parent', () => {
    const arcs = sunburstLayout(root, 3)
    expect(arcs.map((a) => [a.item.label, a.level])).toEqual([['A', 1], ['a1', 2], ['a2', 2], ['B', 1]])
    expect(arcs[2]!.a1).toBeCloseTo(Math.PI)
    expect(arcs[3]!.a1).toBeCloseTo(TAU)
    expect(sunburstLayout(root, 1)).toHaveLength(2)
    expect(sunburstLayout(buildHierarchy([]).root, 3)).toEqual([])
  })
  it('zooms into an arc and back', () => {
    const pivot = { a0: 0, a1: Math.PI, level: 1 }
    expect(zoomIntoArc({ a0: Math.PI / 2, a1: Math.PI, level: 2 }, pivot)).toEqual({ a0: Math.PI, a1: TAU, level: 1 })
    expect(zoomIntoArc({ a0: Math.PI, a1: TAU, level: 1 }, pivot)).toEqual({ a0: TAU, a1: TAU, level: 0 })
    expect(zoomOutOfArc({ a0: Math.PI, a1: TAU, level: 1 }, pivot)).toEqual({ a0: Math.PI / 2, a1: Math.PI, level: 2 })
  })
  it('keeps the rings inside the chart', () => {
    const r = { hole: 40, ring: 30, count: 2 }
    expect(ringRadii(1, r)).toEqual([40, 70])
    expect(ringRadii(0, r)).toEqual([0, 40])
    expect(ringRadii(-1, r)).toEqual([0, 0])
    expect(ringRadii(4, r)).toEqual([100, 100])
  })
  it('draws sectors, rings and nothing', () => {
    expect(sectorPath(0, 1, 40, 70, 2, 4)).toMatch(/^M.*Z$/)
    expect(sectorPath(0, TAU, 40, 70).match(/A/g)).toHaveLength(4)
    expect(sectorPath(0, 0, 40, 70)).toBe('')
    expect(sectorPath(0, 1, 40, 40)).toBe('')
    for (const d of [sectorPath(0, 0.001, 40, 70, 4, 8), sectorPath(0, 5, 0, 30, 2, 4), labelCurve(0, TAU, 50)]) expect(d).not.toMatch(/NaN|Infinity/)
  })
  it('fits labels along the arc, across the ring, or not', () => {
    expect(arcLabelFit('Spain', 0, 2, 40, 70, 'auto')).toBe('curved')
    expect(arcLabelFit('Spain', 0, 0.4, 60, 120, 'auto')).toBe('radial')
    expect(arcLabelFit('Spain', 0, 0.4, 60, 120, 'curved')).toBeNull()
    expect(arcLabelFit('Spain', 0, 0.05, 60, 120, 'auto')).toBeNull()
  })
})

describe('colorScale', () => {
  const o = { type: 'sequential' as const, lowColor: 'surface', midColor: 'surface', highColor: 'primary' }
  it('goes from low to high', () => {
    const s = colorScale([0, 5, null, NaN, 10], o)
    expect([s.min, s.max]).toEqual([0, 10])
    expect(s.at(s.position(0))).toBe('var(--color-surface)')
    expect(s.at(s.position(10))).toBe('var(--color-primary)')
    expect(s.at(s.position(5))).toBe('color-mix(in oklab, var(--color-primary) 50%, var(--color-surface))')
    expect(s.position(99)).toBe(1)
  })
  it('reaches as far on both sides of the middle', () => {
    const s = colorScale([-2, 8], { ...o, type: 'diverging', lowColor: 'error' })
    expect([s.min, s.mid, s.max]).toEqual([-8, 0, 8])
    expect(s.position(0)).toBe(0.5)
    expect(s.at(s.position(-4))).toBe('color-mix(in oklab, var(--color-error) 50%, var(--color-surface))')
    expect(colorScale([0], { ...o, type: 'diverging', min: -1, max: 9 }).position(4.5)).toBe(0.75)
  })
  it('steps by number or by values', () => {
    const s = colorScale([0, 100], { ...o, steps: 4 })
    expect(s.steps.map((x) => [x.from, x.to])).toEqual([[0, 25], [25, 50], [50, 75], [75, 100]])
    expect(s.position(24)).toBe(0)
    expect(s.position(25)).toBeCloseTo(1 / 3)
    expect(s.position(100)).toBe(1)
    const cuts = colorScale([0, 100], { ...o, steps: [50, 10] })
    expect(cuts.steps.map((x) => x.to)).toEqual([10, 50, 100])
    expect(cuts.position(10)).toBe(0.5)
  })
  it('puts a single value in the middle, and copes with none and with many', () => {
    expect(colorScale([3, 3], o).position(3)).toBe(0.5)
    expect(colorScale([], o)).toMatchObject({ min: 0, max: 1 })
    expect(valueRange(Array(300000).fill(2))).toEqual({ min: 2, max: 2 })
  })
})

describe('heatmapGrid', () => {
  it('takes rows of values, short ones too', () => {
    expect(heatmapGrid([[1, 2], [3]])).toMatchObject({ xs: [1, 2], ys: [1, 2], values: [[1, 2], [3, null]] })
    expect(heatmapGrid([], ['a'], ['b']).values).toEqual([[null]])
  })
  it('takes points: categories as they come, numbers ascending, the last repeated one', () => {
    const g = heatmapGrid([{ x: 10, y: 'b', value: 1 }, { x: 2, y: 'a', value: 2 }, { x: 10, y: 'b', value: 3 }, { x: 2, y: 'zz', value: 9 }], undefined, ['b', 'a'])
    expect(g.xs).toEqual([2, 10])
    expect(g.values).toEqual([[null, 3], [2, null]])
    expect(g.points![0]![1]!.value).toBe(3)
  })
  it('totals without the missing cells', () => {
    const values = [[1, null], [3, null]]
    expect(heatmapTotals(values, 2, 'sum')).toEqual({ rows: [1, 3], columns: [4, null], all: 4 })
    expect(heatmapTotals(values, 2, 'mean')).toEqual({ rows: [1, 3], columns: [2, null], all: 2 })
  })
})

describe('useKeyedSprings', () => {
  it('springs each key, brings the new ones in and takes the old ones out', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
    const write = vi.fn()
    const s = useKeyedSprings(write)
    s.set(new Map([['a', [0]], ['b', [10]]]), false)
    s.set(new Map([['a', [100]], ['c', [50]]]), true, { enter: () => [20], leave: () => [0] })
    expect(s.get('a')).toEqual([0])
    expect(s.get('c')).toEqual([20])
    expect(s.leaving.value).toEqual(['b'])
    vi.advanceTimersByTime(60)
    const mid = s.get('a')![0]!
    expect(mid).toBeGreaterThan(0)
    expect(mid).toBeLessThan(100)
    // Back before it's gone: it turns around from where it is
    s.set(new Map([['a', [100]], ['b', [10]]]), true)
    expect(s.leaving.value).toEqual([])
    vi.advanceTimersByTime(3000)
    expect(s.get('a')).toEqual([100])
    expect(s.get('b')).toEqual([10])
    expect(s.get('c')).toBeUndefined()
    const calls = write.mock.calls.length
    s.set(new Map([['a', [100]], ['b', [10]]]), true)
    vi.advanceTimersByTime(100)
    expect(write.mock.calls.length).toBe(calls)
    vi.useRealTimers()
  })
})

it('measures text roughly', () => {
  expect(textWidth('abcd', 12)).toBe(30)
})
