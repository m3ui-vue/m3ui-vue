import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MNavigationBar from '../components/MNavigationBar.vue'
import MShortNavigationBar from '../components/MShortNavigationBar.vue'

const items = [
  { value: 'home', label: 'Home', icon: 'home', selectedIcon: 'home_app_logo' },
  { value: 'search', label: 'Search', icon: 'search' },
  { value: 'off', label: 'Off', icon: 'block', disabled: true },
]

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const indicator = (el: Element) => el.querySelector<HTMLElement>('[data-nav-indicator]')!
const widthPct = (el: Element) => parseFloat(indicator(el).style.width)

describe('MNavigationBar', () => {
  it('draws a SurfaceContainer bar with no shadow and no divider (NavigationBarDefaults.Elevation = Level0)', () => {
    const w = mount(MNavigationBar, { props: { modelValue: 'home', items } })
    const nav = w.get('nav')
    expect(nav.classes()).toContain('bg-surface-container')
    expect(nav.classes().some((c) => c.startsWith('shadow-') || c.startsWith('border'))).toBe(false)
    // NavigationBarVerticalItemTokens.ActiveIndicatorWidth = 56dp
    expect(w.get('button').element.firstElementChild!.classList).toContain('w-14')
  })

  it('disabled items are disabled buttons that never select, at 38% of the unselected color', async () => {
    const w = mount(MNavigationBar, { props: { modelValue: 'home', items } })
    const off = w.findAll('button')[2]!
    expect(off.attributes('disabled')).toBeDefined()
    expect(off.html()).toContain('text-on-surface-variant/38')
    expect(off.find('[data-nav-state-layer]').exists()).toBe(false)
    off.element.removeAttribute('disabled')
    await off.trigger('click')
    expect(w.emitted('update:modelValue')).toBeUndefined()
    await w.findAll('button')[1]!.trigger('click')
    expect(w.emitted('update:modelValue')).toEqual([['search']])
  })

  it('items with `to` are links (a plain <a href> without vue-router)', () => {
    const w = mount(MNavigationBar, {
      props: { modelValue: 'home', items: [{ value: 'home', label: 'Home', icon: 'home', to: '/home' }, items[1]!] },
    })
    expect(w.get('a').attributes('href')).toBe('/home')
  })

  it('marks the selected item with aria-current="page"', () => {
    const w = mount(MNavigationBar, { props: { modelValue: 'search', items } })
    const [home, search] = w.findAll('button')
    expect(search!.attributes('aria-current')).toBe('page')
    expect(home!.attributes('aria-current')).toBeUndefined()
  })

  it('swaps in selectedIcon on the selected item only', () => {
    const w = mount(MNavigationBar, { props: { modelValue: 'home', items } })
    const [home, search] = w.findAll('button')
    expect(home!.text()).toContain('home_app_logo')
    expect(search!.text()).toContain('search')
  })

  it('alwaysShowLabel=false: only the selected label shows, and unselected icons sit 12dp lower (centered)', () => {
    const w = mount(MNavigationBar, { props: { modelValue: 'home', items, alwaysShowLabel: false } })
    const [home, search] = w.findAll('button')
    const label = (b: typeof home) => b!.findAll('span').at(-1)!.element as HTMLElement
    const pill = (b: typeof home) => b!.element.firstElementChild as HTMLElement
    expect(label(home).style.opacity).toBe('1')
    expect(pill(home).style.translate).toBe('0 0px')
    expect(label(search).style.opacity).toBe('0')
    expect(pill(search).style.translate).toBe('0 12px')
    // Still labelled for assistive technology (faded, not removed)
    expect(label(search).textContent).toBe('Search')
  })

  it('springs the indicator open (FastSpatial width + DefaultEffects alpha) instead of a CSS transition', async () => {
    const w = mount(MNavigationBar, { props: { modelValue: 'home', items }, attachTo: document.body })
    const search = w.findAll('button')[1]!.element
    expect(indicator(search).className).not.toMatch(/transition|duration/)
    expect(widthPct(search)).toBe(0)
    await w.setProps({ modelValue: 'search' })
    await wait(40)
    const mid = widthPct(search)
    expect(mid).toBeGreaterThan(0)
    expect(mid).toBeLessThan(100)
    await wait(600)
    expect(widthPct(search)).toBe(100)
    expect(indicator(search).style.opacity).toBe('1')
    w.unmount()
  })

  it('ripples inside the indicator pill when the item is pressed', async () => {
    const w = mount(MNavigationBar, { props: { modelValue: 'home', items }, attachTo: document.body })
    const search = w.findAll('button')[1]!.element
    search.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 10, clientY: 10, bubbles: true }))
    await nextTick()
    expect(search.firstElementChild!.querySelector('.m3-ripple')).not.toBeNull()
    w.unmount()
  })
})

describe('MShortNavigationBar (shared item)', () => {
  it('has no shadow or divider, swaps selectedIcon and marks aria-current', () => {
    const w = mount(MShortNavigationBar, { props: { modelValue: 'home', items } })
    expect(w.get('nav').classes().some((c) => c.startsWith('shadow-') || c.startsWith('border'))).toBe(false)
    const [home, search] = w.findAll('button')
    expect(home!.text()).toContain('home_app_logo')
    expect(home!.attributes('aria-current')).toBe('page')
    expect(search!.attributes('aria-current')).toBeUndefined()
  })

  it.each(['top', 'start'] as const)('springs the indicator (DefaultSpatial) with iconPosition %s', async (iconPosition) => {
    const w = mount(MShortNavigationBar, { props: { modelValue: 'home', items, iconPosition }, attachTo: document.body })
    const search = w.findAll('button')[1]!.element
    await w.setProps({ modelValue: 'search' })
    await wait(40)
    const mid = widthPct(search)
    expect(mid).toBeGreaterThan(0)
    expect(mid).toBeLessThan(100)
    await wait(800)
    expect(widthPct(search)).toBe(100)
    w.unmount()
  })
})
