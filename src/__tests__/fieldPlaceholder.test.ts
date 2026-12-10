import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import MTextField from '../components/MTextField.vue'
import MAutocomplete from '../components/MAutocomplete.vue'
import MMultiAutocomplete from '../components/MMultiAutocomplete.vue'
import MTagInput from '../components/MTagInput.vue'
import MSelect from '../components/MSelect.vue'

// Compose's placeholderOpacity: hidden behind an expanded label until focus (fading, m3-field-ph), but always
// shown when there is no label to expand (showExpandedLabel = label != null && …)
const options = [{ label: 'One', value: 1 }]
const fields = [
  ['MTextField', MTextField, { modelValue: '' }],
  ['MAutocomplete', MAutocomplete, { modelValue: null, options }],
  ['MMultiAutocomplete', MMultiAutocomplete, { modelValue: [], options }],
  ['MTagInput', MTagInput, { modelValue: [] }],
] as const

describe('field placeholder', () => {
  for (const [name, C, base] of fields) {
    it(`${name}: with a label it fades in on focus`, () => {
      const w = mount(C as never, { props: { ...base, label: 'L', placeholder: 'Type' } })
      const input = w.find('input')
      expect(input.attributes('placeholder')).toBe('Type')
      expect(input.classes()).toContain('m3-field-ph')
    })
    it(`${name}: without a label it is always shown`, () => {
      const w = mount(C as never, { props: { ...base, placeholder: 'Type' } })
      const input = w.find('input')
      expect(input.attributes('placeholder')).toBe('Type')
      expect(input.classes()).toContain('m3-field-ph-on')
    })
  }
  it('MSelect and MAutocomplete take a prefix and a suffix', () => {
    for (const [C, base] of [[MSelect, { modelValue: 1 }], [MAutocomplete, { modelValue: 1 }]] as const) {
      const w = mount(C as never, { props: { ...base, options, label: 'L', prefix: '$', suffix: 'kg' } })
      expect(w.findAll('span[aria-hidden="true"]').map((s) => s.text())).toEqual(expect.arrayContaining(['$', 'kg']))
    }
  })
})

// Compose's text sits under the label, whose height eases 24dp → 16dp with it: the placeholder and affixes rise
// 8dp as the label floats (m3-field-shift, CSS on the unfocused empty input)
describe('text rising with the label', () => {
  it('a filled field with an expanding label shifts its text and affixes', () => {
    const w = mount(MTextField, { props: { modelValue: '', label: 'L', placeholder: 'P', prefix: '$' } })
    expect(w.find('input').classes()).toContain('m3-field-shift')
    expect(w.find('span[aria-hidden="true"]').classes()).toContain('translate-y-2')
  })
  it('not when the label never expands, or on the outlined border', () => {
    for (const props of [{ labelAlwaysMinimized: true }, { labelPosition: 'above' }, { variant: 'outlined' }, { label: undefined }, { density: 'compact' }]) {
      const w = mount(MTextField, { props: { modelValue: '', label: 'L', placeholder: 'P', ...props } as never })
      expect(w.find('input').classes()).not.toContain('m3-field-shift')
    }
  })
})

// Toggling labelAlwaysMinimized retargets the fade (Compose animates placeholderOpacity to the new target) instead of
// swapping to a fixed color
describe('placeholder on a label switch', () => {
  it('keeps the fading class and switches it on', async () => {
    const w = mount(MTextField, { props: { modelValue: '', label: 'L', placeholder: 'P' } })
    const input = w.find('input')
    expect(input.classes()).toContain('m3-field-ph')
    expect(input.classes()).not.toContain('m3-field-ph-on')
    await w.setProps({ labelAlwaysMinimized: true })
    expect(input.classes()).toEqual(expect.arrayContaining(['m3-field-ph', 'm3-field-ph-on', 'm3-field-anim']))
  })
})
