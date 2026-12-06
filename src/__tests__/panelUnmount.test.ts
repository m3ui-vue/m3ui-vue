import { describe, it, expect, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick, type Component } from 'vue'
import MBottomSheet from '../components/MBottomSheet.vue'
import MSideSheet from '../components/MSideSheet.vue'
import MNavigationDrawer from '../components/MNavigationDrawer.vue'
import MNavigationRail from '../components/MNavigationRail.vue'

// Navigating away while a sheet (or the modal drawer, or a sliding rail) was closing unmounted it mid-animation: the animation was cancelled, so it never
// told the Transition it was done, and the teleported panel stayed in the page, invisible over everything
afterEach(() => {
  document.body.innerHTML = ''
  document.body.style.overflow = ''
})

describe.each([
  ['MBottomSheet', MBottomSheet],
  ['MSideSheet', MSideSheet],
] as [string, Component][])('%s unmounted while closing', (_n, component) => {
  it('takes its panel out of the page', async () => {
    const w = mount(component, { props: { modelValue: true, title: 'S' }, attachTo: document.body, global: { stubs: { transition: false } } })
    await nextTick()
    expect(document.body.querySelector('[data-sheet-panel]')).not.toBeNull()
    await w.setProps({ modelValue: false })
    // Closing: the leave animation runs (happy-dom never finishes it on its own)
    expect(document.body.querySelector('[data-sheet-panel]')).not.toBeNull()
    w.unmount()
    await nextTick()
    expect(document.body.querySelector('[data-sheet-panel]')).toBeNull()
    expect(document.body.querySelector('[data-sheet-scrim]')).toBeNull()
  })

  it('unmounted while open, it still closes and goes', async () => {
    const w = mount(component, { props: { modelValue: true, title: 'S' }, attachTo: document.body, global: { stubs: { transition: false } } })
    await nextTick()
    w.unmount()
    await nextTick()
    document.body.querySelectorAll<HTMLElement>('[data-sheet-panel], [data-sheet-scrim]').forEach((el) => el.getAnimations().forEach((a) => a.finish()))
    await nextTick()
    expect(document.body.querySelector('[data-sheet-panel]')).toBeNull()
  })
})

const items = [{ value: 'a', label: 'A', icon: 'home' }]
describe.each([
  ['MNavigationDrawer (modal)', MNavigationDrawer, { modelValue: true, sections: [{ items }] }, { modelValue: false }],
  ['MNavigationRail (hideOnCollapse)', MNavigationRail, { modelValue: 'a', items, modal: true, expanded: true, hideOnCollapse: true }, { expanded: false }],
] as [string, Component, Record<string, unknown>, Record<string, unknown>][])('%s unmounted while closing', (_n, component, open, closed) => {
  it('takes its panel out of the page', async () => {
    const w = mount(component, { props: open, attachTo: document.body, global: { stubs: { transition: false } } })
    await nextTick()
    await w.setProps(closed)
    w.unmount()
    await nextTick()
    expect(document.body.innerHTML).toBe('')
  })
})
