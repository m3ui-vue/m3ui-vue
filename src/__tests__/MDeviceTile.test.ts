import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import MDeviceTile from '../components/MDeviceTile.vue'
import MSlider from '../components/MSlider.vue'

describe('MDeviceTile', () => {
  it('is a switch named by the label, described by its status', () => {
    const w = mount(MDeviceTile, { props: { label: 'Desk lamp', type: 'light' } })
    const sw = w.get('[role="switch"]')
    expect(sw.attributes('aria-checked')).toBe('false')
    expect(sw.attributes('aria-label')).toBe('Desk lamp')
    const status = w.get(`#${sw.attributes('aria-describedby')}`)
    expect(status.text()).toBe('Off')
    expect(w.text()).toContain('lightbulb')
  })

  it('toggles on a click anywhere on the tile', async () => {
    const w = mount(MDeviceTile, { props: { label: 'Plug', type: 'plug', modelValue: false } })
    await w.get('[role="switch"]').trigger('click')
    expect(w.emitted('update:modelValue')![0]).toEqual([true])
    await w.setProps({ modelValue: true })
    expect(w.get('[role="switch"]').attributes('aria-checked')).toBe('true')
    expect(w.attributes('data-on')).toBeDefined()
    await w.get('[role="switch"]').trigger('click')
    expect(w.emitted('update:modelValue')![1]).toEqual([false])
  })

  it('says Locked/Unlocked for a lock and swaps its icon', async () => {
    const w = mount(MDeviceTile, { props: { label: 'Front door', type: 'lock', modelValue: true } })
    expect(w.text()).toContain('Locked')
    expect(w.text()).toContain('lock')
    await w.setProps({ modelValue: false })
    expect(w.text()).toContain('Unlocked')
    expect(w.text()).toContain('lock_open')
  })

  it('shows the level in the status, and a slider in the large size', async () => {
    const w = mount(MDeviceTile, { props: { label: 'Ceiling', type: 'light', modelValue: true, level: 60 } })
    expect(w.text()).toContain('On · 60%')
    expect(w.findComponent(MSlider).exists()).toBe(false)
    await w.setProps({ size: 'large' })
    const slider = w.findComponent(MSlider)
    expect(slider.exists()).toBe(true)
    slider.vm.$emit('update:modelValue', 80)
    expect(w.emitted('update:level')![0]).toEqual([80])
    // Moving the slider doesn't toggle the tile
    expect(w.emitted('update:modelValue')).toBeUndefined()
  })

  it('takes a custom status and does nothing when disabled', async () => {
    const w = mount(MDeviceTile, { props: { label: 'Camera', type: 'camera', status: 'Recording', disabled: true } })
    expect(w.text()).toContain('Recording')
    const sw = w.get('[role="switch"]')
    expect(sw.attributes('disabled')).toBeDefined()
    await sw.trigger('click')
    expect(w.emitted('update:modelValue')).toBeUndefined()
  })

  it('springs its corners rounder when on', async () => {
    document.documentElement.dataset.m3Motion = 'reduce'
    const w = mount(MDeviceTile, { props: { label: 'Fan', type: 'fan' } })
    expect((w.element as HTMLElement).style.borderRadius).toBe('20px')
    await w.setProps({ modelValue: true })
    expect((w.element as HTMLElement).style.borderRadius).toBe('36px')
    delete document.documentElement.dataset.m3Motion
  })
})
