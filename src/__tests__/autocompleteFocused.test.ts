import { describe, it, expect, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MAutocomplete from '../components/MAutocomplete.vue'
import MMultiAutocomplete from '../components/MMultiAutocomplete.vue'

// Focused with its list closed (after Escape or a pick), an autocomplete still looks focused: 2dp primary
// indicator, primary floated label, as M3's text field
afterEach(() => { document.body.innerHTML = '' })

const options = [{ label: 'One', value: 1 }, { label: 'Two', value: 2 }]

describe.each([
  ['MAutocomplete', MAutocomplete, null],
  ['MMultiAutocomplete', MMultiAutocomplete, []],
] as const)('%s', (_, Comp, value) => {
  it('keeps its focused look after Escape closes the list', async () => {
    const w = mount(Comp as any, { props: { label: 'Pick', options, modelValue: value }, attachTo: document.body })
    const input = w.find('input:not([type=hidden])')
    ;(input.element as HTMLInputElement).focus()
    await input.trigger('focus')
    await nextTick()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await input.trigger('keydown', { key: 'Escape' })
    await nextTick()
    expect(document.body.querySelector('[role="listbox"]')).toBeNull()
    // the focus stays in the field (it used to be thrown to the page)
    expect(document.activeElement).toBe(input.element)
    expect(w.html()).toContain('border-b-primary shadow-[inset_0_-1px_0_0_var(--color-primary)]')
    expect(w.find('label').classes()).toContain('text-primary')
    ;(input.element as HTMLInputElement).blur()
    await input.trigger('blur')
    await nextTick()
    expect(w.html()).not.toContain('border-b-primary shadow-[inset_0_-1px_0_0_var(--color-primary)]')
  })
})

it('MAutocomplete keeps the focus in the field after a pick from the keyboard', async () => {
  const w = mount(MAutocomplete, { props: { label: 'Pick', options, modelValue: null }, attachTo: document.body })
  const input = w.find('input:not([type=hidden])')
  ;(input.element as HTMLInputElement).focus()
  await input.trigger('focus')
  await input.trigger('keydown', { key: 'ArrowDown' })
  await input.trigger('keydown', { key: 'Enter' })
  await nextTick(); await nextTick()
  expect(w.emitted('update:modelValue')?.[0]?.[0]).toBe(1)
  expect(document.activeElement).toBe(input.element)
})
