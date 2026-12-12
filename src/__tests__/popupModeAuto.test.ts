import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import MSelect from '../components/MSelect.vue'
import MMultiSelect from '../components/MMultiSelect.vue'
import MAutocomplete from '../components/MAutocomplete.vue'
import MMultiAutocomplete from '../components/MMultiAutocomplete.vue'
import MCascader from '../components/MCascader.vue'
import MTreeSelect from '../components/MTreeSelect.vue'
import MDatePicker from '../components/MDatePicker.vue'
import MDateRangePicker from '../components/MDateRangePicker.vue'
import MTimePicker from '../components/MTimePicker.vue'
import MColorPicker from '../components/MColorPicker.vue'

// mode="auto": the dialog in a compact window (under 600px wide), the docked panel otherwise; decided by the window,
// and kept while open
const options = [{ label: 'One', value: 1 }, { label: 'Two', value: 2 }]
const tree = [{ value: 'a', label: 'A', children: [{ value: 'a1', label: 'A1' }] }, { value: 'b', label: 'B' }]

const cases: [string, any, Record<string, unknown>][] = [
  ['MSelect', MSelect, { options, modelValue: null }],
  ['MMultiSelect', MMultiSelect, { options, modelValue: [] }],
  ['MAutocomplete', MAutocomplete, { options, modelValue: null }],
  ['MMultiAutocomplete', MMultiAutocomplete, { options, modelValue: [] }],
  ['MCascader', MCascader, { options: tree, modelValue: null }],
  ['MTreeSelect', MTreeSelect, { items: tree, modelValue: null }],
  ['MDatePicker', MDatePicker, { modelValue: null }],
  ['MDateRangePicker', MDateRangePicker, { modelValue: { start: null, end: null } }],
  ['MTimePicker', MTimePicker, { modelValue: null }],
  ['MColorPicker', MColorPicker, { modelValue: '#ff0000' }],
]

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
  setWidth(1024)
})

function setWidth(w: number) {
  Object.defineProperty(window, 'innerWidth', { value: w, configurable: true, writable: true })
  window.dispatchEvent(new Event('resize'))
}

const tick = async () => { await nextTick(); await nextTick() }
const modal = () => document.body.querySelector('[aria-modal="true"]')
const docked = () => document.body.querySelector('.fixed.z-500')

async function openIt(w: VueWrapper) {
  const el = w.find('[role="combobox"], [aria-haspopup]').element as HTMLElement
  // The autocompletes open on focus, the rest on a click
  if (el.tagName === 'INPUT') el.focus()
  el.click()
  await tick()
}

describe.each(cases)('%s mode="auto"', (_, comp, props) => {
  it('opens as a dialog in a compact window', async () => {
    setWidth(400)
    wrapper = mount(comp, { props: { label: 'L', mode: 'auto', ...props }, attachTo: document.body })
    await tick()
    await openIt(wrapper)
    expect(modal()).not.toBeNull()
    expect(docked()).toBeNull()
  })

  it('opens docked in a wider window, and stays docked when the window shrinks while open', async () => {
    setWidth(1024)
    wrapper = mount(comp, { props: { label: 'L', mode: 'auto', ...props }, attachTo: document.body })
    await tick()
    await openIt(wrapper)
    expect(docked()).not.toBeNull()
    expect(modal()).toBeNull()
    setWidth(400)
    await tick()
    expect(docked()).not.toBeNull()
    expect(modal()).toBeNull()
  })

  it('stays docked by default in a compact window', async () => {
    setWidth(400)
    wrapper = mount(comp, { props: { label: 'L', ...props }, attachTo: document.body })
    await tick()
    await openIt(wrapper)
    expect(modal()).toBeNull()
    expect(docked()).not.toBeNull()
  })
})
