import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import type { Component } from 'vue'
import MTextField from '../components/MTextField.vue'
import MNumberField from '../components/MNumberField.vue'
import MMaskField from '../components/MMaskField.vue'
import MTagInput from '../components/MTagInput.vue'
import MSelect from '../components/MSelect.vue'
import MMultiSelect from '../components/MMultiSelect.vue'
import MAutocomplete from '../components/MAutocomplete.vue'
import MMultiAutocomplete from '../components/MMultiAutocomplete.vue'
import MAddressField from '../components/MAddressField.vue'
import MMentionField from '../components/MMentionField.vue'

// leadingIconFilled: the field's leading icon on Material Symbols' FILL axis (Compose's samples use Icons.Filled)
const fields: [string, Component, Record<string, unknown>][] = [
  ['MTextField', MTextField, { modelValue: '' }],
  ['MNumberField', MNumberField, { modelValue: 1 }],
  ['MMaskField', MMaskField, { modelValue: '', mask: '###' }],
  ['MTagInput', MTagInput, { modelValue: [] }],
  ['MSelect', MSelect, { modelValue: null, options: [] }],
  ['MMultiSelect', MMultiSelect, { modelValue: [], options: [] }],
  ['MAutocomplete', MAutocomplete, { modelValue: null, options: [] }],
  ['MMultiAutocomplete', MMultiAutocomplete, { modelValue: [], options: [] }],
  ['MAddressField', MAddressField, { modelValue: null, search: async () => [] }],
  ['MMentionField', MMentionField, { modelValue: '', users: [] }],
]
const icon = (w: ReturnType<typeof mount>) => w.findAll('.material-symbols-outlined').find((e) => e.text() === 'favorite')!

describe('leadingIconFilled', () => {
  for (const [name, C, props] of fields) {
    it(`${name}: fills the leading icon only when asked`, () => {
      const outlined = mount(C, { props: { ...props, label: 'L', leadingIcon: 'favorite' } })
      expect(icon(outlined).attributes('style') ?? '').not.toContain("'FILL' 1")
      const filled = mount(C, { props: { ...props, label: 'L', leadingIcon: 'favorite', leadingIconFilled: true } })
      expect(icon(filled).attributes('style')).toContain("'FILL' 1")
    })
  }
})
