import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick, type Component } from 'vue'
import MDatePicker from '../components/MDatePicker.vue'
import MDateRangePicker from '../components/MDateRangePicker.vue'
import MTimePicker from '../components/MTimePicker.vue'
import MColorPicker from '../components/MColorPicker.vue'

// The docked pickers' field (_MPickerTrigger): a button announcing the dialog it opens (aria-haspopup, aria-expanded),
// the field's box as the panel's anchor, and the button the picker refocuses and validation focuses

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})
const tick = async () => { for (let i = 0; i < 3; i++) await nextTick() }

const cases: [string, Component, Record<string, unknown>][] = [
  ['MDatePicker', MDatePicker, { modelValue: null }],
  ['MDateRangePicker', MDateRangePicker, { modelValue: { start: null, end: null } }],
  ['MTimePicker', MTimePicker, { modelValue: null }],
  ['MColorPicker', MColorPicker, { modelValue: '#6750a4' }],
]

describe.each(cases)('%s docked trigger', (_, Comp, props) => {
  it('announces the dialog it opens and whether it is open', async () => {
    wrapper = mount(Comp, { props: { ...props, label: 'When' }, attachTo: document.body })
    const trigger = wrapper.find('button')
    expect(trigger.attributes('aria-haspopup')).toBe('dialog')
    expect(trigger.attributes('aria-expanded')).toBe('false')
    await trigger.trigger('click')
    await tick()
    expect(trigger.attributes('aria-expanded')).toBe('true')
    expect(document.body.querySelector('.fixed.z-500')!.getAttribute('role')).toBe('dialog')
  })

  it('a disabled field does not open', async () => {
    wrapper = mount(Comp, { props: { ...props, label: 'When', disabled: true }, attachTo: document.body })
    await wrapper.find('button').trigger('click')
    await tick()
    expect(wrapper.find('button').attributes('aria-expanded')).toBe('false')
    expect(document.body.querySelector('.fixed.z-500')).toBeNull()
  })

  it('validation focuses its button and links the message to it', async () => {
    wrapper = mount(Comp, { props: { ...props, label: 'When', hint: 'Help' }, attachTo: document.body })
    const button = wrapper.find('button')
    const hint = wrapper.find('p')
    expect(hint.text()).toBe('Help')
    expect(button.attributes('aria-describedby')).toBe(hint.attributes('id'))
    await wrapper.setProps({ rules: [() => 'Wrong'] })
    expect(await (wrapper.vm as unknown as { validate: () => Promise<boolean> }).validate()).toBe(false)
    await tick()
    expect(wrapper.find('p[role="alert"]').text()).toBe('Wrong')
    expect(button.attributes('aria-invalid')).toBe('true')
  })
})

it('MColorPicker: Escape closes the panel and gives the focus back to its field', async () => {
  wrapper = mount(MColorPicker, { props: { modelValue: '#6750a4', label: 'Color' }, attachTo: document.body })
  await wrapper.find('button').trigger('click')
  await tick()
  const panel = document.body.querySelector<HTMLElement>('.fixed.z-500')!
  panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  await tick()
  expect(document.body.querySelector('.fixed.z-500')).toBeNull()
  expect(document.activeElement).toBe(wrapper.find('button').element)
})
