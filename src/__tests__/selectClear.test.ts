import { describe, it, expect, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MSelect from '../components/MSelect.vue'
import MMultiSelect from '../components/MMultiSelect.vue'
import MAutocomplete from '../components/MAutocomplete.vue'
import MMultiAutocomplete from '../components/MMultiAutocomplete.vue'
import MCascader from '../components/MCascader.vue'
import MTreeSelect from '../components/MTreeSelect.vue'

afterEach(() => { document.body.innerHTML = '' })

const options = [{ label: 'One', value: 1 }, { label: 'Two', value: 2 }]
const tree = [{ value: 'a', label: 'A', children: [{ value: 'a1', label: 'A1' }] }, { value: 'b', label: 'B' }]

// [name, component, props, the value clearing emits]
const cases: [string, any, Record<string, unknown>, unknown][] = [
  ['MSelect', MSelect, { options, modelValue: 2 }, null],
  ['MMultiSelect', MMultiSelect, { options, modelValue: [1, 2] }, []],
  ['MAutocomplete', MAutocomplete, { options, modelValue: 2 }, null],
  ['MMultiAutocomplete', MMultiAutocomplete, { options, modelValue: [1] }, []],
  ['MCascader', MCascader, { options: tree, modelValue: ['a', 'a1'] }, null],
  ['MTreeSelect', MTreeSelect, { items: tree, modelValue: 'b' }, null],
]

describe('select family: the clear button', () => {
  it.each(cases)('%s empties the value without opening the list, and is gone once disabled', async (_, comp, props, empty) => {
    const w = mount(comp, { props: { label: 'L', clearable: true, ...props }, attachTo: document.body })
    const btn = w.find('button[aria-label="Clear"]')
    expect(btn.exists()).toBe(true)
    // The arrow sits after the clear button, both in 48px boxes
    expect(btn.element.parentElement!.nextElementSibling!.textContent).toContain('arrow_drop_down')
    await btn.trigger('click')
    await nextTick()
    expect(w.emitted('update:modelValue')?.at(-1)?.[0]).toEqual(empty)
    expect(document.body.querySelector('[role="listbox"], [role="tree"]')).toBeNull()
    expect(w.find('[aria-expanded="true"]').exists()).toBe(false)
    await w.setProps({ disabled: true })
    expect(w.find('button[aria-label="Clear"]').exists()).toBe(false)
  })

  it.each(cases)('%s turns its arrow while the list is open', async (_, comp, props) => {
    const w = mount(comp, { props: { label: 'L', ...props }, attachTo: document.body })
    const arrow = () => [...w.element.parentElement!.querySelectorAll('.material-symbols-outlined')].find((s) => s.textContent?.trim() === 'arrow_drop_down')!
    expect(arrow().classList.contains('rotate-180')).toBe(false)
    const trigger = w.find('[role="combobox"], [aria-haspopup]').element as HTMLElement
    // The autocompletes open on focus, the others on a click
    trigger.focus()
    trigger.click()
    await nextTick()
    expect(arrow().classList.contains('rotate-180')).toBe(true)
  })
})
