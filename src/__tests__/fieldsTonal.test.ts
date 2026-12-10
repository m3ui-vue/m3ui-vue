import { describe, it, expect } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import type { Component } from 'vue'
import MSelect from '../components/MSelect.vue'
import MMultiSelect from '../components/MMultiSelect.vue'
import MAutocomplete from '../components/MAutocomplete.vue'
import MMultiAutocomplete from '../components/MMultiAutocomplete.vue'
import MTagInput from '../components/MTagInput.vue'
import MNumberField from '../components/MNumberField.vue'
import MMaskField from '../components/MMaskField.vue'
import MPhoneInput from '../components/MPhoneInput.vue'
import MDatePicker from '../components/MDatePicker.vue'
import MDateRangePicker from '../components/MDateRangePicker.vue'
import MTimePicker from '../components/MTimePicker.vue'
import MColorPicker from '../components/MColorPicker.vue'

const options = [{ label: 'One', value: 1 }]
const fields: [string, Component, Record<string, unknown>, boolean][] = [
  ['MSelect', MSelect, { options, modelValue: null }, true],
  ['MMultiSelect', MMultiSelect, { options, modelValue: [] }, true],
  ['MAutocomplete', MAutocomplete, { options, modelValue: null }, true],
  ['MMultiAutocomplete', MMultiAutocomplete, { options, modelValue: [] }, true],
  ['MTagInput', MTagInput, { modelValue: [] }, true],
  ['MNumberField', MNumberField, { modelValue: 1 }, true],
  ['MMaskField', MMaskField, { modelValue: '', mask: '###' }, true],
  ['MPhoneInput', MPhoneInput, { modelValue: '' }, true],
  ['MDatePicker', MDatePicker, { modelValue: null }, false],
  ['MDateRangePicker', MDateRangePicker, { modelValue: { start: null, end: null } }, false],
  ['MTimePicker', MTimePicker, { modelValue: null }, false],
  ['MColorPicker', MColorPicker, { modelValue: '#ff0000' }, false],
]

// The expressive fields of MTextField's `tonal` (roundedShape + tonalColors()), in every field on the shared box
describe('tonal on every field', () => {
  for (const [name, C, props, hasFilled] of fields) {
    it(`${name}: outlined tonal has a 12dp outline-variant box and its label inside, not on the border`, () => {
      const w = mount(C, { props: { ...props, label: 'Label', variant: 'outlined', tonal: true }, attachTo: document.body })
      const box = w.find('.rounded-md')
      expect(box.exists()).toBe(true)
      expect(box.classes()).toContain('border-outline-variant')
      const label = w.findAll('label').find((l) => l.text().startsWith('Label'))!
      expect(label.classes().join(' ')).not.toContain('-top-2.5')
      expect(w.html()).not.toContain('mt-2')
      // focus thickens the border with an inset ring, never a wider border (a chip field would grow)
      expect(w.html()).not.toMatch(/\bborder-2\b/)
      w.unmount()
    })
    if (hasFilled) {
      it(`${name}: filled tonal is on surface-container with no indicator line`, () => {
        const w = mount(C, { props: { ...props, label: 'Label', tonal: true }, attachTo: document.body })
        const box = w.find('.rounded-md')
        expect(box.classes()).toEqual(expect.arrayContaining(['bg-surface-container', 'border-b-transparent']))
        expect(box.classes().join(' ')).not.toMatch(/border-b-on-surface-variant|surface-container-highest/)
        w.unmount()
      })
    }
  }

  it('MMultiSelect outlined tonal: opening it thickens the border with an inset ring, not a wider border (no 2px growth)', async () => {
    const w = mount(MMultiSelect, { props: { options, modelValue: [1], searchable: false, label: 'Label', variant: 'outlined', tonal: true }, attachTo: document.body })
    const t = w.find('[aria-haspopup="listbox"]')
    await t.trigger('click'); await nextTick()
    expect(t.classes()).toContain('shadow-[inset_0_0_0_1px_var(--color-outline-variant)]')
    expect(t.classes()).not.toContain('border-2')
    w.unmount()
  })
})
