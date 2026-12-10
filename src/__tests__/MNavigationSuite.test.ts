import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import MNavigationSuite from '../components/MNavigationSuite.vue'
import MNavigationRail from '../components/MNavigationRail.vue'
import MNavigationBar from '../components/MNavigationBar.vue'
import MShortNavigationBar from '../components/MShortNavigationBar.vue'
import MNavigationDrawer from '../components/MNavigationDrawer.vue'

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

describe('MNavigationSuite vs NavigationSuiteScaffold', () => {
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
  const nav = (kind: string) => w!.find(`[data-suite-nav="${kind}"]`).element as HTMLElement

  it('slides the rail out on a spring and the content takes its space, then back (visible)', async () => {
    w = mount(MNavigationSuite, { props: { modelValue: 'home', items, layout: 'rail' }, attachTo: document.body })
    const side = nav('side')
    Object.defineProperty(side, 'offsetWidth', { configurable: true, get: () => 96 })
    await w.setProps({ visible: false })
    await wait(50)
    const mid = parseFloat(side.style.marginInlineStart)
    expect(mid).toBeLessThan(0)
    expect(mid).toBeGreaterThan(-96)
    expect(side.hasAttribute('inert')).toBe(true)
    await wait(900)
    expect(side.style.marginInlineStart).toBe('-96px')
    expect(side.style.display).toBe('none')
    await w.setProps({ visible: true })
    expect(side.style.display).toBe('')
    await wait(900)
    expect(side.style.marginInlineStart).toBe('')
    expect(side.hasAttribute('inert')).toBe(false)
  })

  it('slides the bar down', async () => {
    w = mount(MNavigationSuite, { props: { modelValue: 'home', items, layout: 'bar' }, attachTo: document.body })
    const bottom = nav('bottom')
    Object.defineProperty(bottom, 'offsetHeight', { configurable: true, get: () => 64 })
    await w.setProps({ visible: false })
    await wait(900)
    expect(bottom.style.marginBottom).toBe('-64px')
  })

  it('floats the FAB above the bar at the start, center or end (primaryActionContentHorizontalAlignment)', async () => {
    w = mount(MNavigationSuite, { props: { modelValue: 'home', items, layout: 'bar' }, slots: { fab: '<button class="fab">+</button>' } })
    const holder = () => w!.find('.fab').element.parentElement!
    expect(holder().className).toContain('end-4')
    await w.setProps({ fabAlign: 'start' })
    expect(holder().className).toContain('start-4')
    await w.setProps({ fabAlign: 'center' })
    expect(holder().className).toContain('left-1/2')
  })

  it('passes the rail alignment and the items\' sections and selected icons to the rail', () => {
    const its = [...items, { value: 'settings', label: 'Settings', icon: 'settings', selectedIcon: 'settings_applications', section: 'bottom' as const }]
    w = mount(MNavigationSuite, { props: { modelValue: 'settings', items: its, layout: 'rail', railAlignment: 'center' } })
    expect(w.findComponent(MNavigationRail).props('alignment')).toBe('center')
    expect(w.find('[data-rail-section="bottom"]').text()).toContain('settings_applications')
  })

  it('forces the older navigation types: classic bar, classic rail, permanent drawer', async () => {
    w = mount(MNavigationSuite, { props: { modelValue: 'home', items, layout: 'bar-classic' } })
    expect(w.findComponent(MNavigationBar).exists()).toBe(true)
    expect(w.findComponent(MShortNavigationBar).exists()).toBe(false)
    await w.setProps({ layout: 'rail-classic' })
    expect(w.findComponent(MNavigationRail).props('variant')).toBe('classic')
    await w.setProps({ layout: 'rail' })
    expect(w.findComponent(MNavigationRail).props('variant')).toBe('wide')
    await w.setProps({ layout: 'drawer' })
    const drawer = w.findComponent(MNavigationDrawer)
    expect(drawer.props('modal')).toBe(false)
    expect(drawer.props('selected')).toBe('home')
    drawer.vm.$emit('select', 'search')
    expect(w.emitted('update:modelValue')).toEqual([['search']])
  })
})
