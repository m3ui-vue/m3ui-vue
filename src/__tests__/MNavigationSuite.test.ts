import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import MNavigationSuite from '../components/MNavigationSuite.vue'
import MNavigationRail from '../components/MNavigationRail.vue'

const items = [
  { value: 'home', label: 'Home', icon: 'home' },
  { value: 'search', label: 'Search', icon: 'search' },
]

let w: VueWrapper | undefined
afterEach(() => { w?.unmount(); w = undefined; document.body.innerHTML = '' })

describe('MNavigationSuite expanded and modal rail', () => {
  it('expands the rail in the layout from v-model:expanded', () => {
    w = mount(MNavigationSuite, { props: { modelValue: 'home', items, layout: 'rail', expanded: true } })
    const rail = w.findComponent(MNavigationRail)
    expect(rail.props('expanded')).toBe(true)
    expect(rail.props('modal')).toBe(false)
  })

  it('with modal, opens the expanded rail over the content and forwards its closing', async () => {
    w = mount(MNavigationSuite, { props: { modelValue: 'home', items, layout: 'rail', modal: true, expanded: true }, attachTo: document.body })
    const rail = w.findComponent(MNavigationRail)
    expect(rail.props('modal')).toBe(true)
    expect(rail.props('expanded')).toBe(true)
    rail.vm.$emit('update:expanded', false)
    expect(w.emitted('update:expanded')).toEqual([[false]])
  })

  it('a modal rail ignores layout rail-expanded (it only opens from v-model:expanded)', () => {
    w = mount(MNavigationSuite, { props: { modelValue: 'home', items, layout: 'rail-expanded', modal: true } })
    expect(w.findComponent(MNavigationRail).props('expanded')).toBe(false)
  })

  it('closes when the rail gives way to the bar', async () => {
    w = mount(MNavigationSuite, { props: { modelValue: 'home', items, layout: 'rail', modal: true, expanded: true }, attachTo: document.body })
    await w.setProps({ layout: 'bar' })
    expect(w.emitted('update:expanded')).toEqual([[false]])
  })
})
