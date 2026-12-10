import { describe, it, expect, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import type { Component } from 'vue'
import MTextField from '../components/MTextField.vue'
import MNumberField from '../components/MNumberField.vue'
import MAutocomplete from '../components/MAutocomplete.vue'
import MSelect from '../components/MSelect.vue'
import MDatePicker from '../components/MDatePicker.vue'
import MDateRangePicker from '../components/MDateRangePicker.vue'
import MTimePicker from '../components/MTimePicker.vue'
import MColorPicker from '../components/MColorPicker.vue'
import MAddressField from '../components/MAddressField.vue'
import MMentionField from '../components/MMentionField.vue'
import MMathField from '../components/MMathField.vue'
import MCronField from '../components/MCronField.vue'
import MCreditCardInput from '../components/MCreditCardInput.vue'
import MCountrySelect from '../components/MCountrySelect.vue'
import MTimezoneSelect from '../components/MTimezoneSelect.vue'

// M3 Expressive text-field options on every field-shaped component, through _fieldLayout: Compose's
// TextFieldLabelPosition alignments (minimizedAlignment / expandedAlignment / Above(alignment)), the dropdown pickers'
// filled box, and the fields built on other fields passing tonal / labelPosition / alignment on
afterEach(() => { document.body.innerHTML = '' })

describe('label alignment (TextFieldLabelPosition minimizedAlignment / expandedAlignment)', () => {
  it('a centered label on the outlined border slides from its expanded place to the middle of the 16dp paddings', () => {
    const w = mount(MTextField, { props: { modelValue: '', label: 'Name', variant: 'outlined', labelAlignment: 'center', leadingIcon: 'person' } })
    const label = w.find('label')
    // expanded: the room after the icon (52dp to the end padding), start-aligned; minimized: between the 16dp
    // paddings, centered. Insets and bias ease (Compose lerps the label's x between the two)
    expect(label.classes()).toEqual(expect.arrayContaining([
      'start-13', 'end-4', '[--m3-label-x:0]',
      'peer-focus:start-4', 'peer-focus:end-4', 'peer-focus:[--m3-label-x:0.5]', 'peer-[&:not(:placeholder-shown)]:[--m3-label-x:0.5]',
    ]))
    // no margins (auto margins can't ease), and the label itself paints no cutout: its text does, wherever it slides
    expect(label.classes().join(' ')).not.toMatch(/mx-auto|ms-auto|w-fit|bg-\[var\(--field-bg\)\]|truncate/)
    expect(label.classes()).toContain('peer-focus:[--m3-label-cut:var(--field-bg)]')
    const text = label.find('span')
    expect(text.text()).toBe('Name')
    expect(text.classes()).toEqual(expect.arrayContaining([
      '-mx-1', 'px-1', 'transition-all', 'bg-[var(--m3-label-cut,transparent)]',
      'start-[calc(var(--m3-label-x,0)*100%)]', '-translate-x-[calc(var(--m3-label-x,0)*(100%-0.5rem)*var(--m3-dir,1))]',
    ]))
  })

  it('outlined, expanded centered and minimized start: slides too (the select family, component-driven)', () => {
    const w = mount(MSelect, { props: { modelValue: null, options: [], label: 'Pick', variant: 'outlined', labelExpandedAlignment: 'center' } })
    const label = w.find('label')
    expect(label.classes()).toEqual(expect.arrayContaining(['start-4', '[--m3-label-x:0.5]']))
    expect(label.classes().join(' ')).not.toMatch(/text-center/)
    expect(label.find('span').classes()).toContain('bg-[var(--m3-label-cut,transparent)]')
  })

  it('outlined, both start: the plain label, no sliding span', () => {
    const w = mount(MTextField, { props: { modelValue: '', label: 'Name', variant: 'outlined' } })
    expect(w.find('label span').exists()).toBe(false)
  })

  it('always minimized and centered on the border: no expanded insets left on it', () => {
    const w = mount(MTextField, { props: { modelValue: '', label: 'Name', variant: 'outlined', labelAlwaysMinimized: true, leadingIcon: 'person', labelAlignment: 'end' } })
    const label = w.find('label').classes()
    expect(label).toEqual(expect.arrayContaining(['-top-2.5', 'start-3', 'end-3', 'w-fit', 'ms-auto']))
    expect(label).not.toContain('start-11')
  })

  it('inside the box: the label slides from the expanded to the minimized alignment (Compose lerps its x)', () => {
    const w = mount(MTextField, { props: { modelValue: '', label: 'Name', labelExpandedAlignment: 'center' } })
    const label = w.find('label')
    // the bias of each alignment, which the text's inset and translate ease with
    expect(label.classes()).toEqual(expect.arrayContaining(['[--m3-label-x:0.5]', 'peer-focus:[--m3-label-x:0]', 'peer-[&:not(:placeholder-shown)]:[--m3-label-x:0]']))
    // text-align can't ease: none of it on the label
    expect(label.classes().join(' ')).not.toMatch(/text-(center|start|end)\b/)
    const text = label.find('span')
    expect(text.text()).toBe('Name')
    expect(text.classes()).toEqual(expect.arrayContaining(['relative', 'inline-block', 'transition-all', 'duration-200', 'start-[calc(var(--m3-label-x,0)*100%)]', '-translate-x-[calc(var(--m3-label-x,0)*100%*var(--m3-dir,1))]']))
  })

  it('inside the box, one alignment for both: no sliding span, the text aligns', () => {
    const w = mount(MTextField, { props: { modelValue: '', label: 'Name', labelAlignment: 'center', labelExpandedAlignment: 'center' } })
    expect(w.find('label').classes()).toContain('text-center')
    expect(w.find('label span').exists()).toBe(false)
  })

  it('a select (component-driven float) slides too, and its required mark rides along', () => {
    const w = mount(MSelect, { props: { modelValue: null, options: [], label: 'Pick', required: true, labelAlignment: 'end', labelExpandedAlignment: 'center', variant: 'filled' } })
    const label = w.find('label')
    expect(label.classes()).toContain('[--m3-label-x:0.5]')
    expect(label.find('span').text()).toContain('*')
  })

  it('above the box (Above(alignment))', () => {
    const w = mount(MNumberField, { props: { modelValue: null, label: 'Qty', labelPosition: 'above', labelAlignment: 'end' } })
    expect(w.find('label').classes()).toContain('text-end')
  })

  it('the select family takes it from SelectFieldBaseProps', () => {
    const w = mount(MSelect, { props: { modelValue: null, options: [], label: 'Pick', labelAlignment: 'center', labelAlwaysMinimized: true } })
    expect(w.find('label').classes()).toContain('text-center')
  })

  it('default: start, the classes unchanged', () => {
    const w = mount(MTextField, { props: { modelValue: '', label: 'Name', variant: 'outlined' } })
    const label = w.find('label').classes().join(' ')
    expect(label).toContain('peer-focus:end-auto')
    expect(label).not.toMatch(/text-center|mx-auto|ms-auto/)
  })
})

const pickers: [string, Component, Record<string, unknown>][] = [
  ['MDatePicker', MDatePicker, { modelValue: null }],
  ['MDateRangePicker', MDateRangePicker, { modelValue: { start: null, end: null } }],
  ['MTimePicker', MTimePicker, { modelValue: null }],
  ['MColorPicker', MColorPicker, { modelValue: '#6750a4' }],
]

describe.each(pickers)('%s field', (_, Comp, props) => {
  it('variant="filled": the filled box with its label inside, no cutout', () => {
    const w = mount(Comp, { props: { ...props, label: 'When', variant: 'filled' } })
    const button = w.find('button').classes()
    expect(button).toEqual(expect.arrayContaining(['bg-surface-container-highest', 'border-b', 'rounded-t-xs']))
    const label = w.find('label').classes()
    expect(label).toContain('top-2')
    expect(label).not.toContain('-top-2.5')
    expect(w.find('button').element.parentElement!.classList.contains('mt-2')).toBe(false)
  })

  it('outlined stays the default, cut into the border', () => {
    const w = mount(Comp, { props: { ...props, label: 'When' } })
    expect(w.find('button').classes()).toContain('rounded-xs')
    expect(w.find('label').classes()).toContain('-top-2.5')
  })

  it('labelPosition="above" and its alignment', () => {
    const w = mount(Comp, { props: { ...props, label: 'When', labelPosition: 'above', labelAlignment: 'center' } })
    const label = w.find('label')
    expect(label.classes()).toEqual(expect.arrayContaining(['text-body-small', 'text-center']))
    expect(label.element.nextElementSibling!.contains(w.find('button').element)).toBe(true)
  })
})

describe('fields built on other fields pass the expressive options on', () => {
  const look = { tonal: true, labelPosition: 'above', labelAlignment: 'center' }
  const cases: [string, Component, Record<string, unknown>, Component][] = [
    ['MAddressField', MAddressField, { modelValue: null, provider: async () => [] }, MTextField],
    ['MMentionField', MMentionField, { modelValue: '', sources: [], label: 'Message' }, MTextField],
    ['MMathField', MMathField, { modelValue: '', label: 'f(x)' }, MTextField],
    ['MCreditCardInput', MCreditCardInput, { modelValue: { number: '', expiry: '', cvc: '' } }, MTextField],
    ['MCountrySelect', MCountrySelect, { modelValue: null }, MAutocomplete],
    ['MTimezoneSelect', MTimezoneSelect, { modelValue: null }, MAutocomplete],
    ['MCronField', MCronField, { modelValue: '0 9 * * 1-5' }, MTextField],
  ]
  it.each(cases)('%s', (_, Comp, props, Inner) => {
    const w = mount(Comp, { props: { ...props, ...look }, attachTo: document.body })
    const inner = w.findAllComponents(Inner as any)
    expect(inner.length).toBeGreaterThan(0)
    for (const f of inner) {
      expect(f.props('tonal')).toBe(true)
      expect(f.props('labelPosition')).toBe('above')
      expect(f.props('labelAlignment')).toBe('center')
    }
    w.unmount()
  })

  it("MCronField's time picker follows its variant (filled by default, as its other fields)", () => {
    const w = mount(MCronField, { props: { modelValue: '0 9 * * 1-5' }, attachTo: document.body })
    const tp = w.findComponent(MTimePicker)
    expect(tp.exists()).toBe(true)
    expect(tp.props('variant')).toBe('filled')
    w.unmount()
  })
})
