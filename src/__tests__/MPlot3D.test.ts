import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MPlot3D from '../components/MPlot3D.vue'
import {
  autoRange, buildQuads, DEFAULT_CAMERA, pointInQuad, projector, rampColor, sampleParametricSurface, sampleSurface,
} from '../composables/_plot3d'
import { sizePlot, fakeCanvas } from './plotTestUtils'

describe('plot3d engine', () => {
  it('samples z = f(x, y) into a box, leaving undefined points out', () => {
    const m = sampleSurface((x, y) => Math.sqrt(1 - x * x - y * y), [-1, 1], [-1, 1], 10)
    expect(m.rows).toBe(10)
    expect(m.ok.length).toBe(121)
    // corners are outside the unit disc
    expect(m.ok[0]).toBe(0)
    // the center is defined and at the top of the box
    const c = 5 * 11 + 5
    expect(m.ok[c]).toBe(1)
    expect(m.box[c * 3 + 2]).toBeCloseTo(m.half.z)
  })

  it('trims a few spikes out of the automatic z range', () => {
    const values = Array.from({ length: 200 }, (_, i) => Math.sin(i))
    values.push(1e6)
    const [lo, hi] = autoRange(values)
    expect(hi).toBeLessThan(2)
    expect(lo).toBeGreaterThan(-2)
  })

  it('keeps a parametric surface in proportion', () => {
    const m = sampleParametricSurface(
      (u, v) => Math.cos(u) * Math.sin(v), (u, v) => Math.sin(u) * Math.sin(v), (_u, v) => Math.cos(v) * 0.5,
      [0, 2 * Math.PI], [0, Math.PI], 12,
    )
    expect(m.half.x).toBeCloseTo(1)
    expect(m.half.z).toBeCloseTo(0.5, 1)
  })

  it('projects the center to the middle and sorts quads back to front', () => {
    const p = projector(DEFAULT_CAMERA, 400, 300)
    const [x, y] = p(0, 0, 0)
    expect(x).toBeCloseTo(200)
    expect(y).toBeCloseTo(150)
    // up is up on screen
    expect(p(0, 0, 1)[1]).toBeLessThan(150)
    const m = sampleSurface((a, b) => a * b, [-1, 1], [-1, 1], 6)
    const q = buildQuads(m, DEFAULT_CAMERA, p)
    expect(q.length).toBe(36)
    for (let i = 1; i < q.length; i++) expect(q[i - 1]!.depth).toBeGreaterThanOrEqual(q[i]!.depth)
    expect(q.every((k) => k.light >= 0 && k.light <= 1)).toBe(true)
  })

  it('ramps colors and hit-tests quads', () => {
    expect(rampColor([[0, 0, 0], [200, 100, 0]], 0.5)).toEqual([100, 50, 0])
    expect(pointInQuad([0, 0, 10, 0, 10, 10, 0, 10], 5, 5)).toBe(true)
    expect(pointInQuad([0, 0, 10, 0, 10, 10, 0, 10], 15, 5)).toBe(false)
  })
})

describe('MPlot3D', () => {
  let restore: () => void
  beforeEach(() => { restore = sizePlot('m3-plot-3d', 400, 300) })
  afterEach(() => restore())

  it('turns and zooms with the keys, and resets', async () => {
    const w = mount(MPlot3D, { props: { fn: 'sin(x) cos(y)' }, attachTo: document.body })
    await nextTick()
    await w.trigger('keydown', { key: 'ArrowLeft' })
    const c = w.emitted('update:camera')!.at(-1)![0] as { yaw: number; pitch: number }
    expect(c.yaw).toBeCloseTo(DEFAULT_CAMERA.yaw + 0.12)
    await w.trigger('keydown', { key: 'ArrowUp' })
    expect((w.emitted('update:camera')!.at(-1)![0] as { pitch: number }).pitch).toBeCloseTo(DEFAULT_CAMERA.pitch + 0.12)
    // pitch never goes over the top
    for (let i = 0; i < 30; i++) await w.trigger('keydown', { key: 'ArrowUp' })
    expect((w.emitted('update:camera')!.at(-1)![0] as { pitch: number }).pitch).toBeLessThan(Math.PI / 2)
    w.unmount()
  })

  it('orbits with a drag', async () => {
    const w = mount(MPlot3D, { props: { fn: 'x^2 + y^2' }, attachTo: document.body })
    const el = w.element as HTMLElement
    el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0, toJSON() {} })
    el.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, clientY: 100, pointerId: 1, button: 0, pointerType: 'mouse', bubbles: true }))
    el.dispatchEvent(new PointerEvent('pointermove', { clientX: 150, clientY: 100, pointerId: 1, pointerType: 'mouse', bubbles: true }))
    el.dispatchEvent(new PointerEvent('pointerup', { clientX: 150, clientY: 100, pointerId: 1, pointerType: 'mouse', bubbles: true }))
    const c = w.emitted('update:camera')!.at(-1)![0] as { yaw: number }
    expect(c.yaw).toBeCloseTo(DEFAULT_CAMERA.yaw - 50 * 0.008)
    w.unmount()
  })

  it('shows a parse error', async () => {
    const w = mount(MPlot3D, { props: { fn: 'sin(' }, attachTo: document.body })
    await nextTick()
    expect(w.text()).not.toBe('')
    expect(w.find('.bg-error-container').exists()).toBe(true)
    w.unmount()
  })

  it('draws the surface and traces the point under the pointer', async () => {
    const undo = fakeCanvas()
    vi.useFakeTimers()
    const w = mount(MPlot3D, { props: { fn: 'x + y', resolution: 8 }, attachTo: document.body })
    const el = w.element as HTMLElement
    el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0, toJSON() {} })
    await nextTick()
    vi.advanceTimersByTime(50)
    el.dispatchEvent(new PointerEvent('pointermove', { clientX: 200, clientY: 150, pointerId: 1, pointerType: 'mouse', bubbles: true }))
    await nextTick()
    expect(w.text()).toMatch(/\(.*,.*,.*\)/)
    vi.useRealTimers()
    w.unmount()
    undo()
  })
})
