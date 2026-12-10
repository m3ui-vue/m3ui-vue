import { describe, it, expect, afterEach, beforeAll, afterAll } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick, type Component } from 'vue'
import MSelect from '../components/MSelect.vue'
import MMultiSelect from '../components/MMultiSelect.vue'
import MAutocomplete from '../components/MAutocomplete.vue'
import MMultiAutocomplete from '../components/MMultiAutocomplete.vue'
import MDatePicker from '../components/MDatePicker.vue'
import MDateRangePicker from '../components/MDateRangePicker.vue'
import MTimePicker from '../components/MTimePicker.vue'
import MColorPicker from '../components/MColorPicker.vue'

// The dropdown shell every field-anchored popup shares (_useDropdownPopup): under the field, start-aligned, above it
// when there's no room below, closed by a mousedown outside, by Escape, and following the field as it moves.

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

// happy-dom has no layout: every popup measures 300×112 (what two 52px select options plus padding come to)
const sizes = {
  offsetWidth: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth'),
  offsetHeight: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight'),
}
beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => 300 })
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => 112 })
})
afterAll(() => {
  if (sizes.offsetWidth) Object.defineProperty(HTMLElement.prototype, 'offsetWidth', sizes.offsetWidth)
  if (sizes.offsetHeight) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', sizes.offsetHeight)
})

function setRect(el: Element, r: { left: number; top: number; width: number; height: number }) {
  el.getBoundingClientRect = () =>
    ({ ...r, right: r.left + r.width, bottom: r.top + r.height, x: r.left, y: r.top, toJSON: () => ({}) }) as DOMRect
}
const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)))
const settle = async () => {
  await nextTick()
  await nextTick()
  await new Promise((r) => setTimeout(r, 0))
  await nextTick()
}

const options = [
  { label: 'One', value: 1 },
  { label: 'Two', value: 2 },
]

interface Case {
  name: string
  comp: Component
  props: Record<string, unknown>
  /** The element the popup hangs from */
  field: (w: VueWrapper) => Element
  open: (w: VueWrapper) => Promise<void>
  /** Popups as wide as their field */
  matchesWidth?: boolean
}

const picker = (name: string, comp: Component, props: Record<string, unknown>): Case => ({
  name,
  comp,
  props,
  field: (w) => w.element.querySelector('.relative.mt-2')!,
  open: async (w) => {
    await w.find('.relative.mt-2 button').trigger('click')
  },
})
const select = (name: string, comp: Component, props: Record<string, unknown>, typed = false): Case => ({
  name,
  comp,
  props,
  matchesWidth: true,
  field: (w) => w.element.querySelector('.relative')!,
  open: async (w) => {
    if (typed) await w.find('input').trigger('focus')
    else await w.find('[aria-haspopup]').trigger('click')
  },
})

const cases: Case[] = [
  select('MSelect', MSelect, { modelValue: null, options, label: 'Pick' }),
  select('MMultiSelect', MMultiSelect, { modelValue: [], options, label: 'Pick' }),
  select('MAutocomplete', MAutocomplete, { modelValue: null, options, label: 'Pick' }, true),
  select('MMultiAutocomplete', MMultiAutocomplete, { modelValue: [], options, label: 'Pick' }, true),
  picker('MDatePicker', MDatePicker, { modelValue: null, label: 'Date' }),
  picker('MDateRangePicker', MDateRangePicker, { modelValue: { start: null, end: null }, label: 'Range' }),
  picker('MTimePicker', MTimePicker, { modelValue: null, label: 'Time' }),
  picker('MColorPicker', MColorPicker, { modelValue: '#6750a4', label: 'Color' }),
]

async function openAt(c: Case, rect: { left: number; top: number; width: number; height: number }) {
  wrapper = mount(c.comp, { props: c.props, attachTo: document.body, global: { stubs: { transition: false } } })
  const field = c.field(wrapper)
  setRect(field, rect)
  await c.open(wrapper)
  await settle()
  const panel = [...document.body.querySelectorAll<HTMLElement>('.fixed')].find((e) => e.style.top)
  return { field, panel }
}
const isOpen = () => [...document.body.querySelectorAll<HTMLElement>('.fixed')].some((e) => e.style.top)
// A closing popup stays in the DOM through its leave transition: wait for it to go
async function closed() {
  for (let i = 0; i < 50 && isOpen(); i++) await new Promise((r) => setTimeout(r, 10))
  return !isOpen()
}

describe.each(cases)('$name dropdown', (c) => {
  it('opens under its field, aligned with its start edge', async () => {
    const { panel } = await openAt(c, { left: 20, top: 100, width: 200, height: 56 })
    expect(panel).toBeTruthy()
    expect(panel!.style.top).toBe('160px')
    expect(panel!.style.left).toBe('20px')
    if (c.matchesWidth) expect(panel!.style.width).toBe('200px')
  })

  it('opens above its field when there is no room below', async () => {
    const h = window.innerHeight
    const { panel } = await openAt(c, { left: 20, top: h - 70, width: 200, height: 56 })
    expect(panel!.style.top).toBe(`${h - 70 - 4 - 112}px`)
  })

  it('follows its field when the page scrolls', async () => {
    const { field, panel } = await openAt(c, { left: 20, top: 100, width: 200, height: 56 })
    setRect(field, { left: 20, top: 40, width: 200, height: 56 })
    window.dispatchEvent(new Event('scroll'))
    await frame()
    await nextTick()
    expect(panel!.style.top).toBe('100px')
  })

  it('closes on a mousedown outside, not inside', async () => {
    const { panel } = await openAt(c, { left: 20, top: 100, width: 200, height: 56 })
    panel!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    await settle()
    expect(isOpen()).toBe(true)
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    expect(await closed()).toBe(true)
  })

  it('closes on Escape', async () => {
    await openAt(c, { left: 20, top: 100, width: 200, height: 56 })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(await closed()).toBe(true)
  })
})
