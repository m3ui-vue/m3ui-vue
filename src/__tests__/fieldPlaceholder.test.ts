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
      expect(input.classes()).not.toContain('m3-field-ph')
      expect(input.classes()).toContain('placeholder:text-on-surface-variant')
    })
  }
  it('MSelect and MAutocomplete take a prefix and a suffix', () => {
    for (const [C, base] of [[MSelect, { modelValue: 1 }], [MAutocomplete, { modelValue: 1 }]] as const) {
      const w = mount(C as never, { props: { ...base, options, label: 'L', prefix: '$', suffix: 'kg' } })
      expect(w.findAll('span[aria-hidden="true"]').map((s) => s.text())).toEqual(expect.arrayContaining(['$', 'kg']))
    }
  })
})
