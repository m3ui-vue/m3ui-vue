import { describe, it, expect, beforeEach } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import MMenu from '../components/MMenu.vue'
import MContextMenu from '../components/MContextMenu.vue'
import MMenuItem from '../components/MMenuItem.vue'

// APG menu button: the trigger says it opens a menu and whether it's open, the panel is a menu named by its
// trigger, its items are menuitems, a flyout submenu is a menu named by its item
beforeEach(() => { document.body.innerHTML = '' })
const tick = async () => { await nextTick(); await nextTick() }

describe('menu semantics', () => {
  it('MMenu: menu button trigger and a named menu of menuitems', async () => {
    const w = mount(
      defineComponent({ setup: () => () => h(MMenu, null, {
        trigger: () => h('button', { class: 'trigger' }, 'Options'),
        default: () => [h(MMenuItem, null, () => 'Edit'), h(MMenuItem, null, { default: () => 'Share', children: () => h(MMenuItem, null, () => 'Email') })],
      }) }),
      { attachTo: document.body, global: { stubs: { transition: false } } },
    )
    await tick()
    const t = document.querySelector<HTMLElement>('.trigger')!
    expect(t.getAttribute('aria-haspopup')).toBe('menu')
    expect(t.getAttribute('aria-expanded')).toBe('false')
    t.click()
    await tick()
    expect(t.getAttribute('aria-expanded')).toBe('true')
    const menu = document.getElementById(t.getAttribute('aria-controls')!)!
    expect(menu.getAttribute('role')).toBe('menu')
    expect(menu.getAttribute('aria-labelledby')).toBe(t.id)
    const items = menu.querySelectorAll('[role=menuitem]')
    expect(items).toHaveLength(2)
    ;(items[1] as HTMLElement).click()
    await tick()
    const sub = document.querySelector('.m3-submenu')!
    expect(sub.getAttribute('role')).toBe('menu')
    expect(sub.getAttribute('aria-labelledby')).toBe(items[1]!.id)
    w.unmount()
  })

  it('MContextMenu: the panel is a menu', async () => {
    const w = mount(
      defineComponent({ setup: () => () => h(MContextMenu, null, {
        trigger: () => h('div', { class: 'area' }, 'right-click'),
        default: () => [h(MMenuItem, null, () => 'Copy')],
      }) }),
      { attachTo: document.body, global: { stubs: { transition: false } } },
    )
    document.querySelector('.area')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 10, clientY: 10 }))
    await tick()
    const menu = document.querySelector('[role=menu]')!
    expect(menu).not.toBeNull()
    expect(menu.querySelector('[role=menuitem]')!.textContent).toContain('Copy')
    w.unmount()
  })
})
