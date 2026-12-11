import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import MAutocomplete from '../components/MAutocomplete.vue'

// ExposedDropdownMenu.kt, ExposedDropdownMenuAnchorType.PrimaryEditable / EditableExposedDropdownMenuSample: the
// text field's text is the state, the menu lists the options filtered by it and only while some match
// (expanded = allowExpanded && filteredOptions.isNotEmpty()), and picking one sets the text to it.

const options = [{ label: 'Apple', value: 'apple' }, { label: 'Banana', value: 'banana' }, { label: 'Cherry', value: 'cherry' }]

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

function setup(props: Record<string, unknown> = {}) {
  wrapper = mount(MAutocomplete, {
    props: {
      label: 'Fruit',
      options,
      modelValue: null,
      allowCustom: true,
      'onUpdate:modelValue': (v: unknown) => wrapper!.setProps({ modelValue: v }),
      ...props,
    },
    attachTo: document.body,
  })
  return wrapper.find('input').element as HTMLInputElement
}
const type = async (input: HTMLInputElement, text: string) => {
  input.value = text
  input.dispatchEvent(new Event('input'))
  await nextTick()
}
const listbox = () => document.body.querySelector('[role="listbox"]')

describe('MAutocomplete allow-custom (editable exposed dropdown)', () => {
  it('the typed text is the value, and stays after the field loses focus', async () => {
    const input = setup()
    input.focus()
    input.dispatchEvent(new FocusEvent('focus'))
    await type(input, 'Dragonfruit')
    expect(wrapper!.emitted('update:modelValue')!.at(-1)).toEqual(['Dragonfruit'])
    input.dispatchEvent(new FocusEvent('blur'))
    await nextTick()
    expect(input.value).toBe('Dragonfruit')
    expect(wrapper!.props('modelValue')).toBe('Dragonfruit')
  })

  it('suggests only while something matches the text; the list hides (not "No results") otherwise', async () => {
    const input = setup()
    input.dispatchEvent(new FocusEvent('focus'))
    await type(input, 'an')
    expect(listbox()?.textContent).toContain('Banana')
    expect(listbox()?.textContent).not.toContain('Apple')
    expect(input.getAttribute('aria-expanded')).toBe('true')
    await type(input, 'xyz')
    expect(listbox()).toBeNull()
    expect(input.getAttribute('aria-expanded')).toBe('false')
  })

  it('Enter with nothing highlighted keeps the text; picking a suggestion gives its value', async () => {
    const input = setup()
    input.dispatchEvent(new FocusEvent('focus'))
    await type(input, 'Ch')
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    await nextTick()
    expect(wrapper!.props('modelValue')).toBe('Ch')
    expect(listbox()).toBeNull()
    // Focus again: the text stays and filters
    input.dispatchEvent(new FocusEvent('focus'))
    await nextTick()
    expect(input.value).toBe('Ch')
    expect(listbox()?.textContent).toContain('Cherry')
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    await nextTick()
    expect(wrapper!.props('modelValue')).toBe('cherry')
    expect(input.value).toBe('Cherry')
  })

  it('ignores mode="modal": free text needs the field itself', async () => {
    const input = setup({ mode: 'modal' })
    input.dispatchEvent(new FocusEvent('focus'))
    await type(input, 'a')
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
    expect(listbox()?.textContent).toContain('Apple')
  })

  it('without allow-custom, text that matches nothing is still dropped', async () => {
    const input = setup({ allowCustom: false })
    input.dispatchEvent(new FocusEvent('focus'))
    await type(input, 'Dragonfruit')
    expect(wrapper!.emitted('update:modelValue')).toBeUndefined()
    input.dispatchEvent(new FocusEvent('blur'))
    await nextTick()
    expect(input.value).toBe('')
  })
})
