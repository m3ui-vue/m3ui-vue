import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MKnob from '../components/MKnob.vue'
import { decimalsOf, detentAt, knobAngle, knobKeySteps, knobRing, snapKnob, wrap180, type KnobScale } from '../composables/_knob'

enableAutoUnmount(afterEach)

const scale = (o: Partial<KnobScale> = {}): KnobScale => ({ min: 0, max: 100, step: 1, endless: false, ...o })

describe('knob math', () => {
  it('counts the decimals of a step', () => {
    expect(decimalsOf(1)).toBe(0)
    expect(decimalsOf(0.25)).toBe(2)
    expect(decimalsOf(1e-7)).toBe(7)
  })

  it('snaps without float dust, reaching both ends', () => {
    expect(snapKnob(0.1 + 0.2, scale({ max: 1, step: 0.1 }))).toBe(0.3)
    expect(snapKnob(1.4, scale({ min: 0.5, max: 10 }))).toBe(1.5)
    expect(snapKnob(10, scale({ max: 10, step: 3 }))).toBe(10)
    expect(snapKnob(-4, scale())).toBe(0)
    expect(snapKnob(33.333, scale({ step: 0 }))).toBe(33.333)
    expect(snapKnob(5, scale({ min: 3, max: 3 }))).toBe(3)
  })

  it('loops or runs on without ends', () => {
    expect(snapKnob(361, scale({ max: 360, endless: true }))).toBe(1)
    expect(snapKnob(-1, scale({ max: 360, endless: true }))).toBe(359)
    expect(snapKnob(360, scale({ max: 360, endless: true }))).toBe(0)
    expect(snapKnob(359.7, scale({ max: 360, endless: true }))).toBe(0)
    expect(snapKnob(-250.4, scale({ endless: 'free' }))).toBe(-250)
  })

  it('knows the key steps, the short way round and the angles', () => {
    expect(knobKeySteps(scale())).toEqual({ small: 1, large: 10 })
    expect(knobKeySteps(scale({ max: 5 }))).toEqual({ small: 1, large: 1 })
    expect(knobKeySteps(scale({ step: 0 }))).toEqual({ small: 1, large: 10 })
    expect(wrap180(350)).toBe(-10)
    expect(wrap180(-190)).toBe(170)
    expect(knobAngle(50, scale(), -135, 270)).toBe(0)
    expect(knobAngle(900, scale(), -135, 270)).toBe(135)
    expect(knobAngle(150, scale({ endless: 'free' }), 0, 360)).toBe(540)
  })

  it('holds on the nearest detent, across the seam of a loop too', () => {
    expect(detentAt(51, [0, 50, 100], 2, scale())).toBe(50)
    expect(detentAt(53, [0, 50, 100], 2, scale())).toBeNull()
    expect(detentAt(359, [0, 90], 2, scale({ max: 360, endless: true }))).toBe(0)
  })

  it('cuts the ring around the fill, which starts at the origin', () => {
    expect(knobRing(-135, 270, -135, -135, 10)).toEqual({ active: null, tracks: [[-135, 135]] })
    expect(knobRing(-135, 270, -135, 0, 10)).toEqual({ active: [-135, 0], tracks: [[10, 135]] })
    expect(knobRing(-135, 270, 0, -45, 10)).toEqual({ active: [-45, 0], tracks: [[-135, -55], [10, 135]] })
    expect(knobRing(0, 360, 0, 90, 10).tracks).toEqual([[100, 350]])
    expect(knobRing(-135, 270, -135, 135, 10).tracks).toEqual([])
  })
})

const at = (type: string, x: number, y: number, o: PointerEventInit = {}) =>
  new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', bubbles: true, ...o })

/** Mounts it with a working v-model and a dial 80px wide at the page's corner */
function knob(props: Record<string, unknown> = {}, options: Record<string, unknown> = {}) {
  const w = mount(MKnob, {
    attachTo: document.body,
    props: { modelValue: 50, 'onUpdate:modelValue': (v: number) => w.setProps({ modelValue: v }), ...props } as never,
    ...options,
  })
  const el = w.get('.m3-knob-dial')
  el.element.getBoundingClientRect = () => ({ left: 0, top: 0, width: 80, height: 80, right: 80, bottom: 80, x: 0, y: 0, toJSON() {} }) as DOMRect
  const down = (x = 40, y = 40, o: PointerEventInit = {}) => el.element.dispatchEvent(at('pointerdown', x, y, o))
  const move = async (x: number, y: number, o: PointerEventInit = {}) => { window.dispatchEvent(at('pointermove', x, y, o)); await nextTick() }
  const up = async (x = 40, y = 40, o: PointerEventInit = {}) => { window.dispatchEvent(at('pointerup', x, y, o)); await nextTick() }
  return { w, el, down, move, up, value: () => w.props('modelValue') }
}

describe('MKnob', () => {
  it('is a named slider with its value and bounds', () => {
    const { w, el } = knob({ label: 'Volume', min: 10, max: 60, format: (v: number) => `${v} dB` })
    expect(el.attributes()).toMatchObject({ role: 'slider', tabindex: '0', 'aria-valuemin': '10', 'aria-valuemax': '60', 'aria-valuenow': '50', 'aria-valuetext': '50 dB' })
    expect(w.get(`[id="${el.attributes('aria-labelledby')}"]`).text()).toBe('Volume')
  })

  it('puts aria attributes on the dial and the rest on the root', () => {
    const { w, el } = knob({ label: 'Volume' }, { attrs: { 'aria-label': 'Master volume', class: 'mine', 'data-x': '1' } })
    expect(el.attributes('aria-label')).toBe('Master volume')
    expect(el.attributes('aria-labelledby')).toBeUndefined()
    expect(w.classes()).toContain('mine')
    expect(w.attributes('data-x')).toBe('1')
    expect(w.attributes('aria-label')).toBeUndefined()
  })

  it('moves with the keys and says change once when they are let go', async () => {
    const { w, el, value } = knob({ defaultValue: 25 })
    for (const [key, v] of [['ArrowUp', 51], ['ArrowRight', 52], ['ArrowDown', 51], ['ArrowLeft', 50], ['PageUp', 60], ['PageDown', 50], ['End', 100], ['Home', 0], ['Delete', 25]] as const) {
      await el.trigger('keydown', { key })
      expect(value()).toBe(v)
    }
    expect(w.emitted('change')).toBeUndefined()
    await el.trigger('keyup', { key: 'Delete' })
    expect(w.emitted('change')).toEqual([[25]])
    await el.trigger('keyup', { key: 'Tab' })
    expect(w.emitted('change')).toHaveLength(1)
  })

  it('leaves keys with modifiers and keys it does not use alone', async () => {
    const { w, el } = knob()
    await el.trigger('keydown', { key: 'ArrowUp', ctrlKey: true })
    await el.trigger('keydown', { key: 'Delete' })
    await el.trigger('keydown', { key: 'a' })
    expect(w.emitted('update:modelValue')).toBeUndefined()
  })

  it('takes float steps', async () => {
    const { el, value } = knob({ modelValue: 0.2, min: 0, max: 1, step: 0.1 })
    await el.trigger('keydown', { key: 'ArrowUp' })
    expect(value()).toBe(0.3)
    expect(el.attributes('aria-valuetext')).toBe('0.3')
  })

  it('goes up dragging up or right, and emits change when released', async () => {
    const { w, down, move, up, value } = knob()
    down()
    await move(40, 38)
    expect(value()).toBe(50)
    await move(40, 0)
    expect(value()).toBe(70)
    await move(60, 0)
    expect(value()).toBe(80)
    expect(w.emitted('change')).toBeUndefined()
    await up()
    expect(w.emitted('change')).toEqual([[80]])
    expect(w.emitted('dragging')).toEqual([[true], [false]])
    await move(0, 0)
    expect(value()).toBe(80)
  })

  it('keeps to one axis, over the distance given', async () => {
    const v = knob({ drag: 'vertical', dragDistance: 100 })
    v.down()
    await v.move(90, 40)
    expect(v.value()).toBe(50)
    await v.move(90, 30)
    expect(v.value()).toBe(60)
    v.w.unmount()
    const h = knob({ drag: 'horizontal' })
    h.down()
    await h.move(60, 0)
    expect(h.value()).toBe(60)
  })

  it('turns finely with Shift', async () => {
    const { down, move, value } = knob()
    down()
    await move(40, 0, { shiftKey: true })
    expect(value()).toBe(52)
  })

  it('answers at once when turning back from an end', async () => {
    const { down, move, value } = knob()
    down()
    await move(40, -400)
    expect(value()).toBe(100)
    await move(40, -380)
    expect(value()).toBe(90)
  })

  it('points where the finger is with a circular drag, without crossing the gap', async () => {
    const { down, move, up, value } = knob({ drag: 'circular' })
    down(40, 10)
    await move(75, 40) // 3 o'clock: 225 of 270 degrees
    expect(value()).toBe(83)
    await move(60, 75) // Just before the end of the scale is 135 degrees; this is past it
    expect(value()).toBe(100)
    await move(20, 75) // The other side of the gap
    expect(value()).toBe(100)
    await move(40, 40) // The center says nothing
    expect(value()).toBe(100)
    await move(75, 40)
    expect(value()).toBe(83)
    await up()
  })

  it('goes round and round when endless', async () => {
    const { down, move, value, el } = knob({ modelValue: 0, min: 0, max: 360, endless: true, drag: 'circular' })
    down(40, 5)
    await move(75, 40)
    expect(value()).toBe(90)
    await move(40, 75)
    await move(5, 40)
    expect(value()).toBe(270)
    await move(40, 5)
    expect(value()).toBe(0)
    expect(el.attributes('role')).toBe('slider')
  })

  it('counts past its scale when free, as a spinbutton', async () => {
    const { el, value } = knob({ modelValue: 99, endless: 'free' })
    await el.trigger('keydown', { key: 'PageUp' })
    expect(value()).toBe(109)
    expect(el.attributes('role')).toBe('spinbutton')
    expect(el.attributes('aria-valuemax')).toBeUndefined()
    await el.trigger('keydown', { key: 'Home' })
    expect(value()).toBe(109)
  })

  it('holds on its detents while dragging, not with Shift', async () => {
    const { down, move, value } = knob({ modelValue: 40, ticks: [0, 50, 100], detents: true })
    down()
    await move(40, 16)
    expect(value()).toBe(50) // 52 without them
    await move(40, 10)
    expect(value()).toBe(55)
  })

  it('Escape and pointercancel put the value back', async () => {
    const { w, el, down, move, value } = knob()
    const outer = vi.fn()
    document.addEventListener('keydown', outer)
    down()
    await move(40, 0)
    el.element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick()
    expect(value()).toBe(50)
    expect(outer).not.toHaveBeenCalled()
    down()
    await move(40, 0)
    window.dispatchEvent(at('pointercancel', 0, 0))
    await nextTick()
    expect(value()).toBe(50)
    expect(w.emitted('change')).toBeUndefined()
    document.removeEventListener('keydown', outer)
  })

  it('a double click goes back to the default value', async () => {
    const { w, down, up, value } = knob({ defaultValue: 10 })
    down()
    await up()
    expect(value()).toBe(50)
    down()
    await up()
    expect(value()).toBe(10)
    expect(w.emitted('change')).toEqual([[10]])
    ;(w.vm as unknown as { reset(): void }).reset()
    expect(w.emitted('change')).toHaveLength(1)
  })

  describe('wheel', () => {
    beforeEach(() => { vi.useFakeTimers() })
    afterEach(() => { vi.useRealTimers() })
    // happy-dom's WheelEvent has no modifier keys
    const wheel = (deltaY: number, o = {}) => Object.assign(new WheelEvent('wheel', { deltaY, cancelable: true, bubbles: true }), o)

    it('turns it only with the focus, letting the page scroll at the ends', async () => {
      const { w, el, value } = knob()
      const before = wheel(-100)
      el.element.dispatchEvent(before)
      expect(before.defaultPrevented).toBe(false)
      expect(value()).toBe(50)
      ;(el.element as HTMLElement).focus()
      const e = wheel(-100)
      el.element.dispatchEvent(e)
      await nextTick()
      expect(e.defaultPrevented).toBe(true)
      expect(value()).toBe(52)
      el.element.dispatchEvent(wheel(100, { shiftKey: true }))
      await nextTick()
      expect(value()).toBe(51)
      expect(w.emitted('change')).toBeUndefined()
      vi.advanceTimersByTime(400)
      expect(w.emitted('change')).toEqual([[51]])
      await w.setProps({ modelValue: 100 })
      const end = wheel(-100)
      el.element.dispatchEvent(end)
      expect(end.defaultPrevented).toBe(false)
    })

    it('hover works without the focus, but not in the middle of a page scroll', async () => {
      const { el, value } = knob({ wheel: 'hover' })
      vi.advanceTimersByTime(1000)
      window.dispatchEvent(new Event('scroll'))
      el.element.dispatchEvent(wheel(-100))
      await nextTick()
      expect(value()).toBe(50)
      vi.advanceTimersByTime(400)
      // A trackpad's small steps add up
      for (let i = 0; i < 4; i++) el.element.dispatchEvent(wheel(-10))
      await nextTick()
      expect(value()).toBe(52)
    })
  })

  it('does nothing disabled or read-only', async () => {
    for (const state of ['disabled', 'readonly']) {
      const { w, el, down, move } = knob({ [state]: true, defaultValue: 0 })
      down()
      await move(40, 0)
      await el.trigger('keydown', { key: 'ArrowUp' })
      expect(w.emitted('update:modelValue')).toBeUndefined()
      expect(el.attributes(`aria-${state}`)).toBe('true')
      expect(el.attributes('tabindex')).toBe(state === 'disabled' ? '-1' : '0')
      w.unmount()
    }
  })

  it('draws ticks and shows the label of the one it is on', async () => {
    const { w, el } = knob({ modelValue: 0, min: 0, max: 2, ticks: [{ value: 0, label: 'Off' }, { value: 1, label: 'Low' }, { value: 2, label: 'High' }, { value: 9 }], minorTicks: 1 })
    expect(w.findAll('[data-knob-tick]')).toHaveLength(3)
    expect(w.findAll('[data-knob-minor]')).toHaveLength(2)
    expect(el.attributes('aria-valuetext')).toBe('Off')
    expect(w.get('.m3-knob-center').text()).toBe('Off')
  })

  it('shows the value where asked and hands it to the center slot', async () => {
    const small = knob({ size: 'sm' })
    expect(small.w.find('.m3-knob-center').exists()).toBe(false)
    expect(small.w.get('.m3-knob-below').text()).toBe('50')
    const { w, down, move } = knob({ valueDisplay: 'drag', label: 'Cutoff' })
    expect(w.find('.m3-knob-label-value').exists()).toBe(false)
    down()
    await move(40, 0)
    expect(w.get('.m3-knob-label-value').text()).toBe('70')
    const slot = knob({}, { slots: { center: '<template #center="{ formatted, fraction }">{{ formatted }}/{{ fraction }}</template>' } })
    expect(slot.w.get('.m3-knob-center').text()).toBe('50/0.5')
  })

  it('survives an empty scale and no value', async () => {
    const { w, el } = knob({ modelValue: undefined, min: 5, max: 5 })
    expect(el.attributes('aria-valuenow')).toBe('5')
    await el.trigger('keydown', { key: 'ArrowUp' })
    expect(w.emitted('update:modelValue')).toBeUndefined()
    expect(w.html()).not.toContain('NaN')
  })

  it('stops listening when it goes away in the middle of a drag', async () => {
    const { w, down } = knob()
    down()
    const remove = vi.spyOn(window, 'removeEventListener')
    w.unmount()
    expect(remove.mock.calls.map((c) => c[0])).toEqual(expect.arrayContaining(['pointermove', 'pointerup', 'pointercancel', 'keydown']))
    remove.mockRestore()
  })
})
