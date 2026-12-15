import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import MQuantityStepper from '../components/MQuantityStepper.vue'

function stepper(props: Record<string, unknown> = {}) {
  const w: any = mount(MQuantityStepper, {
    props: { modelValue: 2, ...props, 'onUpdate:modelValue': (v: number) => w.setProps({ modelValue: v }) },
  })
  return w
}
const dec = (w: any) => w.find('.m3-quantity-stepper-dec')
const inc = (w: any) => w.find('.m3-quantity-stepper-inc')

describe('MQuantityStepper', () => {
  it('steps with its buttons inside min and max', async () => {
    const w = stepper({ max: 3 })
    await inc(w).trigger('click')
    expect(w.props('modelValue')).toBe(3)
    expect(inc(w).attributes('disabled')).toBeDefined()
    await dec(w).trigger('click')
    await dec(w).trigger('click')
    expect(w.props('modelValue')).toBe(1)
    expect(dec(w).attributes('disabled')).toBeDefined()
  })

  it('removable: at the minimum the − is a delete button that emits remove', async () => {
    const w = stepper({ modelValue: 1, removable: true })
    expect(dec(w).attributes('disabled')).toBeUndefined()
    expect(dec(w).attributes('aria-label')).toBe('Remove')
    await dec(w).trigger('click')
    expect(w.emitted('remove')).toHaveLength(1)
    expect(w.props('modelValue')).toBe(1)
    await w.setProps({ modelValue: 2 })
    expect(dec(w).attributes('aria-label')).toBe('Decrease quantity')
  })

  it('is a spinbutton: arrows, Page Up / Down, Home / End, and a typed number clamped and rounded on Enter or blur', async () => {
    const w = stepper({ max: 50 })
    const input = w.find('input')
    expect(input.attributes('role')).toBe('spinbutton')
    expect(input.attributes('aria-valuenow')).toBe('2')
    await input.trigger('keydown', { key: 'ArrowUp' })
    expect(w.props('modelValue')).toBe(3)
    await input.trigger('keydown', { key: 'PageUp' })
    expect(w.props('modelValue')).toBe(13)
    await input.trigger('keydown', { key: 'End' })
    expect(w.props('modelValue')).toBe(50)
    await input.trigger('keydown', { key: 'Home' })
    expect(w.props('modelValue')).toBe(1)
    await input.setValue('7.6')
    await input.trigger('keydown', { key: 'Enter' })
    expect(w.props('modelValue')).toBe(8)
    await input.setValue('900')
    await input.trigger('blur')
    expect(w.props('modelValue')).toBe(50)
    await input.setValue('abc')
    await input.trigger('blur')
    expect((input.element as HTMLInputElement).value).toBe('50')
  })

  it('decimal steps keep their own decimals', async () => {
    const w = stepper({ modelValue: 0.5, min: 0, step: 0.1 })
    await inc(w).trigger('click')
    await inc(w).trigger('click')
    await inc(w).trigger('click')
    expect(w.props('modelValue')).toBe(0.8)
  })
})
