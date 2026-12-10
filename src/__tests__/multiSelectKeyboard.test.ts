import { describe, it, expect, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MMultiSelect from '../components/MMultiSelect.vue'

// MMultiSelect's keyboard: a multi-select listbox. The arrows move an active option, Enter or Space checks or
// unchecks it and the list stays open. With a search box, that box has the keys (and the text keys stay its own)
afterEach(() => { document.body.innerHTML = '' })

const options = [
  { label: 'Red', value: 'r' },
  { label: 'Green', value: 'g', disabled: true },
  { label: 'Blue', value: 'b' },
  { label: 'Black', value: 'k' },
]

function setup(props: Record<string, unknown> = {}) {
  const w = mount(MMultiSelect, { props: { label: 'Colors', options, modelValue: [], searchable: false, ...props }, attachTo: document.body })
  const field = w.find('[aria-haspopup="listbox"]')
  const tick = async () => { await nextTick(); await nextTick() }
  const key = async (el: Element, k: string, init: KeyboardEventInit = {}) => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init }))
    await tick()
  }
  const label = (id?: string | null) => (id ? document.getElementById(id)?.textContent?.replace(/^check/, '').trim() : undefined)
  const emitted = () => w.emitted('update:modelValue')?.map((e) => e[0])
  return { w, field, key, label, emitted }
}

describe('MMultiSelect keyboard', () => {
  it('is a combobox over a multi-select listbox', async () => {
    const s = setup()
    expect(s.field.attributes('role')).toBe('combobox')
    await s.key(s.field.element, 'ArrowDown')
    const list = document.body.querySelector('[role="listbox"]')!
    expect(list.getAttribute('aria-multiselectable')).toBe('true')
    expect(list.querySelectorAll('[role="option"]').length).toBe(4)
    // expressive (default): checked items, no checkbox; the baseline menu's checkbox is only a look (see selectExpressiveMenu.test)
    expect(list.querySelector('input[type="checkbox"]')).toBeNull()
  })

  it('arrows move (past disabled), Enter and Space toggle and keep it open', async () => {
    const s = setup()
    const f = s.field.element
    await s.key(f, 'ArrowDown')
    expect(s.label(f.getAttribute('aria-activedescendant'))).toBe('Red')
    await s.key(f, 'ArrowDown')
    expect(s.label(f.getAttribute('aria-activedescendant'))).toBe('Blue')
    await s.key(f, 'Enter')
    expect(s.emitted()?.[0]).toEqual(['b'])
    expect(f.getAttribute('aria-expanded')).toBe('true')
    await s.w.setProps({ modelValue: ['b'] })
    await s.key(f, ' ')
    expect(s.emitted()?.[1]).toEqual([])
    await s.key(f, 'Escape')
    expect(f.getAttribute('aria-expanded')).toBe('false')
  })

  it('opens on the first checked option; typing jumps', async () => {
    const s = setup({ modelValue: ['k'] })
    const f = s.field.element
    await s.key(f, 'ArrowDown')
    expect(s.label(f.getAttribute('aria-activedescendant'))).toBe('Black')
    await s.key(f, 'r')
    expect(s.label(f.getAttribute('aria-activedescendant'))).toBe('Red')
  })

  it('a chip\'s remove button keeps its own Enter', async () => {
    const s = setup({ modelValue: ['r'] })
    const remove = s.field.find('button')
    await s.key(remove.element, 'Enter')
    expect(s.field.attributes('aria-expanded')).toBe('false')
  })

  describe('searchable', () => {
    it('the search box is the combobox; text keys stay with it', async () => {
      const s = setup({ searchable: true })
      expect(s.field.attributes('role')).toBe('button')
      await s.key(s.field.element, 'Enter')
      const input = document.body.querySelector<HTMLInputElement>('input[role="combobox"]')!
      expect(document.activeElement).toBe(input)
      expect(input.getAttribute('aria-activedescendant')).toBeNull()
      // a space is text here, not a toggle
      await s.key(input, ' ')
      expect(s.emitted()).toBeUndefined()
      await s.key(input, 'ArrowDown')
      expect(s.label(input.getAttribute('aria-activedescendant'))).toBe('Red')
      await s.key(input, 'Enter')
      expect(s.emitted()?.[0]).toEqual(['r'])
    })

    it('typing a search clears the active option; Escape gives the focus back to the field', async () => {
      const s = setup({ searchable: true })
      await s.key(s.field.element, 'Enter')
      const input = document.body.querySelector<HTMLInputElement>('input[role="combobox"]')!
      await s.key(input, 'ArrowDown')
      input.value = 'bl'
      input.dispatchEvent(new Event('input'))
      await nextTick(); await nextTick()
      expect(input.getAttribute('aria-activedescendant')).toBeNull()
      await s.key(input, 'ArrowDown')
      expect(s.label(input.getAttribute('aria-activedescendant'))).toBe('Blue')
      await s.key(input, 'Escape')
      expect(s.field.attributes('aria-expanded')).toBe('false')
      expect(document.activeElement).toBe(s.field.element)
    })
  })
})
