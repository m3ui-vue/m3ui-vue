import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { h, nextTick, type Component } from 'vue'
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

// TextField.kt / OutlinedTextField.kt: `leadingIcon: @Composable (() -> Unit)?` takes any composable; TextFieldImpl
// puts it in a minimumInteractiveComponentSize (48dp) box at the start, content centered, and the text after it.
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

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
})

describe('#leading slot on every field (_MFieldShell)', () => {
  for (const [name, C, props] of fields) {
    it(`${name}: renders it in the leading icon's 48dp box, the label and text inset as with an icon`, () => {
      wrapper = mount(C, {
        props: { ...props, label: 'To' },
        slots: { leading: () => h('img', { class: 'avatar', alt: '' }) },
      })
      const box = wrapper.find('[data-field-leading]')
      expect(box.exists()).toBe(true)
      expect(box.find('.avatar').exists()).toBe(true)
      // Centered on the icon's center: a 48px box (w-12) at the start, inner min 48dp
      expect(box.classes()).toEqual(expect.arrayContaining(['start-0', 'min-w-12']))
      expect(box.find('.min-h-12.min-w-12').exists()).toBe(true)
      // Same insets as a leading icon
      const withIcon = mount(C, { props: { ...props, label: 'To', leadingIcon: 'person' } })
      expect(wrapper.find('label').classes()).toEqual(withIcon.find('label').classes())
      expect(wrapper.html()).toContain('ps-13')
      withIcon.unmount()
    })
  }

  it('measures wider content and moves the text, label and prefix past it (TextFieldImpl: leading width + 4dp)', async () => {
    // happy-dom has no layout: the leading content is 120px wide
    const spy = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.parentElement?.hasAttribute('data-field-leading') ? 120 : 0
    })
    for (const variant of ['filled', 'outlined']) {
      wrapper = mount(MTextField, {
        props: { modelValue: '', label: 'Amount', variant, prefix: '$' },
        slots: { leading: () => h('button', { class: 'currency' }, 'USD ▾') },
        attachTo: document.body,
      })
      await nextTick()
      const field = wrapper.find('[data-field-leading]').element.parentElement as HTMLElement
      expect(field.style.getPropertyValue('--m3-field-lead')).toBe('124px')
      expect(wrapper.find('label').classes()).toContain('start-[var(--m3-field-lead)]')
      expect(wrapper.find('label').classes()).not.toContain('start-13')
      // With a prefix the box is padded inline (its measured width 0 here): the leading inset
      expect(wrapper.find('input').attributes('style')).toContain('padding-inline-start: 124px')
      expect(wrapper.findAll('span').find((s) => s.text() === '$')!.classes()).toContain('start-[var(--m3-field-lead)]')
      wrapper.unmount()
    }
    wrapper = mount(MTextField, { props: { modelValue: '', label: 'Amount' }, slots: { leading: () => h('button', 'USD') }, attachTo: document.body })
    await nextTick()
    expect(wrapper.find('input').classes()).toContain('ps-[var(--m3-field-lead)]')
    spy.mockRestore()
  })

  it('the leading icon wins over nothing: no slot, no box', () => {
    wrapper = mount(MTextField, { props: { modelValue: '', label: 'To' } })
    expect(wrapper.find('[data-field-leading]').exists()).toBe(false)
    expect(wrapper.find('input').classes()).toContain('ps-4')
  })
})
