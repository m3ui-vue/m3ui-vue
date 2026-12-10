import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import MPinInput from '../components/MPinInput.vue'

// Tonal boxes: 12dp, surface-container (filled) or outline-variant (outlined), error → error-container
describe('MPinInput tonal', () => {
  it('filled tonal boxes', () => {
    const w = mount(MPinInput, { props: { length: 4, tonal: true } })
    const c = w.find('input').classes()
    expect(c).toEqual(expect.arrayContaining(['rounded-md', 'bg-surface-container']))
    expect(c).not.toContain('bg-surface-container-highest')
  })
  it('outlined tonal boxes', () => {
    const c = mount(MPinInput, { props: { length: 4, tonal: true, variant: 'outlined' } }).find('input').classes()
    expect(c).toEqual(expect.arrayContaining(['rounded-md', 'border-outline-variant']))
  })
  it('error fills the tonal box with error-container', () => {
    const c = mount(MPinInput, { props: { length: 4, tonal: true, error: true } }).find('input').classes()
    expect(c).toContain('bg-error-container')
  })
  it('keeps the standard boxes by default', () => {
    const c = mount(MPinInput, { props: { length: 4 } }).find('input').classes()
    expect(c).toEqual(expect.arrayContaining(['rounded-t-xs', 'bg-surface-container-highest']))
  })
})
