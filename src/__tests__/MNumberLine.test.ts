import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import MNumberLine from '../components/MNumberLine.vue'

// The track spans 0..440px, so the inner line (inset 20px) is 400px: min..max over 400px
function mockTrack(el: Element) {
  el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 440, height: 96, right: 440, bottom: 96, x: 0, y: 0, toJSON() {} }) as DOMRect
}
const pointer = (type: string, clientX: number) => new PointerEvent(type, { clientX, pointerId: 1, bubbles: true, button: 0 })

afterEach(() => { document.body.innerHTML = '' })

describe('MNumberLine', () => {
  it('draws ticks with labels in the language, every nth one', () => {
    const w = mount(MNumberLine, { props: { min: 0, max: 2, step: 0.5, locale: 'es' } })
    expect(w.findAll('span.absolute.top-\\[60px\\]').map((s) => s.text())).toEqual(['0', '0,5', '1', '1,5', '2'])
    const every = mount(MNumberLine, { props: { min: -4, max: 4, step: 1, labelEvery: 2, minorTicks: 1 } })
    expect(every.findAll('span.absolute.top-\\[60px\\]').map((s) => s.text())).toEqual(['-4', '-2', '0', '2', '4'])
  })

  it('draws open and closed intervals and rays', () => {
    const w = mount(MNumberLine, {
      props: { intervals: [{ from: -2, to: 3, openStart: true }, { from: 1, to: Infinity }] },
    })
    expect(w.findAll('[data-interval]')).toHaveLength(2)
    expect(w.findAll('[data-interval]')[1]!.attributes('style')).toContain('right: 0px')
    // Three finite ends, one of them open
    const ends = w.findAll('span.rounded-full.border-\\[2\\.5px\\]')
    expect(ends).toHaveLength(3)
    expect(ends.filter((e) => e.attributes('data-open') != null)).toHaveLength(1)
  })

  it('drags a point with snapping and emits change at the end', async () => {
    const w = mount(MNumberLine, { props: { modelValue: 0, min: -5, max: 5 }, attachTo: document.body })
    const track = w.find('.touch-pan-y').element
    mockTrack(track)
    const handle = w.find('[role=slider]')
    handle.element.dispatchEvent(pointer('pointerdown', 220))
    handle.element.dispatchEvent(pointer('pointermove', 20 + 400 * 0.73)) // 2.3 → snaps to 2
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual([2])
    handle.element.dispatchEvent(pointer('pointerup', 0))
    expect(w.emitted('change')!.at(-1)).toEqual([0]) // the model wasn't updated by the parent
  })

  it('pressing the track moves the nearest point; snap 0 is continuous', async () => {
    const w = mount(MNumberLine, { props: { modelValue: [-3, 4], min: -5, max: 5, snap: 0 }, attachTo: document.body })
    mockTrack(w.find('.touch-pan-y').element)
    w.find('.touch-pan-y').element.dispatchEvent(pointer('pointerdown', 20 + 400 * 0.86)) // 3.6
    expect(w.emitted('update:modelValue')!.at(-1)![0]).toEqual([-3, 3.6])
  })

  it('a range keeps its points in order and draws between them', async () => {
    const w = mount(MNumberLine, { props: { modelValue: [-1, 2], range: true, open: [true, false] }, attachTo: document.body })
    expect(w.find('[data-range]').exists()).toBe(true)
    expect(w.findAll('[role=slider] [data-open]')).toHaveLength(1)
    const [a] = w.findAll('[role=slider]')
    await a!.trigger('keydown', { key: 'End' })
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual([[2, 2]])
  })

  it('keyboard steps by snap, pages by step, Home/End to the ends', async () => {
    const w = mount(MNumberLine, { props: { modelValue: 0, min: 0, max: 10, step: 2, minorTicks: 1 } })
    const h = w.find('[role=slider]')
    expect(h.attributes('aria-valuenow')).toBe('0')
    await h.trigger('keydown', { key: 'ArrowRight' })
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual([1])
    await h.trigger('keydown', { key: 'PageUp' })
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual([2])
    await h.trigger('keydown', { key: 'End' })
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual([10])
    expect(w.emitted('change')).toHaveLength(3)
  })

  it('formats values with Intl options or a function, and stays put when disabled', async () => {
    const w = mount(MNumberLine, { props: { modelValue: 0.25, min: 0, max: 1, step: 0.25, format: { style: 'percent' }, locale: 'en', disabled: true } })
    const h = w.find('[role=slider]')
    expect(h.attributes('aria-valuetext')).toBe('25%')
    await h.trigger('keydown', { key: 'ArrowRight' })
    expect(w.emitted('update:modelValue')).toBeUndefined()
    const f = mount(MNumberLine, { props: { min: 0, max: 2, formatLabel: (v: number) => `${v}°` } })
    expect(f.text()).toContain('2°')
  })
})
