// Compose's TextFieldLayout: the trailing content sits in a box of at least 48dp (minimumInteractiveComponentSize)
// flush with the end edge, and the text stops 16dp - textFieldHorizontalIconPadding (12dp) = 4dp before it.
import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { h } from 'vue'
import MTextField from '../components/MTextField.vue'
import MNumberField from '../components/MNumberField.vue'
import MSelect from '../components/MSelect.vue'
import MMultiSelect from '../components/MMultiSelect.vue'
import MTagInput from '../components/MTagInput.vue'
import MDatePicker from '../components/MDatePicker.vue'
import MIcon from '../components/MIcon.vue'

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
})

const cls = (el: Element) => [...el.classList]
const options = [{ label: 'A', value: 'a' }]

describe('field trailing slot (Compose TextFieldLayout)', () => {
  it('MTextField: the trailing slot, the reveal and the clear button sit in a 48px box flush with the end', () => {
    wrapper = mount(MTextField, { props: { modelValue: 'x', label: 'L' }, slots: { trailing: () => h(MIcon, { name: 'mic' }) } })
    const box = wrapper.find('.material-symbols-outlined').element.parentElement!
    expect(cls(box)).toEqual(expect.arrayContaining(['min-h-12', 'min-w-12', 'justify-center']))
    expect(cls(box.parentElement!)).toEqual(expect.arrayContaining(['absolute', 'end-0']))
    expect(cls(wrapper.find('input').element)).toContain('pe-13')
    wrapper.unmount()

    wrapper = mount(MTextField, { props: { modelValue: 'x', label: 'L', clearable: true } })
    const clear = wrapper.find('button[aria-label]').element
    expect(cls(clear.parentElement!)).toContain('size-12')
    expect(cls(clear.parentElement!.parentElement!)).toContain('end-0')
  })

  it("MNumberField's stepper: two 48px boxes flush with the end, the text 4px before them", () => {
    wrapper = mount(MNumberField, { props: { modelValue: 1, label: 'N', stepper: true } })
    const row = wrapper.findAll('button')[0]!.element.parentElement!
    expect(cls(row)).toEqual(expect.arrayContaining(['absolute', 'end-0']))
    expect(cls(row)).not.toContain('gap-0.5')
    expect(cls(wrapper.find('input').element)).toContain('pe-25')
  })

  it('selects: the arrow in a 48px box flush with the end (12px from the edge), the clear button in another', () => {
    wrapper = mount(MSelect, { props: { modelValue: 'a', label: 'S', options, clearable: true } })
    const arrow = wrapper.findAll('.material-symbols-outlined').find((i) => i.text() === 'arrow_drop_down')!.element
    expect(cls(arrow.parentElement!)).toContain('size-12')
    expect(cls(arrow.parentElement!.parentElement!)).toContain('end-0')
    wrapper.unmount()
    wrapper = mount(MMultiSelect, { props: { modelValue: ['a'], label: 'S', options } })
    const arrow2 = wrapper.findAll('.material-symbols-outlined').find((i) => i.text() === 'arrow_drop_down')!.element
    expect(cls(arrow2.parentElement!.parentElement!)).toEqual(expect.arrayContaining(['end-0', 'top-1']))
  })

  it("MTagInput keeps the 16dp end padding without a clear button, 52px with one", () => {
    wrapper = mount(MTagInput, { props: { modelValue: [], label: 'T' } })
    expect(wrapper.html()).not.toContain('pe-10')
    wrapper.unmount()
    wrapper = mount(MTagInput, { props: { modelValue: ['a'], label: 'T', clearable: true } })
    expect(wrapper.html()).toContain('pe-13')
  })

  it("picker fields: the clear button in a 48px box that reaches the end edge", () => {
    wrapper = mount(MDatePicker, { props: { modelValue: '2026-01-02', label: 'D' } })
    const clear = wrapper.findAll('.material-symbols-outlined').find((i) => i.text() === 'close')!.element
    expect(cls(clear.parentElement!)).toContain('size-12')
    expect(cls(clear.parentElement!.parentElement!)).toContain('-me-4')
  })
})
