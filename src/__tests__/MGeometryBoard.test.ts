import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MGeometryBoard from '../components/MGeometryBoard.vue'
import { geoDependents, intersectCircles, intersectLineCircle, intersectLines, nextGeoLabel, polygonArea, solveGeometry, type GeoObject } from '../composables/geometry'
import { sizePlot } from './plotTestUtils'

const P = (id: string, x: number, y: number): GeoObject => ({ id, type: 'point', x, y, label: id })

describe('geometry engine', () => {
  it('solves midpoints, perpendiculars and intersections in dependency order', () => {
    const objs: GeoObject[] = [
      // listed before what it depends on, on purpose
      { id: 'I', type: 'intersection', of: ['l', 'perp'] },
      { id: 'M', type: 'midpoint', of: ['A', 'B'] },
      P('A', 0, 0), P('B', 4, 0), P('C', 1, 3),
      { id: 'l', type: 'line', points: ['A', 'B'] },
      { id: 'perp', type: 'perpendicular', line: 'l', point: 'C' },
    ]
    const s = solveGeometry(objs)
    expect(s.get('M')).toEqual({ kind: 'point', x: 2, y: 0 })
    const i = s.get('I') as { x: number; y: number }
    expect(i.x).toBeCloseTo(1)
    expect(i.y).toBeCloseTo(0)
  })

  it('keeps segment intersections on the segments', () => {
    const a = { kind: 'line' as const, x1: 0, y1: 0, x2: 1, y2: 0, mode: 'segment' as const }
    const b = { kind: 'line' as const, x1: 2, y1: -1, x2: 2, y2: 1, mode: 'segment' as const }
    expect(intersectLines(a, b)).toEqual([])
    expect(intersectLines({ ...a, mode: 'line' }, b)).toEqual([[2, 0]])
  })

  it('crosses lines with circles and circles with circles', () => {
    const c = { kind: 'circle' as const, cx: 0, cy: 0, r: 1 }
    const hits = intersectLineCircle({ kind: 'line', x1: -2, y1: 0, x2: 2, y2: 0, mode: 'line' }, c)
    expect(hits.map((h) => h[0])).toEqual([-1, 1])
    const cc = intersectCircles(c, { kind: 'circle', cx: 1, cy: 0, r: 1 })
    expect(cc.length).toBe(2)
    expect(cc[0]![0]).toBeCloseTo(0.5)
    expect(intersectCircles(c, { kind: 'circle', cx: 5, cy: 0, r: 1 })).toEqual([])
  })

  it('leaves out what cannot be placed, and survives cycles', () => {
    const s = solveGeometry([
      P('A', 0, 0), P('B', 1, 0), P('C', 0, 1), P('D', 1, 1),
      { id: 'l1', type: 'line', points: ['A', 'B'] }, { id: 'l2', type: 'line', points: ['C', 'D'] },
      { id: 'X', type: 'intersection', of: ['l1', 'l2'] },
      { id: 'm1', type: 'midpoint', of: ['m2', 'A'] }, { id: 'm2', type: 'midpoint', of: ['m1', 'A'] },
    ])
    expect(s.has('X')).toBe(false)
    expect(s.has('m1')).toBe(false)
  })

  it('finds dependents, areas and labels', () => {
    const objs: GeoObject[] = [P('A', 0, 0), P('B', 2, 0), P('C', 0, 2), { id: 's', type: 'segment', points: ['A', 'B'] }, { id: 'M', type: 'midpoint', of: ['A', 'B'] }, { id: 'c', type: 'circle', center: 'M', through: 'C' }]
    expect([...geoDependents(objs, 'B')].sort()).toEqual(['B', 'M', 'c', 's'])
    expect(polygonArea([[0, 0], [2, 0], [0, 2]])).toBe(2)
    expect(nextGeoLabel(objs, 'point')).toBe('D')
  })
})

describe('MGeometryBoard', () => {
  let restore: () => void
  beforeEach(() => { restore = sizePlot('m3-geometry-board', 400, 200) })
  afterEach(() => restore())

  // x −8..8 over 400px: 25px a unit, origin at (200, 100)
  const at = (x: number, y: number) => ({ clientX: 200 + x * 25, clientY: 100 - y * 25 })
  const tap = (el: Element, x: number, y: number) => {
    el.dispatchEvent(new PointerEvent('pointerdown', { ...at(x, y), pointerId: 1, button: 0, pointerType: 'mouse', bubbles: true }))
    el.dispatchEvent(new PointerEvent('pointerup', { ...at(x, y), pointerId: 1, button: 0, pointerType: 'mouse', bubbles: true }))
  }
  const setup = (props: Record<string, unknown> = {}) => {
    let w: ReturnType<typeof mount<typeof MGeometryBoard>> | undefined
    w = mount(MGeometryBoard, {
      props: { 'onUpdate:modelValue': (v: unknown) => w!.setProps({ modelValue: v as never }), 'onUpdate:tool': (t: unknown) => w!.setProps({ tool: t as never }), ...props },
      attachTo: document.body,
    })
    ;(w.element as HTMLElement).getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 200, right: 400, bottom: 200, x: 0, y: 0, toJSON() {} })
    return w
  }
  const model = (w: ReturnType<typeof setup>) => w.props('modelValue') as GeoObject[]

  it('makes points and a segment between them by tapping', async () => {
    const w = setup({ tool: 'segment', snap: 1 })
    await nextTick()
    tap(w.element, 1, 1)
    await nextTick()
    expect(model(w)).toEqual([{ id: 'P1', type: 'point', x: 1, y: 1, label: 'A' }])
    tap(w.element, 3, 2.2)
    await nextTick()
    const objs = model(w)
    expect(objs.length).toBe(3)
    expect(objs[2]).toMatchObject({ type: 'segment', points: ['P1', 'P2'] })
    expect(objs[1]).toMatchObject({ x: 3, y: 2 })
    w.unmount()
  })

  it('reuses a tapped point, and the midpoint follows a dragged one', async () => {
    const w = setup({ modelValue: [P('A', 0, 0), P('B', 2, 0)], tool: 'midpoint' })
    await nextTick()
    tap(w.element, 0.1, 0)
    tap(w.element, 2, 0.1)
    await nextTick()
    expect(model(w).at(-1)).toMatchObject({ type: 'midpoint', of: ['A', 'B'] })
    // drag B to (4, 2)
    const el = w.element
    el.dispatchEvent(new PointerEvent('pointerdown', { ...at(2, 0), pointerId: 1, button: 0, pointerType: 'mouse', bubbles: true }))
    el.dispatchEvent(new PointerEvent('pointermove', { ...at(4, 2), pointerId: 1, pointerType: 'mouse', bubbles: true }))
    el.dispatchEvent(new PointerEvent('pointerup', { ...at(4, 2), pointerId: 1, pointerType: 'mouse', bubbles: true }))
    await nextTick()
    const b = model(w).find((o) => o.id === 'B') as { x: number; y: number }
    expect(b.x).toBeCloseTo(4)
    const sol = (w.vm as unknown as { solution: Map<string, { x: number; y: number }> }).solution
    const mid = [...sol.values()].at(-1)!
    expect(mid.x).toBeCloseTo(2)
    expect(mid.y).toBeCloseTo(1)
    w.unmount()
  })

  it('intersects two circles into two points', async () => {
    const w = setup({
      modelValue: [P('A', 0, 0), P('B', 2, 0), { id: 'c1', type: 'circle', center: 'A', through: 'B' }, { id: 'c2', type: 'circle', center: 'B', through: 'A' }],
      tool: 'intersect',
    })
    await nextTick()
    tap(w.element, 0, 2)
    tap(w.element, 2, 2)
    await nextTick()
    expect(model(w).filter((o) => o.type === 'intersection').length).toBe(2)
    w.unmount()
  })

  it('deletes an object with everything built on it', async () => {
    const w = setup({ modelValue: [P('A', 0, 0), P('B', 2, 0), { id: 's', type: 'segment', points: ['A', 'B'] }, P('C', -3, -2)], tool: 'delete' })
    await nextTick()
    tap(w.element, 0, 0)
    await nextTick()
    expect(model(w).map((o) => o.id)).toEqual(['B', 'C'])
    w.unmount()
  })

  it('moves a focused point with the keys and cancels a pick with Escape', async () => {
    const w = setup({ modelValue: [P('A', 0, 0)], tool: 'segment', snap: 0.5 })
    await nextTick()
    await w.find('[data-geo-point="A"]').trigger('keydown', { key: 'ArrowRight' })
    expect(model(w)[0]).toMatchObject({ x: 0.5 })
    await w.find('[data-geo-point="A"]').trigger('keydown', { key: 'Enter' })
    expect(w.find('[data-geo-point="A"]').attributes('aria-pressed')).toBe('true')
    await w.trigger('keydown', { key: 'Escape' })
    expect(w.find('[data-geo-point="A"]').attributes('aria-pressed')).toBe('false')
    w.unmount()
  })

  it('picks tools in the palette with arrow keys', async () => {
    const w = setup()
    await nextTick()
    const bar = w.find('[role="toolbar"]')
    await bar.trigger('keydown', { key: 'ArrowRight' })
    expect(w.emitted('update:tool')!.at(-1)).toEqual(['point'])
    expect(w.text()).toContain('Tap to place a point')
    w.unmount()
  })
})
