import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import MSlider from '../components/MSlider.vue'

// The slider's accessible name lands on the element with role="slider" (the group of a range): `label` through
// aria-labelledby, a consumer's aria-label / aria-labelledby moved off the root

let w: VueWrapper | undefined
afterEach(() => { w?.unmount(); w = undefined })

describe('MSlider accessible name', () => {
  it('links label to the slider with aria-labelledby', () => {
    w = mount(MSlider, { props: { modelValue: 30, label: 'Volume' } })
    const slider = w.find('[role="slider"]')
    const id = slider.attributes('aria-labelledby')
    expect(id).toBeTruthy()
    expect(w.find(`[id="${id}"]`).text()).toBe('Volume')
  })

  it('moves a consumer aria-label from the root onto the slider, over label', () => {
    w = mount(MSlider, { props: { modelValue: 30, label: 'Volume' }, attrs: { 'aria-label': 'Media volume', class: 'my-slider' } })
    const slider = w.find('[role="slider"]')
    expect(slider.attributes('aria-label')).toBe('Media volume')
    expect(slider.attributes('aria-labelledby')).toBeUndefined()
    expect(w.element.getAttribute('aria-label')).toBeNull()
    // Other attrs still land on the root
    expect(w.classes()).toContain('my-slider')
  })

  it('moves a consumer aria-labelledby onto the slider', () => {
    w = mount(MSlider, { props: { modelValue: 30 }, attrs: { 'aria-labelledby': 'ext' } })
    expect(w.find('[role="slider"]').attributes('aria-labelledby')).toBe('ext')
    expect(w.element.getAttribute('aria-labelledby')).toBeNull()
  })

  it('range: names the group the same way, thumbs keep their start/end labels', () => {
    w = mount(MSlider, { props: { modelValue: [20, 60], variant: 'range', label: 'Price' } })
    const group = w.find('[role="group"]')
    const id = group.attributes('aria-labelledby')
    expect(w.find(`[id="${id}"]`).text()).toBe('Price')
    w.unmount()
    w = mount(MSlider, { props: { modelValue: [20, 60], variant: 'range' }, attrs: { 'aria-label': 'Price range' } })
    expect(w.find('[role="group"]').attributes('aria-label')).toBe('Price range')
    expect(w.findAll('[role="slider"]').every((t) => !!t.attributes('aria-label'))).toBe(true)
  })
})
