import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h, nextTick } from 'vue'
import MNumberField from '../components/MNumberField.vue'
import MMaskField from '../components/MMaskField.vue'
import MTextFieldGroup from '../components/MTextFieldGroup.vue'

// The fields on _MFieldShell get what MTextField has: label positions, prefix/suffix, the connected group
const fields = [
  ['MNumberField', MNumberField, { modelValue: 1 }],
  ['MMaskField', MMaskField, { modelValue: '', mask: '###' }],
] as const

describe('fields on the shared shell', () => {
  for (const [name, C, base] of fields) {
    it(`${name}: label above the box`, () => {
      const w = mount(C as never, { props: { ...base, label: 'L', labelPosition: 'above', variant: 'outlined' } })
      const labels = w.findAll('label')
      expect(labels.length).toBe(1)
      expect(labels[0]!.classes()).toContain('text-body-small')
      expect(w.find('input').classes()).toContain('py-4')
    })
    it(`${name}: always-minimized label`, () => {
      const w = mount(C as never, { props: { ...base, label: 'L', labelAlwaysMinimized: true } })
      expect(w.find('label').classes()).toEqual(expect.arrayContaining(['top-2', 'text-label-small']))
    })
    it(`${name}: prefix and suffix`, () => {
      const w = mount(C as never, { props: { ...base, label: 'L', prefix: '$', suffix: 'kg' } })
      expect(w.findAll('span[aria-hidden="true"]').map((s) => s.text())).toEqual(expect.arrayContaining(['$', 'kg']))
    })
    it(`${name}: joins an MTextFieldGroup`, async () => {
      const G = defineComponent({ setup: () => () => h(MTextFieldGroup, null, () => [h(C as never, { ...base, label: 'A', tonal: true }), h(C as never, { ...base, label: 'B', tonal: true })]) })
      const w = mount(G, { attachTo: document.body })
      await nextTick(); await nextTick()
      expect(w.findAll('input').map((i) => (i.element as HTMLElement).style.borderRadius)).toEqual(['12px 12px 4px 4px', '4px 4px 12px 12px'])
      w.unmount()
    })
  }
})
