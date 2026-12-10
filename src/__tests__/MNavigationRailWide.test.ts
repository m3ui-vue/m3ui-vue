import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import MNavigationRail from '../components/MNavigationRail.vue'
import { motionSprings } from '../composables/motion'

const items = [
  { value: 'inbox', label: 'Inbox', icon: 'inbox', selectedIcon: 'move_to_inbox' },
  { value: 'sent', label: 'Sent', icon: 'send' },
]

let w: VueWrapper | undefined
afterEach(() => {
  w?.unmount()
  w = undefined
  document.body.innerHTML = ''
  delete document.documentElement.dataset.m3Motion
})

const reduce = () => { document.documentElement.dataset.m3Motion = 'reduce' }
const nav = () => w!.find('nav').element as HTMLElement
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const labelWidths = (root: ParentNode, widths: number[]) =>
  root.querySelectorAll('[data-rail-label]').forEach((l, i) => Object.defineProperty(l, 'scrollWidth', { configurable: true, get: () => widths[i] ?? 0 }))

describe('MNavigationRail wide metrics (WideNavigationRail.kt)', () => {
  it('is 96dp collapsed by default, 80dp with variant classic', () => {
    w = mount(MNavigationRail, { props: { modelValue: 'inbox', items }, attachTo: document.body })
    expect(nav().style.width).toBe('calc(96px + var(--m3-safe-start))')
    w.unmount()
    w = mount(MNavigationRail, { props: { modelValue: 'inbox', items, variant: 'classic', safeArea: false }, attachTo: document.body })
    expect(nav().style.width).toBe('80px')
  })

  it('fits the expanded rail to 20dp + the indicator (84dp around the label), the classic one to 88px', async () => {
    reduce()
    w = mount(MNavigationRail, { props: { modelValue: 'inbox', items, safeArea: false }, attachTo: document.body })
    labelWidths(document, [40, 200])
    await w.setProps({ items: [...items] , modelValue: 'sent' })
    await w.setProps({ items: items.map((i) => ({ ...i, label: i.label + ' ' })) })
    labelWidths(document, [40, 200])
    await w.setProps({ items })
    await wait(0)
    await w.setProps({ expanded: true })
    expect(nav().style.width).toBe('284px')
    await w.setProps({ variant: 'classic' })
    expect(nav().style.width).toBe('288px')
  })

  it('springs the width and the items\' icon position instead of jumping (DefaultSpatial on rAF)', async () => {
    w = mount(MNavigationRail, { props: { modelValue: 'inbox', items, safeArea: false }, attachTo: document.body })
    await w.setProps({ expanded: true })
    // Not there yet right after the change
    expect(nav().style.width).toBe('96px')
    await wait(60)
    const mid = parseFloat(nav().style.width)
    expect(mid).toBeGreaterThan(96)
    expect(mid).toBeLessThan(220)
    const p = Number(nav().style.getPropertyValue('--rp'))
    expect(p).toBeGreaterThan(0)
    expect(p).toBeLessThan(1)
    await wait(900)
    expect(nav().style.width).toBe('220px')
    expect(nav().style.getPropertyValue('--rp')).toBe('1')
    // The label under the icon is gone, the one beside it shown
    expect(nav().style.getPropertyValue('--rta')).toBe('0')
    expect(nav().style.getPropertyValue('--rsa')).toBe('1')
  })

  it('crosses the two labels at progress 0.5, where both are transparent', async () => {
    w = mount(MNavigationRail, { props: { modelValue: 'inbox', items, safeArea: false }, attachTo: document.body })
    await w.setProps({ expanded: true })
    let seen = false
    for (let i = 0; i < 40 && !seen; i++) {
      await wait(8)
      const p = Number(nav().style.getPropertyValue('--rp'))
      const top = Number(nav().style.getPropertyValue('--rta'))
      const start = Number(nav().style.getPropertyValue('--rsa'))
      expect(top).toBeCloseTo(4 * Math.max(0, 0.5 - p) ** 2, 5)
      expect(start).toBeCloseTo(4 * Math.max(0, p - 0.5) ** 2, 5)
      if (p > 0 && p < 1) seen = true
    }
    expect(seen).toBe(true)
  })
})

describe('MNavigationRail item look', () => {
  it('shows selectedIcon on the selected item only', async () => {
    w = mount(MNavigationRail, { props: { modelValue: 'inbox', items }, attachTo: document.body })
    const icons = () => w!.findAll('.material-symbols-outlined').map((e) => e.text())
    expect(icons()).toEqual(['move_to_inbox', 'send'])
    await w.setProps({ modelValue: 'sent' })
    expect(icons()).toEqual(['inbox', 'send'])
  })

  it('colors the selected label beside the icon on-secondary-container, the one under it secondary', () => {
    w = mount(MNavigationRail, { props: { modelValue: 'inbox', items }, attachTo: document.body })
    const first = w.findAll('.m3-rail-item')[0]!
    expect(first.find('[data-rail-label]').classes()).toContain('text-on-secondary-container')
    expect(first.find('.m3-rail-tlabel').classes()).toContain('text-secondary')
  })

  it('grows the new selection\'s indicator from its start edge as a Web Animation', async () => {
    w = mount(MNavigationRail, { props: { modelValue: 'inbox', items }, attachTo: document.body })
    await w.setProps({ modelValue: 'sent' })
    const ind = w.findAll('[data-rail-indicator]')[1]!.element as HTMLElement
    const anims = ind.getAnimations()
    expect(anims).toHaveLength(1)
    const frames = (anims[0]!.effect as KeyframeEffect).getKeyframes()
    expect(frames[0]!.clipPath).toBe('inset(0 100% 0 0 round 9999px)')
    expect(frames[frames.length - 1]!.clipPath).toBe('inset(0 0% 0 0 round 9999px)')
  })
})

describe('MNavigationRail sections', () => {
  const mixed = [
    { value: 'settings', label: 'Settings', icon: 'settings', section: 'bottom' as const },
    { value: 'home', label: 'Home', icon: 'home' },
    { value: 'new', label: 'New', icon: 'add', section: 'center' as const },
    { value: 'search', label: 'Search', icon: 'search' },
  ]
  const order = (root: ParentNode) =>
    [...root.querySelectorAll('[data-rail-section]')].map((g) => `${(g as HTMLElement).dataset.railSection}:${[...g.querySelectorAll('[data-rail-label]')].map((l) => (l as HTMLElement).dataset.railLabel).join(',')}`)

  it('puts items at the top, center and bottom at once, in that DOM (and Tab) order', () => {
    w = mount(MNavigationRail, { props: { modelValue: 'home', items: mixed }, attachTo: document.body })
    expect(order(w.element.parentNode!)).toEqual(['top:home,search', 'center:new', 'bottom:settings'])
    expect(w.find('[data-rail-section="center"]').classes()).toContain('flex-1')
  })

  it('places items without a section by alignment', () => {
    w = mount(MNavigationRail, { props: { modelValue: 'home', items: mixed, alignment: 'bottom' }, attachTo: document.body })
    expect(order(w.element.parentNode!)).toEqual(['top:', 'center:new', 'bottom:settings,home,search'])
  })

  it('keeps the sections in the modal panel and the hideOnCollapse panel', async () => {
    reduce()
    w = mount(MNavigationRail, { props: { modelValue: 'home', items: mixed, modal: true, expanded: true }, attachTo: document.body, global: { stubs: { transition: false } } })
    expect(order(document.querySelector('.wnr-panel')!)).toEqual(['top:home,search', 'center:new', 'bottom:settings'])
    w.unmount()
    w = mount(MNavigationRail, { props: { modelValue: 'home', items: mixed, modal: true, hideOnCollapse: true, expanded: true }, attachTo: document.body, global: { stubs: { transition: false } } })
    expect(order(document.querySelector('.wnr-panel')!)).toEqual(['top:home,search', 'center:new', 'bottom:settings'])
  })
})

describe('MNavigationRail modal panel (ModalWideNavigationRail)', () => {
  it('grows out of the collapsed rail\'s width, not from zero', async () => {
    w = mount(MNavigationRail, { props: { modelValue: 'inbox', items, modal: true, safeArea: false }, attachTo: document.body, global: { stubs: { transition: false } } })
    await w.setProps({ expanded: true })
    const panel = document.querySelector<HTMLElement>('.wnr-panel')!
    expect(panel.style.width).toBe('96px')
    expect(panel.style.getPropertyValue('--rp')).toBe('0')
    await wait(900)
    expect(panel.style.width).toBe('220px')
    expect(panel.style.getPropertyValue('--rp')).toBe('1')
    expect((document.querySelector('.wnr-scrim') as HTMLElement).style.opacity).toBe('1')
  })

  it('shrinks back into the rail and only then goes away', async () => {
    w = mount(MNavigationRail, { props: { modelValue: 'inbox', items, modal: true, safeArea: false }, attachTo: document.body, global: { stubs: { transition: false } } })
    await w.setProps({ expanded: true })
    await wait(900)
    await w.setProps({ expanded: false })
    await wait(30)
    const panel = document.querySelector<HTMLElement>('.wnr-panel')
    expect(panel).not.toBeNull()
    expect(parseFloat(panel!.style.width)).toBeLessThan(220)
    await wait(900)
    expect(document.querySelector('.wnr-panel')).toBeNull()
  })

  it('goes away with its DefaultEffects progress, without waiting for the items\' DefaultSpatial spring', async () => {
    w = mount(MNavigationRail, { props: { modelValue: 'inbox', items, modal: true, safeArea: false }, attachTo: document.body, global: { stubs: { transition: false } } })
    await w.setProps({ expanded: true })
    await wait(900)
    // A very slow item spring: the panel must still close as fast as its width and scrim do
    const spatial = motionSprings.standard.defaultSpatial as { stiffness: number }
    const stiffness = spatial.stiffness
    spatial.stiffness = 20
    try {
      await w.setProps({ expanded: false })
      await wait(30)
      // Everything starts at once: the items, the width and the scrim
      const panel = document.querySelector<HTMLElement>('.wnr-panel')!
      expect(parseFloat(panel.style.getPropertyValue('--rp'))).toBeLessThan(1)
      expect(parseFloat(panel.style.width)).toBeLessThan(220)
      expect(parseFloat((document.querySelector('.wnr-scrim') as HTMLElement).style.opacity)).toBeLessThan(1)
      await wait(400)
      expect(document.querySelector('.wnr-panel')).toBeNull()
    } finally {
      spatial.stiffness = stiffness
    }
  })
})
