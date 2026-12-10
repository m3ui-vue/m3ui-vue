import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { h } from 'vue'
import MScrollField from '../components/MScrollField.vue'

// MScrollField beyond indexes: items (v-model on the value), numeric ranges with decimals, suffix, bounded wheels
let wrapper: VueWrapper<any> | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

const wait = (ms = 600) => new Promise((r) => setTimeout(r, ms))
const vmodel = (props: Record<string, unknown>) => ({
  ...props,
  'onUpdate:modelValue': (v: unknown) => wrapper!.setProps({ modelValue: v }),
})
const texts = (w: VueWrapper<any>) =>
  w.findAll('[aria-hidden="true"].absolute span').map((s) => s.text()).filter(Boolean)

describe('MScrollField items / range / suffix / wrap', () => {
  it('takes string items with v-model on the value (Compose units sample: L / oz)', async () => {
    wrapper = mount(MScrollField as any, { props: vmodel({ modelValue: 'L', items: ['L', 'oz'], label: 'Unit' }), attachTo: document.body })
    const field = wrapper.find('[role="slider"]')
    expect(field.attributes('aria-valuetext')).toBe('L')
    await field.trigger('keydown', { key: 'ArrowDown' })
    await wait()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['oz'])
    expect(field.attributes('aria-valuetext')).toBe('oz')
  })

  it('takes { value, label } items and follows an outside value change', async () => {
    const items = [{ value: 'kg', label: 'Kilograms' }, { value: 'lb', label: 'Pounds' }, { value: 'st', label: 'Stone' }]
    wrapper = mount(MScrollField as any, { props: { modelValue: 'kg', items }, attachTo: document.body })
    const field = wrapper.find('[role="slider"]')
    expect(field.attributes('aria-valuetext')).toBe('Kilograms')
    await wrapper.setProps({ modelValue: 'st' })
    await wait()
    expect(field.attributes('aria-valuetext')).toBe('Stone')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['st'])
  })

  it('a numeric range with decimals: v-model is the number, labels are formatted (amount 0.1 to 10.0)', async () => {
    wrapper = mount(MScrollField as any, { props: vmodel({ modelValue: 2.7, min: 0.1, max: 10, step: 0.1 }), attachTo: document.body })
    const field = wrapper.find('[role="slider"]')
    expect(field.attributes('aria-valuetext')).toBe('2.7')
    expect(field.attributes('aria-valuenow')).toBe('2.7')
    expect(field.attributes('aria-valuemin')).toBe('0.1')
    expect(field.attributes('aria-valuemax')).toBe('10')
    await field.trigger('keydown', { key: 'ArrowDown' })
    await wait()
    // No 2.8000000000000003
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([2.8])
    expect(texts(wrapper)).toContain('2.9')
  })

  it('the item slot receives value and label', () => {
    wrapper = mount(MScrollField as any, {
      props: { modelValue: 'b', items: [{ value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta' }, { value: 'c', label: 'Gamma' }] },
      slots: { item: (p: any) => h('i', { class: p.selected ? 'sel' : '' }, `${p.value}:${p.label}`) },
    })
    expect(wrapper.find('i.sel').text()).toBe('b:Beta')
  })

  it('suffix shows a unit and is announced with the value', () => {
    wrapper = mount(MScrollField as any, { props: { modelValue: 70, min: 30, max: 200, suffix: 'kg' } })
    const field = wrapper.find('[role="slider"]')
    expect(field.attributes('aria-valuetext')).toBe('70 kg')
    expect(wrapper.text()).toContain('kg')
  })

  it('wrap=false stops at the ends and leaves the slots beyond them empty', async () => {
    wrapper = mount(MScrollField as any, { props: vmodel({ modelValue: 'L', items: ['L', 'oz'], wrap: false }), attachTo: document.body })
    const field = wrapper.find('[role="slider"]')
    // Only the two real items render, no repeated "oz" above "L"
    expect(texts(wrapper)).toEqual(['L', 'oz'])
    await field.trigger('keydown', { key: 'ArrowUp' })
    await wait()
    expect(field.attributes('aria-valuetext')).toBe('L')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    await field.trigger('keydown', { key: 'ArrowDown' })
    await field.trigger('keydown', { key: 'ArrowDown' })
    await wait()
    expect(field.attributes('aria-valuetext')).toBe('oz')
    expect(wrapper.emitted('update:modelValue')?.map((e) => e[0])).toEqual(['oz'])
  })

  it('Home and End go to the first and last item', async () => {
    wrapper = mount(MScrollField as any, { props: vmodel({ modelValue: 5, count: 10 }), attachTo: document.body })
    const field = wrapper.find('[role="slider"]')
    await field.trigger('keydown', { key: 'End' })
    await wait()
    expect(field.attributes('aria-valuetext')).toBe('09')
    await field.trigger('keydown', { key: 'Home' })
    await wait()
    expect(field.attributes('aria-valuetext')).toBe('00')
  })

  it('keeps the count API: v-model is the index and format gets it', () => {
    wrapper = mount(MScrollField as any, { props: { modelValue: 3, count: 12, format: (i: number) => `#${i}` } })
    const field = wrapper.find('[role="slider"]')
    expect(field.attributes('aria-valuenow')).toBe('3')
    expect(field.attributes('aria-valuetext')).toBe('#3')
  })
})
