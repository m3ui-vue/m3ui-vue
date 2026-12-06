import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, nextTick, type Component } from 'vue'
import MDialog from '../components/MDialog.vue'
import MSelect from '../components/MSelect.vue'
import MAutocomplete from '../components/MAutocomplete.vue'
import MSearchBar from '../components/MSearchBar.vue'
import MBottomSheet from '../components/MBottomSheet.vue'
import MSideSheet from '../components/MSideSheet.vue'
import MCommandPalette from '../components/MCommandPalette.vue'
import MSpotlightSearch from '../components/MSpotlightSearch.vue'
import MNavigationRail from '../components/MNavigationRail.vue'
import MMultiSelect from '../components/MMultiSelect.vue'
import MMultiAutocomplete from '../components/MMultiAutocomplete.vue'
import MDatePicker from '../components/MDatePicker.vue'
import MTimePicker from '../components/MTimePicker.vue'
import MDateRangePicker from '../components/MDateRangePicker.vue'
import MColorPicker from '../components/MColorPicker.vue'
import MFab from '../components/MFab.vue'
import MFabMenu from '../components/MFabMenu.vue'
import MSplitButton from '../components/MSplitButton.vue'
import MNavigationDrawer from '../components/MNavigationDrawer.vue'
import MTour from '../components/MTour.vue'
import { dismissTopSurface } from '../composables/_useEscapeStack'

// Every case: the component sits in (or opens over) an open MDialog. One Escape closes the component alone; the
// next one closes the dialog. Before, both went at once (each component listened to Escape on its own, outside the
// library's escape stack MDialog uses).

let wrappers: VueWrapper[] = []
afterEach(() => {
  wrappers.forEach((w) => w.unmount())
  wrappers = []
  document.body.innerHTML = ''
  document.body.style.overflow = ''
})

function inDialog(child: () => unknown) {
  const w = mount(MDialog, { props: { modelValue: true, title: 'T' }, slots: { default: child }, attachTo: document.body })
  wrappers.push(w)
  return w
}
const press = (target: EventTarget = document) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
const dialogClosed = (w: VueWrapper) => (w.emitted('update:modelValue') ?? []).some((e) => e[0] === false)

describe('Escape closes the topmost surface only', () => {
  it('MSelect: an open list closes first', async () => {
    const d = inDialog(() => h(MSelect, { modelValue: 'a', label: 'L', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] }))
    const trigger = document.querySelector<HTMLElement>('[role=combobox]')!
    trigger.click()
    await nextTick()
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    press(trigger)
    await nextTick()
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(dialogClosed(d)).toBe(false)
    press(trigger)
    expect(dialogClosed(d)).toBe(true)
  })

  it('MAutocomplete: an open list closes first', async () => {
    const d = inDialog(() => h(MAutocomplete, { modelValue: null, label: 'L', options: [{ value: 'a', label: 'Apple' }] }))
    const input = document.querySelector<HTMLInputElement>('input')!
    input.focus()
    input.dispatchEvent(new Event('focus'))
    input.value = 'a'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    const expanded = () => document.querySelector('[aria-expanded]')?.getAttribute('aria-expanded')
    expect(expanded()).toBe('true')
    press(input)
    await nextTick()
    expect(expanded()).toBe('false')
    expect(dialogClosed(d)).toBe(false)
  })

  it('MSearchBar: an expanded bar collapses first', async () => {
    const bar = defineComponent({ setup: () => () => h(MSearchBar, { modelValue: '', expanded: true }) })
    const d = inDialog(() => h(bar))
    await nextTick()
    const s = d.findComponent(MSearchBar)
    press()
    await nextTick()
    expect(s.emitted('update:expanded')).toEqual([[false]])
    expect(dialogClosed(d)).toBe(false)
  })

  const overDialog: [string, Component, Record<string, unknown>, string][] = [
    ['MBottomSheet', MBottomSheet, { modelValue: true, title: 'S' }, 'update:modelValue'],
    ['MSideSheet', MSideSheet, { modelValue: true, title: 'S' }, 'update:modelValue'],
    ['MCommandPalette', MCommandPalette, { modelValue: true, items: [] }, 'update:modelValue'],
    ['MSpotlightSearch', MSpotlightSearch, { modelValue: true, results: [] }, 'update:modelValue'],
    ['MNavigationRail (modal)', MNavigationRail, { modelValue: 'a', items: [{ value: 'a', label: 'A', icon: 'home' }], modal: true, expanded: true }, 'update:expanded'],
  ]
  it.each(overDialog)('%s opened over a dialog closes alone', async (_n, component, props, event) => {
    const d = inDialog(() => 'Dialog content')
    const top = mount(component, { props, attachTo: document.body, global: { stubs: { transition: false } } })
    wrappers.push(top)
    await nextTick()
    press()
    expect(top.emitted(event)?.[0]).toEqual([false])
    expect(dialogClosed(d)).toBe(false)
  })
})

describe('dismissTopSurface (a back button)', () => {
  it('closes the top surface only, and says false once nothing is open', async () => {
    const { dismissTopSurface, hasOpenSurface } = await import('../composables/_useEscapeStack')
    expect(hasOpenSurface()).toBe(false)
    expect(dismissTopSurface()).toBe(false)
    const d = inDialog(() => null)
    const sheet = mount(MSideSheet, { props: { modelValue: true, title: 'S' }, attachTo: document.body })
    wrappers.push(sheet)
    await nextTick()
    expect(hasOpenSurface()).toBe(true)
    expect(dismissTopSurface()).toBe(true)
    expect(sheet.emitted('update:modelValue')?.[0]).toEqual([false])
    expect(dialogClosed(d)).toBe(false)
    await sheet.setProps({ modelValue: false })
    expect(dismissTopSurface()).toBe(true)
    expect(dialogClosed(d)).toBe(true)
  })

  it('a persistent dialog takes it and stays', async () => {
    const { dismissTopSurface } = await import('../composables/_useEscapeStack')
    const w = mount(MDialog, { props: { modelValue: true, title: 'T', persistent: true }, attachTo: document.body })
    wrappers.push(w)
    expect(dismissTopSurface()).toBe(true)
    expect(w.emitted('update:modelValue')).toBeUndefined()
  })
})

// A back button closes what's on top. Each of these used to close only on an Escape from its own element (or not at
// all), outside the stack, so the back button went past it and closed the dialog under it
describe('every open surface is on the stack', () => {
  const opts = [{ value: 'a', label: 'Apple' }, { value: 'b', label: 'Banana' }]
  const click = (sel: string) => () => document.querySelector<HTMLElement>(`[role=dialog] ${sel}`)!.click()
  const type = () => {
    const input = document.querySelector<HTMLInputElement>('[role=dialog] input')!
    input.focus()
    input.dispatchEvent(new Event('focus'))
    input.value = 'a'
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const inside: [string, () => unknown, () => void][] = [
    ['MSelect (dropdown)', () => h(MSelect, { modelValue: 'a', label: 'L', options: opts }), click('[role=combobox]')],
    ['MMultiSelect (dropdown)', () => h(MMultiSelect, { modelValue: [], label: 'L', options: opts }), click('[aria-expanded]')],
    ['MAutocomplete (dropdown)', () => h(MAutocomplete, { modelValue: null, label: 'L', options: opts }), type],
    ['MMultiAutocomplete (dropdown)', () => h(MMultiAutocomplete, { modelValue: [], label: 'L', options: opts }), type],
    ['MDatePicker', () => h(MDatePicker, { modelValue: '', label: 'L' }), click('.mt-2 > button')],
    ['MTimePicker', () => h(MTimePicker, { modelValue: '', label: 'L' }), click('.mt-2 > button')],
    ['MDateRangePicker', () => h(MDateRangePicker, { modelValue: ['', ''], label: 'L' }), click('.mt-2 > button')],
    ['MColorPicker', () => h(MColorPicker, { modelValue: '#ff0000', label: 'L' }), click('[aria-expanded]')],
    ['MFab #content', () => h(MFab, { icon: 'add' }, { content: () => 'Panel' }), click('.inline-flex > button')],
    ['MFabMenu', () => h(MFabMenu, { icon: 'add', items: [{ label: 'A', icon: 'edit' }] }), click('.inline-flex > button')],
    ['MSplitButton', () => h(MSplitButton, { label: 'Save', items: [{ label: 'A' }] }), click('[aria-haspopup=menu]')],
  ]
  it.each(inside)('%s, open in a dialog, goes before it', async (_n, child, open) => {
    const d = inDialog(child)
    await nextTick()
    open()
    await nextTick()
    expect(dismissTopSurface()).toBe(true)
    expect(dialogClosed(d)).toBe(false)
    await nextTick()
    expect(dismissTopSurface()).toBe(true)
    expect(dialogClosed(d)).toBe(true)
  })

  const over: [string, Component, Record<string, unknown>][] = [
    ['MNavigationDrawer (modal)', MNavigationDrawer, { modelValue: true, modal: true, sections: [{ items: [{ value: 'a', label: 'A', icon: 'home' }] }] }],
    ['MTour', MTour, { modelValue: true, steps: [{ title: 'T', content: 'C' }] }],
  ]
  it.each(over)('%s over a dialog closes alone, on Escape too', async (_n, component, props) => {
    const d = inDialog(() => 'Dialog content')
    const top = mount(component, { props, attachTo: document.body, global: { stubs: { transition: false } } })
    wrappers.push(top)
    await nextTick()
    press()
    expect(top.emitted('update:modelValue')?.[0]).toEqual([false])
    expect(dialogClosed(d)).toBe(false)
    await top.setProps({ modelValue: true })
    expect(dismissTopSurface()).toBe(true)
    expect(dialogClosed(d)).toBe(false)
  })
})
