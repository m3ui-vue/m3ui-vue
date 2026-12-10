import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { h, nextTick, type Component } from 'vue'
import MTopAppBar from '../components/MTopAppBar.vue'
import MNavigationBar from '../components/MNavigationBar.vue'
import MShortNavigationBar from '../components/MShortNavigationBar.vue'
import MNavigationRail from '../components/MNavigationRail.vue'
import MNavigationDrawer from '../components/MNavigationDrawer.vue'
import MSideSheet from '../components/MSideSheet.vue'
import MBottomSheet from '../components/MBottomSheet.vue'
import MBottomAppBar from '../components/MBottomAppBar.vue'
import MDialog from '../components/MDialog.vue'
import MSelect from '../components/MSelect.vue'
import MSearchBar from '../components/MSearchBar.vue'
import MLightbox from '../components/MLightbox.vue'
import MSnackbar from '../components/MSnackbar.vue'
import MNotificationHost from '../components/MNotificationHost.vue'
import { useToast } from '../composables/useToast'
import { useNotification } from '../composables/useNotification'

// Every component on a screen edge pads itself by the --m3-safe-* variables (0 on a plain page), and `safeArea`
// false takes them off

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

const navItems = [{ value: 'a', label: 'A', icon: 'home' }, { value: 'b', label: 'B', icon: 'star' }]

/** The HTML holding the safe-area variables: the component's own, or what it teleported to the body */
function html(component: Component, props: Record<string, unknown>) {
  wrapper = mount(component, { props, attachTo: document.body, global: { stubs: { transition: false } } })
  return document.body.innerHTML
}

const cases: [string, Component, Record<string, unknown>, string[]][] = [
  ['MTopAppBar', MTopAppBar, { title: 'T' }, ['top', 'start', 'end']],
  ['MNavigationBar', MNavigationBar, { modelValue: 'a', items: navItems }, ['bottom', 'start', 'end']],
  ['MShortNavigationBar', MShortNavigationBar, { modelValue: 'a', items: navItems }, ['bottom', 'start', 'end']],
  ['MNavigationRail', MNavigationRail, { modelValue: 'a', items: navItems }, ['start', 'top', 'bottom']],
  ['MNavigationRail (modal panel)', MNavigationRail, { modelValue: 'a', items: navItems, modal: true, expanded: true, hideOnCollapse: true }, ['start', 'top', 'bottom']],
  ['MNavigationDrawer', MNavigationDrawer, { modelValue: true, sections: [{ items: navItems }] }, ['left', 'top', 'bottom']],
  ['MNavigationDrawer (bottom)', MNavigationDrawer, { modelValue: true, sections: [{ items: navItems }], side: 'bottom' }, ['bottom', 'left', 'right']],
  ['MSideSheet', MSideSheet, { modelValue: true, title: 'S' }, ['end', 'top', 'bottom']],
  ['MBottomSheet', MBottomSheet, { modelValue: true }, ['bottom', 'left', 'right']],
  ['MBottomAppBar', MBottomAppBar, {}, ['bottom', 'start', 'end']],
  ['MDialog (fullscreen)', MDialog, { modelValue: true, fullscreen: true, title: 'D' }, ['top', 'bottom', 'start', 'end']],
  ['MSearchBar (fullscreen)', MSearchBar, { expanded: true, variant: 'fullscreen' }, ['top', 'bottom', 'start', 'end']],
  ['MLightbox', MLightbox, { modelValue: true, items: [{ src: 'a.jpg', caption: 'A' }] }, ['top', 'bottom', 'left', 'right']],
]

describe('safe areas', () => {
  for (const [name, component, props, edges] of cases) {
    it(`${name} pads by ${edges.join(', ')}, and not with safeArea false`, () => {
      const on = html(component, props)
      for (const edge of edges) expect(on).toContain(`--m3-safe-${edge}`)
      wrapper!.unmount()
      wrapper = undefined
      document.body.innerHTML = ''
      expect(html(component, { ...props, safeArea: false })).not.toContain('--m3-safe-')
    })
  }

  it('a centered MDialog stays out of them, and not with safeArea false', () => {
    const on = html(MDialog, { modelValue: true, title: 'D' })
    expect(on).toContain('pt-[calc(1rem+var(--m3-safe-top))]')
    expect(on).toContain('calc(100dvh-2rem-var(--m3-safe-top)-var(--m3-safe-bottom))')
    wrapper!.unmount()
    document.body.innerHTML = ''
    expect(html(MDialog, { modelValue: true, title: 'D', safeArea: false })).not.toContain('pt-[calc(1rem+var(--m3-safe-top))]')
  })

  it('a bare fullscreen MDialog leaves them to its content', () => {
    expect(html(MDialog, { modelValue: true, fullscreen: true, bare: true, title: 'D' })).not.toContain('--m3-safe-')
  })

  it('a partial MBottomSheet filling the screen keeps the top one clear', () => {
    html(MBottomSheet, { modelValue: true, partial: true })
    const panel = document.body.querySelector<HTMLElement>('[data-sheet-panel]')!
    expect(panel.style.maxHeight).toBe('calc(100dvh - var(--m3-safe-top))')
  })

  it('the centered MShortNavigationBar adds them to its own side padding', () => {
    html(MShortNavigationBar, { modelValue: 'a', items: navItems, arrangement: 'centered' })
    const nav = document.body.querySelector<HTMLElement>('nav')!
    expect(nav.style.paddingLeft).toBe('calc(25% + var(--m3-safe-left))')
    expect(nav.style.paddingRight).toBe('calc(25% + var(--m3-safe-right))')
  })

  it('toasts and notifications sit 16px past them', () => {
    useToast().show('Hi')
    wrapper = mount(MSnackbar, { attachTo: document.body })
    expect(document.body.innerHTML).toContain('calc(1rem+var(--m3-safe-bottom))')
    wrapper.unmount()
    useNotification().show({ title: 'Hi' })
    wrapper = mount(MNotificationHost, { attachTo: document.body })
    expect(document.body.innerHTML).toContain('calc(1rem+var(--m3-safe-')
  })
})

// Popups keep to the window's part clear of the system bars, as Compose's do (the visible display frame): edge to
// edge, one clamped to the window slid under the status or navigation bar
describe('popups inside the safe areas', () => {
  const insets = { top: '40px', bottom: '48px', left: '0px', right: '30px' }
  function setInsets(on: boolean) {
    for (const [k, v] of Object.entries(insets)) {
      if (on) document.documentElement.style.setProperty(`--m3-safe-${k}`, v)
      else document.documentElement.style.removeProperty(`--m3-safe-${k}`)
    }
    window.dispatchEvent(new Event('resize'))
  }
  afterEach(() => setInsets(false))

  it('safeBounds, fitPopup and dropdownX keep to them', async () => {
    const { safeBounds, safeY, safeX, fitPopup, dropdownX } = await import('../composables/_popupPosition')
    setInsets(true)
    const h = window.innerHeight
    const w = window.innerWidth
    expect(safeBounds()).toEqual({ top: 40, right: w - 30, bottom: h - 48, left: 0 })
    // Clamped against the top: below the status bar, not 8px from the window's edge
    expect(fitPopup([-100], 200, safeY())).toBe(48)
    // Too tall to fit: clamped against the bottom, above the navigation bar
    expect(fitPopup([h - 100], 200, safeY())).toBe(h - 48 - 8 - 200)
    // A dropdown on the right side goes against the safe edge
    expect(dropdownX({ left: w - 40, right: w - 10 }, 200, safeX(), 'start')).toBe(w - 30 - 8 - 200)
    // A number is still the window's length from 0
    expect(fitPopup([-100], 200, h)).toBe(8)
  })

  it('MSelect opens above when only the navigation bar is in the way', async () => {
    const h = window.innerHeight
    const rect = { top: h - 186, bottom: h - 130, left: 16, right: 316, width: 300, height: 56, x: 16, y: h - 186 }
    const original = HTMLElement.prototype.getBoundingClientRect
    HTMLElement.prototype.getBoundingClientRect = () => ({ ...rect, toJSON: () => rect }) as DOMRect
    // The list is placed from its measured height (happy-dom has no layout): two 52px options plus padding
    const height = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => 112 })
    try {
      const open = async () => {
        wrapper = mount(MSelect, { props: { modelValue: 'a', label: 'L', options: navItems }, attachTo: document.body })
        document.querySelector<HTMLElement>('[role=combobox]')!.click()
        await nextTick()
        const list = [...document.body.querySelectorAll<HTMLElement>('.fixed')].find((e) => e.style.top)!
        const top = parseFloat(list.style.top)
        wrapper.unmount()
        wrapper = undefined
        document.body.innerHTML = ''
        return top
      }
      // 122px below the field: the 2-option list (112px) fits there in the window
      expect(await open()).toBe(rect.bottom + 4)
      setInsets(true)
      // Not above a 48px navigation bar
      expect(await open()).toBeLessThan(rect.top)
    } finally {
      HTMLElement.prototype.getBoundingClientRect = original
      if (height) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', height)
    }
  })

  it('a tooltip against the top edge stays below the status bar', async () => {
    const { placeTooltip } = await import('../composables/_tooltipTrigger')
    setInsets(true)
    const trigger = document.createElement('button')
    const tip = document.createElement('div')
    trigger.getBoundingClientRect = () => ({ top: 10, bottom: 34, left: 100, right: 124, width: 24, height: 24 }) as DOMRect
    tip.getBoundingClientRect = () => ({ top: 0, bottom: 32, left: 0, right: 80, width: 80, height: 32 }) as DOMRect
    expect(placeTooltip(trigger, tip, 'top').top).toBe(40 + 6)
  })
})

describe('MNavigationDrawer headerBleed', () => {
  const sections = [{ items: navItems }]
  const header = { header: ({ insetTop }: { insetTop: string }) => h('div', { class: 'cover', style: { paddingTop: insetTop } }, 'Cover') }
  afterEach(() => {
    wrapper?.unmount()
    wrapper = undefined
    document.body.innerHTML = ''
  })
  const panel = () => document.body.querySelector<HTMLElement>('.cover')!.closest<HTMLElement>('[class*="--m3-safe-bottom"]')!

  it('pads the panel below the status bar by default, and gives the header no inset', () => {
    wrapper = mount(MNavigationDrawer, { props: { modelValue: true, sections }, slots: header, attachTo: document.body })
    expect(panel().className).toContain('pt-(--m3-safe-top)')
    expect(document.body.querySelector<HTMLElement>('.cover')!.style.paddingTop).toBe('0px')
  })

  it('with headerBleed, the header reaches the top edge and gets the inset to keep its text clear', () => {
    wrapper = mount(MNavigationDrawer, { props: { modelValue: true, sections, headerBleed: true }, slots: header, attachTo: document.body })
    expect(panel().className).not.toContain('pt-(--m3-safe-top)')
    expect(document.body.querySelector<HTMLElement>('.cover')!.style.paddingTop).toBe('var(--m3-safe-top, 0px)')
  })
})
