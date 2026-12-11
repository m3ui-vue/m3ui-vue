import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import MNavigationBar from '../components/MNavigationBar.vue'
import MShortNavigationBar from '../components/MShortNavigationBar.vue'
import MNavigationRail from '../components/MNavigationRail.vue'
import MNavigationDrawer from '../components/MNavigationDrawer.vue'
import MNavigationSuite from '../components/MNavigationSuite.vue'
import { contentRoleFor } from '../composables/_colorRole'

// Compose lets the app set the navigations' container (and content) color: NavigationBar/ShortNavigationBar's
// containerColor/contentColor, WideNavigationRailDefaults.colors(containerColor, contentColor, modalContainerColor,
// modalContentColor), the drawer sheets' drawerContainerColor/drawerContentColor, NavigationSuiteScaffold's
// containerColor/contentColor and navigationSuiteColors. Without them the defaults stay.

const items = [
  { value: 'home', label: 'Home', icon: 'home' },
  { value: 'search', label: 'Search', icon: 'search' },
]

let w: VueWrapper | undefined
afterEach(() => { w?.unmount(); w = undefined; document.body.innerHTML = '' })

const style = (el: Element) => (el as HTMLElement).getAttribute('style') ?? ''

describe('navigation container colors', () => {
  it('MNavigationBar takes containerColor (role or CSS color) and contentColor', () => {
    w = mount(MNavigationBar, { props: { modelValue: 'home', items, containerColor: 'transparent', contentColor: '#123456' } })
    const nav = w.find('nav').element as HTMLElement
    expect(nav.style.backgroundColor).toBe('transparent')
    expect(nav.style.getPropertyValue('--m3-content-color')).toBe('#123456')
    w.unmount()
    w = mount(MNavigationBar, { props: { modelValue: 'home', items, containerColor: 'primary-container' } })
    const nav2 = w.find('nav').element as HTMLElement
    expect(nav2.style.backgroundColor).toBe('var(--color-primary-container)')
    // contentColorFor(primaryContainer)
    expect(nav2.style.color).toBe('var(--color-on-primary-container)')
  })

  it('MNavigationBar sets no inline color by default', () => {
    w = mount(MNavigationBar, { props: { modelValue: 'home', items } })
    expect(style(w.find('nav').element)).not.toMatch(/background|color/)
    expect(w.find('nav').classes()).toContain('bg-surface-container')
  })

  it('MShortNavigationBar takes containerColor, alongside the centered padding', () => {
    w = mount(MShortNavigationBar, { props: { modelValue: 'home', items, arrangement: 'centered', containerColor: 'surface' } })
    const nav = w.find('nav').element as HTMLElement
    expect(nav.style.backgroundColor).toBe('var(--color-surface)')
    expect(nav.style.color).toBe('var(--color-on-surface)')
    expect(nav.style.paddingLeft).not.toBe('')
  })

  it('MNavigationRail takes containerColor/contentColor, and modalContainerColor for its panel', async () => {
    w = mount(MNavigationRail, {
      props: { modelValue: 'home', items, containerColor: 'transparent', modal: true, expanded: true, modalContainerColor: 'surface-container-high' },
      attachTo: document.body,
    })
    const rail = w.find('nav.m3-rail').element as HTMLElement
    expect(rail.style.backgroundColor).toBe('transparent')
    const panel = document.body.querySelector<HTMLElement>('.wnr-panel')!
    expect(panel.style.backgroundColor).toBe('var(--color-surface-container-high)')
    expect(panel.style.getPropertyValue('--m3-content-color')).toBe('var(--color-on-surface)')
  })

  it('MNavigationDrawer takes containerColor/contentColor, inline and modal', async () => {
    w = mount(MNavigationDrawer, {
      props: { modelValue: true, modal: false, sections: [{ items }], containerColor: 'transparent', contentColor: 'on-surface-variant' },
    })
    const nav = w.find('nav').element as HTMLElement
    expect(nav.style.backgroundColor).toBe('transparent')
    expect(nav.style.color).toBe('var(--color-on-surface-variant)')
    // The inline drawer's own width variable is still there
    expect(nav.style.getPropertyValue('--nd-width')).toBe('22.5rem')
    w.unmount()
    w = mount(MNavigationDrawer, {
      props: { modelValue: true, sections: [{ items }], containerColor: 'surface-container' },
      attachTo: document.body,
    })
    const panel = document.body.querySelector<HTMLElement>('.nd-panel')!
    expect(panel.style.backgroundColor).toBe('var(--color-surface-container)')
  })

  it('MNavigationSuite takes the scaffold colors and passes navigationSuiteColors to the navigation shown', () => {
    const colors = {
      navigationRailContainerColor: 'transparent',
      shortNavigationBarContainerColor: 'surface-container-high',
      navigationBarContainerColor: 'surface-container-low',
      navigationDrawerContainerColor: 'surface-container-highest',
    }
    w = mount(MNavigationSuite, { props: { modelValue: 'home', items, layout: 'rail', containerColor: 'surface-container', colors } })
    expect((w.element as HTMLElement).style.backgroundColor).toBe('var(--color-surface-container)')
    expect(w.findComponent(MNavigationRail).props('containerColor')).toBe('transparent')
    w.unmount()
    w = mount(MNavigationSuite, { props: { modelValue: 'home', items, layout: 'bar', colors } })
    expect(w.findComponent(MShortNavigationBar).props('containerColor')).toBe('surface-container-high')
    w.unmount()
    w = mount(MNavigationSuite, { props: { modelValue: 'home', items, layout: 'bar-classic', colors } })
    expect(w.findComponent(MNavigationBar).props('containerColor')).toBe('surface-container-low')
    w.unmount()
    w = mount(MNavigationSuite, { props: { modelValue: 'home', items, layout: 'drawer', colors } })
    expect(w.findComponent(MNavigationDrawer).props('containerColor')).toBe('surface-container-highest')
  })

  it('contentRoleFor follows ColorScheme.contentColorFor', () => {
    expect(contentRoleFor('primary')).toBe('on-primary')
    expect(contentRoleFor('secondary-container')).toBe('on-secondary-container')
    expect(contentRoleFor('surface-container-low')).toBe('on-surface')
    expect(contentRoleFor('surface-variant')).toBe('on-surface-variant')
    expect(contentRoleFor('inverse-surface')).toBe('inverse-on-surface')
    expect(contentRoleFor('tertiary-fixed-dim')).toBe('on-tertiary-fixed')
    expect(contentRoleFor('#fff')).toBeUndefined()
    expect(contentRoleFor('transparent')).toBeUndefined()
  })
})
