import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import type { Component } from 'vue'
import MTopAppBar from '../components/MTopAppBar.vue'
import MNavigationBar from '../components/MNavigationBar.vue'
import MShortNavigationBar from '../components/MShortNavigationBar.vue'
import MNavigationRail from '../components/MNavigationRail.vue'
import MNavigationDrawer from '../components/MNavigationDrawer.vue'
import MSideSheet from '../components/MSideSheet.vue'
import MBottomSheet from '../components/MBottomSheet.vue'
import MBottomAppBar from '../components/MBottomAppBar.vue'
import MDialog from '../components/MDialog.vue'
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
