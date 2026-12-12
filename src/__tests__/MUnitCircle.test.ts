import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import MUnitCircle, { exactTrig, piFraction } from '../components/MUnitCircle.vue'

const pointer = (type: string, clientX: number, clientY: number) => new PointerEvent(type, { clientX, clientY, pointerId: 1, bubbles: true, button: 0 })
// A 300×300 figure at the origin: the center is (150, 150)
function mockSvg(el: Element) {
  el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 300, right: 300, bottom: 300, x: 0, y: 0, toJSON() {} }) as DOMRect
}
const at = (deg: number, r = 100) => [150 + r * Math.cos((deg * Math.PI) / 180), 150 - r * Math.sin((deg * Math.PI) / 180)] as const

afterEach(() => { document.body.innerHTML = '' })

describe('exact values', () => {
  it('writes special angles exactly, with their signs', () => {
    expect(exactTrig(30)).toEqual({ sin: '1/2', cos: '√3/2', tan: '√3/3' })
    expect(exactTrig(135)).toEqual({ sin: '√2/2', cos: '−√2/2', tan: '−1' })
    expect(exactTrig(240)).toEqual({ sin: '−√3/2', cos: '−1/2', tan: '√3' })
    expect(exactTrig(270)).toEqual({ sin: '−1', cos: '0', tan: null })
    expect(exactTrig(180)).toEqual({ sin: '0', cos: '−1', tan: '0' })
    expect(exactTrig(20)).toBeNull()
  })

  it('writes multiples of 15° as fractions of π', () => {
    expect(piFraction(0)).toBe('0')
    expect(piFraction(180)).toBe('π')
    expect(piFraction(30)).toBe('π/6')
    expect(piFraction(150)).toBe('5π/6')
    expect(piFraction(270)).toBe('3π/2')
    expect(piFraction(15)).toBe('π/12')
    expect(piFraction(20)).toBeNull()
  })
})

describe('MUnitCircle', () => {
  it('draws the projections and the readout of the angle', () => {
    const w = mount(MUnitCircle, { props: { modelValue: 60, projections: ['sin', 'cos', 'tan'] } })
    expect(w.findAll('[data-projection]').map((l) => l.attributes('data-projection'))).toEqual(['tan', 'cos', 'sin'])
    const cos = w.find('[data-projection=cos]')
    expect(+cos.attributes('x2')!).toBeCloseTo(0.5, 6)
    expect(w.find('[data-value=sin]').text()).toContain('√3/2')
    expect(w.find('[data-value=cos]').text()).toContain('1/2')
    expect(w.find('[role=slider]').attributes('aria-valuetext')).toBe('60° (π/3)')
    expect(w.findAll('[data-special]')).toHaveLength(16)
  })

  it('has no tangent at 90°', () => {
    const w = mount(MUnitCircle, { props: { modelValue: 90, projections: ['tan'] } })
    expect(w.find('[data-projection=tan]').exists()).toBe(false)
    expect(w.find('[data-value=tan]').text()).toContain('±∞')
  })

  it('drags to an angle, drawn to special angles nearby', () => {
    const w = mount(MUnitCircle, { props: { modelValue: 0 }, attachTo: document.body })
    const svg = w.find('svg').element
    mockSvg(svg)
    svg.dispatchEvent(pointer('pointerdown', ...at(20)))
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual([20])
    svg.dispatchEvent(pointer('pointermove', ...at(43)))
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual([45])
    svg.dispatchEvent(pointer('pointermove', ...at(200.4)))
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual([200])
    svg.dispatchEvent(pointer('pointerup', 0, 0))
    expect(w.emitted('change')).toHaveLength(1)
  })

  it('works in radians', () => {
    const w = mount(MUnitCircle, { props: { modelValue: Math.PI / 2, unit: 'rad' }, attachTo: document.body })
    expect(w.find('[role=slider]').attributes('aria-valuetext')).toBe('π/2 (90°)')
    mockSvg(w.find('svg').element)
    w.find('svg').element.dispatchEvent(pointer('pointerdown', ...at(180)))
    expect(w.emitted('update:modelValue')!.at(-1)![0]).toBeCloseTo(Math.PI, 9)
  })

  it('keyboard: steps, Shift for 15°, pages between special angles, wraps around', async () => {
    const w = mount(MUnitCircle, { props: { modelValue: 0 } })
    const h = w.find('[role=slider]')
    await h.trigger('keydown', { key: 'ArrowUp' })
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual([1])
    await h.trigger('keydown', { key: 'ArrowDown' })
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual([359])
    await h.trigger('keydown', { key: 'ArrowRight', shiftKey: true })
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual([15])
    await w.setProps({ modelValue: 30 })
    await h.trigger('keydown', { key: 'PageUp' })
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual([45])
    await h.trigger('keydown', { key: 'PageDown' })
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual([0])
  })

  it('ignores input when disabled', async () => {
    const w = mount(MUnitCircle, { props: { modelValue: 10, disabled: true } })
    await w.find('[role=slider]').trigger('keydown', { key: 'ArrowUp' })
    expect(w.emitted('update:modelValue')).toBeUndefined()
  })
})

describe('MUnitCircle labels', () => {
  it('resets letter-spacing on its unit-coordinate svg so inherited tracking cannot scatter the labels', async () => {
    const { mount } = await import('@vue/test-utils')
    const { default: MUnitCircle } = await import('../components/MUnitCircle.vue')
    const w = mount(MUnitCircle, { props: { modelValue: 30 } })
    expect((w.find('svg').element as SVGElement).style.letterSpacing).toBe('0px')
  })
})
