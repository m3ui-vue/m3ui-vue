import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import MTextField from '../components/MTextField.vue'

// Compose's prefix / suffix: text around the value, shown while focused or filled, fading on FastEffects
describe('MTextField prefix / suffix', () => {
  it('draws them next to the value, hidden until the field is focused or filled', () => {
    const w = mount(MTextField, { props: { modelValue: '', label: 'Site', prefix: 'www.', suffix: '.com' } })
    const spans = w.findAll('span[aria-hidden="true"]').filter((s) => ['www.', '.com'].includes(s.text()))
    expect(spans.map((s) => s.text())).toEqual(['www.', '.com'])
    for (const s of spans) {
      expect(s.classes()).toEqual(expect.arrayContaining(['opacity-0', 'peer-focus:opacity-100', 'peer-[&:not(:placeholder-shown)]:opacity-100']))
      expect(s.classes()).toContain('pt-6')
    }
    expect(spans[0]!.classes()).toContain('start-4')
    expect(spans[1]!.classes()).toContain('end-4')
  })

  it('always shown when the label never expands (always minimized)', () => {
    const w = mount(MTextField, { props: { modelValue: '', label: 'Site', prefix: 'www.', labelAlwaysMinimized: true } })
    const p = w.findAll('span').find((s) => s.text() === 'www.')!
    expect(p.classes()).not.toContain('opacity-0')
  })

  it('pads the input by their width', async () => {
    const w = mount(MTextField, { props: { modelValue: 'x', label: 'Site', prefix: 'www.', suffix: '.com' } })
    const style = (w.find('input').element as HTMLElement).style
    expect(style.paddingInlineStart).toBe('16px')
    expect(style.paddingInlineEnd).toBe('16px')
  })

  it('none in a multiline field', () => {
    const w = mount(MTextField, { props: { modelValue: '', label: 'Notes', prefix: 'www.', multiline: true } })
    expect(w.findAll('span').some((s) => s.text() === 'www.')).toBe(false)
  })

  it('the placeholder fades (SlowEffects in, FastEffects out)', () => {
    const w = mount(MTextField, { props: { modelValue: '', label: 'Email', placeholder: 'me@example.com' } })
    expect(w.find('input').classes()).toContain('m3-field-ph')
  })
})
