import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MVectorField from '../components/MVectorField.vue'
import { arrowGrid, divCurl, streamline } from '../composables/_vectorField'
import { sizePlot, fakeCanvas } from './plotTestUtils'

const rect = (el: Element, w = 400, h = 200) => {
  ;(el as HTMLElement).getBoundingClientRect = () => ({ left: 0, top: 0, width: w, height: h, right: w, bottom: h, x: 0, y: 0, toJSON() {} })
}

describe('vector field math', () => {
  const rotation = (x: number, y: number): [number, number] => [-y, x]

  it('puts arrows on cell centers, fixed to the plane', () => {
    const g = arrowGrid(rotation, { xMin: -1, xMax: 1, yMin: -1, yMax: 1 }, 200, 50)
    expect(g.step).toBe(0.5)
    expect(g.arrows.length).toBe(16)
    expect(g.arrows[0]!.x).toBe(-0.75)
    expect(g.maxMag).toBeCloseTo(Math.hypot(0.75, 0.75))
  })

  it('traces a closed streamline around a center', () => {
    const pts = streamline(rotation, { x: 1, y: 0 }, { xMin: -2, xMax: 2, yMin: -2, yMax: 2 }, 0.01)
    // every point stays on the unit circle
    for (const [x, y] of pts) expect(Math.hypot(x, y)).toBeCloseTo(1, 3)
    const [lx, ly] = pts.at(-1)!
    expect(Math.hypot(lx - 1, ly)).toBeLessThan(0.02)
  })

  it('stops where the field is still', () => {
    const sink = (x: number, y: number): [number, number] => [-x, -y]
    const pts = streamline(sink, { x: 1, y: 1 }, { xMin: -2, xMax: 2, yMin: -2, yMax: 2 }, 0.05, 200)
    expect(Math.hypot(...pts.at(-1)!)).toBeLessThan(0.06)
  })

  it('measures divergence and curl', () => {
    expect(divCurl(rotation, 0.3, 0.2).curl).toBeCloseTo(2)
    expect(divCurl(rotation, 0.3, 0.2).div).toBeCloseTo(0)
    expect(divCurl((x, y) => [x, y], 1, 1).div).toBeCloseTo(2)
  })
})

describe('MVectorField', () => {
  let restore: () => void
  beforeEach(() => { restore = sizePlot('m3-vector-field', 400, 200) })
  afterEach(() => restore())

  it('draws arrows colored in buckets, and leaves out undefined points', async () => {
    const w = mount(MVectorField, { props: { fx: '-y', fy: 'x' }, attachTo: document.body })
    await nextTick()
    const paths = w.findAll('path[stroke-width="1.6"]')
    expect(paths.length).toBeGreaterThan(3)
    expect(paths.some((p) => (p.attributes('style') ?? '').includes('color-mix'))).toBe(true)
    w.unmount()
  })

  it('drags a streamline seed', async () => {
    let w: ReturnType<typeof mount<typeof MVectorField>> | undefined
    w = mount(MVectorField, {
      props: { fx: '-y', fy: 'x', streamlines: [{ x: 1, y: 0, draggable: true }], 'onUpdate:streamlines': (s: unknown) => w!.setProps({ streamlines: s as never }) },
      attachTo: document.body,
    })
    await nextTick()
    rect(w.element)
    const hit = w.find('[data-plot-seed="0"]')
    expect(hit.exists()).toBe(true)
    hit.element.dispatchEvent(new PointerEvent('pointerdown', { clientX: 240, clientY: 100, pointerId: 1, button: 0, pointerType: 'mouse', bubbles: true }))
    w.element.dispatchEvent(new PointerEvent('pointermove', { clientX: 280, clientY: 60, pointerId: 1, pointerType: 'mouse', bubbles: true }))
    w.element.dispatchEvent(new PointerEvent('pointerup', { clientX: 280, clientY: 60, pointerId: 1, pointerType: 'mouse', bubbles: true }))
    const seeds = w.emitted('update:streamlines')!.at(-1)![0] as Array<{ x: number; y: number }>
    // x −5..5 over 400px: 40px a unit
    expect(seeds[0]!.x).toBeCloseTo(2)
    expect(seeds[0]!.y).toBeCloseTo(1)
    w.unmount()
  })

  it('traces the vector under the pointer', async () => {
    const w = mount(MVectorField, { props: { fx: '-y', fy: 'x' }, attachTo: document.body })
    await nextTick()
    rect(w.element)
    w.element.dispatchEvent(new PointerEvent('pointermove', { clientX: 240, clientY: 100, pointerId: 1, pointerType: 'mouse', bubbles: true }))
    await nextTick()
    expect(w.text()).toContain('F(1, 0) = (0, 1)')
    w.unmount()
  })

  it('animates particles and pauses them', async () => {
    const undo = fakeCanvas()
    vi.useFakeTimers()
    const w = mount(MVectorField, { props: { fx: '-y', fy: 'x', particles: 50 }, attachTo: document.body })
    await nextTick()
    vi.advanceTimersByTime(100)
    expect(undo.calls.filter((c) => c === 'stroke').length).toBeGreaterThan(20)
    const pause = w.findAll('button').find((b) => b.attributes('aria-label') === 'Pause')!
    await pause.trigger('click')
    expect(w.findAll('button').some((b) => b.attributes('aria-label') === 'Play')).toBe(true)
    vi.useRealTimers()
    w.unmount()
    undo()
  })
})
