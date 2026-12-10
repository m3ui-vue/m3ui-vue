import { describe, it, expect, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MMultiAutocomplete from '../components/MMultiAutocomplete.vue'
import MMultiSelect from '../components/MMultiSelect.vue'
import MTagInput from '../components/MTagInput.vue'

// The chip fields' box grows with its content (min-h 56px). One row (a 24px body-large input, or 20px chips) plus the
// box's padding and indicator must fit in 56px in every state: MMultiAutocomplete filled grew a few px on focus (its
// padding went pt-4 → pt-7 as the label floated, its indicator 1 → 2px), MTagInput and MMultiSelect alike. Compose
// draws the focused indicator over the container (no layout), and lays one line of text under the minimized label.
afterEach(() => { document.body.innerHTML = '' })

const ROW = 24
const STEP: Record<string, number> = { '0': 0, '1': 4, '2': 8, '3': 12, '4': 16, '5': 20, '6': 24, '7': 28, '8': 32 }

/** Vertical space the box's padding and borders take, from its classes (happy-dom has no layout) */
function chrome(classes: string[]): number {
  let top = 0, bottom = 0, borderTop = 0, borderBottom = 0
  for (const c of classes) {
    let m = c.match(/^p([tby])-(\d|\[(\d+)px\])$/)
    if (m) {
      const v = m[3] ? Number(m[3]) : STEP[m[2]]
      if (m[1] === 't' || m[1] === 'y') top = v
      if (m[1] === 'b' || m[1] === 'y') bottom = v
      continue
    }
    if (c === 'border') { borderTop = 1; borderBottom = 1 }
    if (c === 'border-2') { borderTop = 2; borderBottom = 2 }
    if (c === 'border-b') borderBottom = 1
    if (c === 'border-b-2') borderBottom = 2
    m = c.match(/^(?:focus|focus-within):border(-b)?-2$/)
    if (m) { borderBottom = 2; if (!m[1]) borderTop = 2 }
  }
  return top + bottom + borderTop + borderBottom
}

const options = [{ label: 'One', value: 1 }, { label: 'Two', value: 2 }]

describe.each(['filled', 'outlined'] as const)('chip fields, %s: one row stays 56px tall', (variant) => {
  it('MMultiAutocomplete, empty / focused / with a value', async () => {
    const w = mount(MMultiAutocomplete, { props: { label: 'Pick', options, modelValue: [], variant }, attachTo: document.body })
    const box = () => w.find('input:not([type=hidden])').element.parentElement!
    const sizes = [chrome([...box().classList])]
    const input = w.find('input:not([type=hidden])')
    ;(input.element as HTMLInputElement).focus()
    await input.trigger('focus'); await nextTick()
    sizes.push(chrome([...box().classList]))
    await w.setProps({ modelValue: [1] }); await nextTick()
    sizes.push(chrome([...box().classList]))
    for (const s of sizes) expect(s + ROW).toBeLessThanOrEqual(56)
    w.unmount()
  })

  it('MTagInput, empty / focused / with a value', async () => {
    const w = mount(MTagInput, { props: { label: 'Tags', modelValue: [], variant }, attachTo: document.body })
    const box = () => w.find('input').element.parentElement!
    const sizes = [chrome([...box().classList])]
    const input = w.find('input')
    ;(input.element as HTMLInputElement).focus()
    await input.trigger('focus'); await nextTick()
    sizes.push(chrome([...box().classList]))
    await w.setProps({ modelValue: ['a'] }); await nextTick()
    sizes.push(chrome([...box().classList]))
    for (const s of sizes) expect(s + ROW).toBeLessThanOrEqual(56)
    w.unmount()
  })

  it('MMultiSelect, with a value / open', async () => {
    const w = mount(MMultiSelect, { props: { label: 'Pick', options, modelValue: [1], variant, searchable: false }, attachTo: document.body })
    const t = w.find('[aria-haspopup="listbox"]')
    const sizes = [chrome(t.classes())]
    await t.trigger('click'); await nextTick()
    sizes.push(chrome(t.classes()))
    for (const s of sizes) expect(s + ROW).toBeLessThanOrEqual(56)
    w.unmount()
  })
})
