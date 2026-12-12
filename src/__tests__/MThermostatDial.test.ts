import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import MThermostatDial from '../components/MThermostatDial.vue'
import { activeMode, angleToFraction, angleToValue, pointerAngle, snapToStep } from '../composables/_thermostat'

describe('thermostat math', () => {
  it('measures angles clockwise from 12 o\'clock', () => {
    expect(pointerAngle(100, 0, 100, 100)).toBeCloseTo(0)
    expect(pointerAngle(200, 100, 100, 100)).toBeCloseTo(90)
    expect(pointerAngle(0, 100, 100, 100)).toBeCloseTo(-90)
  })

  it('maps the 270° scale to 0–1 and sends the bottom gap to the nearer end', () => {
    expect(angleToFraction(-135)).toBeCloseTo(0)
    expect(angleToFraction(0)).toBeCloseTo(0.5)
    expect(angleToFraction(135)).toBeCloseTo(1)
    expect(angleToFraction(160)).toBe(1)
    expect(angleToFraction(-160)).toBe(0)
  })

  it('snaps to the step without float dust and clamps', () => {
    expect(snapToStep(21.26, 10, 32, 0.5)).toBe(21.5)
    expect(snapToStep(21.74, 10, 32, 0.5)).toBe(21.5)
    expect(snapToStep(5, 10, 32, 0.5)).toBe(10)
    expect(snapToStep(40, 10, 32, 0.5)).toBe(32)
    expect(snapToStep(0.1 + 0.2, 0, 1, 0.1)).toBe(0.3)
    expect(angleToValue(0, 10, 30, 1)).toBe(20)
  })

  it('works out what auto is doing from the current temperature', () => {
    expect(activeMode('auto', 21, 18)).toBe('heat')
    expect(activeMode('auto', 21, 25)).toBe('cool')
    expect(activeMode('auto', 21, 21.2)).toBe('auto')
    expect(activeMode('auto', 21, null)).toBe('auto')
    expect(activeMode('heat', 21, 25)).toBe('heat')
  })
})

function rect(el: Element, size = 200) {
  el.getBoundingClientRect = () => ({ left: 0, top: 0, width: size, height: size, right: size, bottom: size, x: 0, y: 0, toJSON() {} }) as DOMRect
}

describe('MThermostatDial', () => {
  it('is a slider with the value, bounds and a text with unit and mode', () => {
    const w = mount(MThermostatDial, { props: { modelValue: 21.5, current: 19, mode: 'heat' } })
    const el = w.get('[role="slider"]')
    expect(el.attributes('aria-valuenow')).toBe('21.5')
    expect(el.attributes('aria-valuemin')).toBe('10')
    expect(el.attributes('aria-valuemax')).toBe('32')
    expect(el.attributes('aria-valuetext')).toMatch(/21\.5.*°C.*Heating/)
    expect(w.text()).toContain('21.5')
    expect(w.text()).toContain('Indoor 19')
    expect(w.find('[data-thermostat-current]').exists()).toBe(true)
  })

  it('steps with the arrow keys, Page keys, Home and End, and emits change', async () => {
    const w = mount(MThermostatDial, { props: { modelValue: 20, step: 0.5 } })
    const el = w.get('[role="slider"]')
    await el.trigger('keydown', { key: 'ArrowUp' })
    await el.trigger('keydown', { key: 'ArrowLeft' })
    await el.trigger('keydown', { key: 'PageUp' })
    await el.trigger('keydown', { key: 'End' })
    await el.trigger('keydown', { key: 'Home' })
    expect(w.emitted('update:modelValue')!.map((e) => e[0])).toEqual([20.5, 19.5, 22, 32, 10])
    expect(w.emitted('change')).toHaveLength(5)
  })

  it('turns with the wheel', async () => {
    const w = mount(MThermostatDial, { props: { modelValue: 20, step: 1 } })
    await w.get('[role="slider"]').trigger('wheel', { deltaY: -100 })
    await w.get('[role="slider"]').trigger('wheel', { deltaY: 100 })
    expect(w.emitted('update:modelValue')!.map((e) => e[0])).toEqual([21, 19])
  })

  it('follows a drag around the ring and commits on release', async () => {
    const w = mount(MThermostatDial, { props: { modelValue: 20, min: 10, max: 30, step: 1, size: 200 } })
    const el = w.get('[role="slider"]')
    rect(el.element)
    // Top of the ring = the middle of the scale
    el.element.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, clientY: 10, pointerId: 1, bubbles: true }))
    // Right of the ring = 225° of the 270° sweep (10 + 20 × 5/6 ≈ 27)
    el.element.dispatchEvent(new PointerEvent('pointermove', { clientX: 190, clientY: 100, pointerId: 1, bubbles: true }))
    el.element.dispatchEvent(new PointerEvent('pointerup', { clientX: 190, clientY: 100, pointerId: 1, bubbles: true }))
    const values = w.emitted('update:modelValue')!.map((e) => e[0])
    expect(values).toEqual([27])
    expect(w.emitted('change')).toBeTruthy()
  })

  it('ignores presses in the middle and when disabled', async () => {
    const w = mount(MThermostatDial, { props: { modelValue: 20, size: 200 } })
    const el = w.get('[role="slider"]')
    rect(el.element)
    el.element.dispatchEvent(new PointerEvent('pointerdown', { clientX: 110, clientY: 100, pointerId: 1, bubbles: true }))
    expect(w.emitted('update:modelValue')).toBeUndefined()
    await w.setProps({ disabled: true })
    await el.trigger('keydown', { key: 'ArrowUp' })
    expect(w.emitted('update:modelValue')).toBeUndefined()
    expect(el.attributes('tabindex')).toBe('-1')
  })

  it('labels the mode, auto included, and formats °F', () => {
    const cool = mount(MThermostatDial, { props: { modelValue: 70, current: 75, mode: 'auto', unit: 'fahrenheit', min: 50, max: 90, step: 1 } })
    expect(cool.text()).toContain('Cooling')
    expect(cool.get('[role="slider"]').attributes('aria-valuetext')).toMatch(/70.*°F/)
    const off = mount(MThermostatDial, { props: { modelValue: 20, mode: 'off' } })
    expect(off.text()).toContain('Off')
  })
})
