import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import MTextField from '../components/MTextField.vue'
import MNumberField from '../components/MNumberField.vue'

// The expressive text fields (Compose's ExpressiveTextFieldSample / ExpressiveOutlinedTextFieldSample):
// roundedShape (12dp) + tonalColors(), the outlined one with its label inside the box
describe('MTextField tonal', () => {
  it('filled: 12dp, surface-container, no indicator line, a label that stays on-surface-variant', () => {
    const w = mount(MTextField, { props: { modelValue: '', label: 'Name', tonal: true } })
    const input = w.find('input').classes()
    expect(input).toEqual(expect.arrayContaining(['rounded-md', 'bg-surface-container', 'border-b-transparent']))
    expect(input.join(' ')).not.toMatch(/focus:border-b-primary|rounded-t-xs|surface-container-highest/)
    const label = w.find('label').classes().join(' ')
    expect(label).toContain('text-on-surface-variant')
    expect(label).not.toContain('peer-focus:text-primary')
  })

  it('filled in error: error-container', () => {
    const w = mount(MTextField, { props: { modelValue: '', label: 'Name', tonal: true, error: 'Required' } })
    expect(w.find('input').classes()).toContain('bg-error-container')
    expect(w.find('label').classes()).toContain('text-error')
  })

  it('outlined: outline-variant border (2dp focused), the label inside the box, no cutout', () => {
    const w = mount(MTextField, { props: { modelValue: '', label: 'Name', variant: 'outlined', tonal: true } })
    const input = w.find('input').classes()
    expect(input).toEqual(expect.arrayContaining(['rounded-md', 'border-outline-variant', 'focus:shadow-[inset_0_0_0_1px_var(--color-outline-variant)]', 'pt-6']))
    expect(input.join(' ')).not.toMatch(/focus:border-primary|focus:border-2/)
    const label = w.find('label').classes().join(' ')
    expect(label).toContain('peer-focus:top-2')
    expect(label).not.toContain('-top-2.5')
    expect(w.find('input').element.parentElement!.classList.contains('mt-2')).toBe(false)
  })

  it('without a label the value is centered, not left under a label that isn\'t there', () => {
    for (const props of [{ tonal: true }, { variant: 'filled' }, { tonal: true, variant: 'outlined' }]) {
      const input = mount(MTextField, { props: { modelValue: 'x', placeholder: 'No name', ...props } }).find('input').classes()
      expect(input).toContain('py-4')
      expect(input).not.toContain('pt-6')
    }
    const dense = mount(MTextField, { props: { modelValue: 'x', tonal: true, density: 'compact' } }).find('input').classes()
    expect(dense).toContain('py-0')
    const num = mount(MNumberField, { props: { modelValue: 3, tonal: true, stepper: true, suffix: 'cm' } }).find('input').classes()
    expect(num).toContain('py-4')
    // With a label, filled keeps its room for it
    expect(mount(MTextField, { props: { modelValue: '', label: 'Name', tonal: true } }).find('input').classes()).toContain('pt-6')
  })
})
