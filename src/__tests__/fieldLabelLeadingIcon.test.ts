import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import MTextField from '../components/MTextField.vue'
import MSelect from '../components/MSelect.vue'
import MDatePicker from '../components/MDatePicker.vue'

// Compose's TextFieldLayout with a leading icon: the icon's 48dp box sits at the start edge (the 24dp icon 12dp in),
// the text and the expanded label at 48dp + (16dp - 12dp) = 52dp. Minimized, a filled (inside) label stays there; an
// outlined one goes to the 16dp start padding (its cutout 4dp around it), whatever the icon. Without an icon, the
// text and the expanded label both sit at 16dp.
const cls = (w: ReturnType<typeof mount>, sel: string) => w.find(sel).classes()

describe('field label with a leading icon (Compose TextFieldLayout)', () => {
  it('outlined: expanded after the icon (52dp), floated onto the border at 16dp', () => {
    const w = mount(MTextField, { props: { modelValue: '', label: 'L', variant: 'outlined', leadingIcon: 'search' } })
    const label = cls(w, 'label')
    expect(label).toContain('start-13')
    expect(label).toEqual(expect.arrayContaining(['peer-focus:start-3', 'peer-focus:px-1', 'peer-[&:not(:placeholder-shown)]:start-3']))
  })

  it('outlined, no icon: the expanded label sits where the text does (16dp), the cutout text too', () => {
    const w = mount(MTextField, { props: { modelValue: '', label: 'L', variant: 'outlined' } })
    const label = cls(w, 'label')
    expect(label).toContain('start-4')
    expect(label).not.toContain('start-3')
    expect(label).toEqual(expect.arrayContaining(['peer-focus:start-3', 'peer-focus:px-1']))
    expect(cls(w, 'input')).toContain('ps-4')
  })

  it('filled: the label stays after the icon, expanded or not (52dp)', () => {
    const w = mount(MTextField, { props: { modelValue: '', label: 'L', leadingIcon: 'search' } })
    const label = cls(w, 'label')
    expect(label).toContain('start-13')
    expect(label.some((c) => c.includes(':start-'))).toBe(false)
  })

  it('the icon is 12dp in and the text 52dp', () => {
    const w = mount(MTextField, { props: { modelValue: '', label: 'L', leadingIcon: 'search' } })
    expect(w.find('.material-symbols-outlined').element.parentElement!.classList.contains('start-3')).toBe(true)
    expect(cls(w, 'input')).toContain('ps-13')
  })

  it('a prefix after the icon starts at 52dp too', () => {
    const w = mount(MTextField, { props: { modelValue: '', label: 'L', leadingIcon: 'search', prefix: '$' } })
    expect(w.findAll('span').find((s) => s.text() === '$')!.classes()).toContain('start-13')
  })

  it('a select floated on the outlined border (component-driven) goes to 16dp as well', () => {
    const w = mount(MSelect, { props: { modelValue: 'a', options: [{ value: 'a', label: 'A' }], label: 'L', variant: 'outlined', leadingIcon: 'search' } })
    const label = cls(w, 'label')
    expect(label).toEqual(expect.arrayContaining(['start-3', 'px-1', '-top-2.5']))
    expect(label).not.toContain('start-13')
  })

  it('picker trigger with an icon: icon 12dp in, text and inside label 52dp', () => {
    const w = mount(MDatePicker, { props: { modelValue: null, label: 'When', variant: 'filled' } })
    const button = cls(w, 'button')
    expect(button).toContain('ps-3')
    expect(w.find('button .material-symbols-outlined').classes()).toContain('me-2')
    expect(cls(w, 'label')).toContain('start-13')
  })
})
