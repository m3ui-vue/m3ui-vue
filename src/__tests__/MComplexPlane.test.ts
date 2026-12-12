import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MComplexPlane from '../components/MComplexPlane.vue'
import { cPow, compileComplex, domainColor, formatComplex } from '../composables/_complex'
import { sizePlot, fakeCanvas } from './plotTestUtils'

const rect = (el: Element, w = 400, h = 200) => {
  ;(el as HTMLElement).getBoundingClientRect = () => ({ left: 0, top: 0, width: w, height: h, right: w, bottom: h, x: 0, y: 0, toJSON() {} })
}

describe('complex math', () => {
  it('evaluates expressions in z', () => {
    const f = compileComplex('z^2 + 1')
    expect(f([0, 1])).toEqual([0, 0])
    const g = compileComplex('exp(i pi z)')
    const w = g([1, 0])
    expect(w[0]).toBeCloseTo(-1)
    expect(w[1]).toBeCloseTo(0)
    expect(compileComplex('conj(z) + Re(z)')([2, 3])).toEqual([4, -3])
    expect(compileComplex('a z', { a: 2 })([1, 1])).toEqual([2, 2])
    expect(() => compileComplex('q z')).toThrow()
  })

  it('raises to powers', () => {
    expect(cPow([1, 1], [2, 0])).toEqual([0, 2])
    const r = cPow([-1, 0], [0.5, 0])
    expect(r[0]).toBeCloseTo(0)
    expect(r[1]).toBeCloseTo(1)
  })

  it('writes numbers both ways', () => {
    expect(formatComplex([1, -2])).toBe('1 − 2i')
    expect(formatComplex([0, 1])).toBe('i')
    expect(formatComplex([3, 0])).toBe('3')
    expect(formatComplex([0, 2], 'polar')).toBe('2∠90°')
  })

  it('colors zeros dark and poles light', () => {
    const zero = domainColor([0, 0])
    const pole = domainColor([Infinity, 0])
    expect(Math.max(...zero)).toBeLessThan(60)
    expect(pole).toEqual([255, 255, 255])
  })
})

describe('MComplexPlane', () => {
  let restore: () => void
  beforeEach(() => { restore = sizePlot('m3-complex-plane', 400, 200) })
  afterEach(() => restore())

  const setup = (props: Record<string, unknown>) => {
    let w: ReturnType<typeof mount<typeof MComplexPlane>> | undefined
    w = mount(MComplexPlane, { props: { 'onUpdate:points': (p: unknown) => w!.setProps({ points: p as never }), ...props }, attachTo: document.body })
    return w
  }

  it('draws numbers and a sum with its parallelogram', async () => {
    const w = setup({ points: [{ re: 1, im: 1, label: 'z' }, { re: 2, im: -1, label: 'w' }], operations: [{ op: 'add', a: 'z', b: 'w', label: 'z + w' }] })
    await nextTick()
    expect(w.text()).toContain('z = 1 + i')
    expect(w.text()).toContain('z + w = 3')
    expect(w.find('path[stroke-dasharray="5 4"]').exists()).toBe(true)
    w.unmount()
  })

  it('draws the angles of a product', async () => {
    const w = setup({ points: [{ re: 0, im: 1 }, { re: 0, im: 1 }], operations: [{ op: 'mul', a: 0, b: 1 }] })
    await nextTick()
    expect(w.text()).toContain('−1')
    expect(w.findAll('path[d^="M"][stroke-width="2"]').length).toBeGreaterThanOrEqual(2)
    w.unmount()
  })

  it('drags a point and moves it with the keys', async () => {
    const w = setup({ points: [{ re: 1, im: 0, draggable: true, label: 'z' }], snap: 0.5 })
    await nextTick()
    rect(w.element)
    const hit = w.find('[data-complex-point="0"]')
    // re −4..4 over 400px: 50px a unit; the point sits at (250, 100)
    hit.element.dispatchEvent(new PointerEvent('pointerdown', { clientX: 250, clientY: 100, pointerId: 1, button: 0, pointerType: 'mouse', bubbles: true }))
    w.element.dispatchEvent(new PointerEvent('pointermove', { clientX: 290, clientY: 60, pointerId: 1, pointerType: 'mouse', bubbles: true }))
    w.element.dispatchEvent(new PointerEvent('pointerup', { clientX: 290, clientY: 60, pointerId: 1, pointerType: 'mouse', bubbles: true }))
    let p = w.emitted('update:points')!.at(-1)![0] as Array<{ re: number; im: number }>
    expect(p[0]).toMatchObject({ re: 2, im: 1 })
    await nextTick()
    await w.find('[data-complex-point="0"]').trigger('keydown', { key: 'ArrowUp' })
    p = w.emitted('update:points')!.at(-1)![0] as Array<{ re: number; im: number }>
    expect(p[0]).toMatchObject({ re: 2, im: 1.5 })
    // the plane didn't pan
    expect(w.emitted('update:viewport')!.length).toBe(1)
    w.unmount()
  })

  it('paints a domain coloring and traces f(z)', async () => {
    const undo = fakeCanvas()
    vi.useFakeTimers()
    const w = setup({ domainColoring: 'z^2' })
    await nextTick()
    vi.advanceTimersByTime(50)
    expect(undo.calls).toContain('drawImage')
    rect(w.element)
    w.element.dispatchEvent(new PointerEvent('pointermove', { clientX: 200, clientY: 50, pointerId: 1, pointerType: 'mouse', bubbles: true }))
    await nextTick()
    expect(w.text()).toContain('z = i, f(z) = −1')
    vi.useRealTimers()
    w.unmount()
    undo()
  })
})
