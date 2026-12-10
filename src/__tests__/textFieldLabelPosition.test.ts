import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import MTextField from '../components/MTextField.vue'

// Compose's TextFieldLabelPosition (Inside / Cutout / Above) and isAlwaysMinimized
describe('MTextField labelPosition', () => {
  it('above: the label sits before the box, small, and the placeholder always shows', () => {
    const w = mount(MTextField, { props: { modelValue: '', label: 'Email', placeholder: 'me@example.com', labelPosition: 'above', variant: 'outlined' } })
    const labels = w.findAll('label')
    expect(labels.length).toBe(1)
    const label = labels[0]!
    expect(label.classes()).toContain('text-body-small')
    expect(label.element.nextElementSibling!.contains(w.find('input').element)).toBe(true)
    const input = w.find('input').classes()
    expect(input).toContain('placeholder:text-on-surface-variant')
    expect(input).not.toContain('placeholder:text-transparent')
    expect(input).toContain('py-4')
    // no cutout: no offset for a label on the border
    expect(w.find('input').element.parentElement!.classList.contains('mt-2')).toBe(false)
  })

  it('inside on an outlined field: the label inside the box, no cutout', () => {
    const w = mount(MTextField, { props: { modelValue: '', label: 'L', labelPosition: 'inside', variant: 'outlined' } })
    expect(w.find('label').classes()).toContain('peer-focus:top-2')
    expect(w.find('input').classes()).toContain('pt-6')
  })

  it('labelAlwaysMinimized: the label stays small at the top and the placeholder shows unfocused', () => {
    const w = mount(MTextField, { props: { modelValue: '', label: 'Email', placeholder: 'me@example.com', labelAlwaysMinimized: true, tonal: true } })
    const label = w.find('label').classes()
    expect(label).toEqual(expect.arrayContaining(['top-2', 'text-label-small']))
    expect(label.join(' ')).not.toContain('peer-focus:top-2')
    expect(w.find('input').classes()).toContain('placeholder:text-on-surface-variant')
  })

  it('labelAlwaysMinimized on a cutout field keeps the label on the border', () => {
    const w = mount(MTextField, { props: { modelValue: '', label: 'Email', labelAlwaysMinimized: true, variant: 'outlined' } })
    expect(w.find('label').classes()).toContain('-top-2.5')
  })
})
