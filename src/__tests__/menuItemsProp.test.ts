import { describe, it, expect, beforeEach, vi } from 'vitest'
import { h, nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import MMenu from '../components/MMenu.vue'
import MContextMenu from '../components/MContextMenu.vue'
import type { MenuItemData } from '../composables/_menuItemData'

// `items` builds the menu from data (the same entries as MMenuBar's): items, submenus, dividers and expressive
// gap groups; choosing one calls its onSelect and emits select
beforeEach(() => { document.body.innerHTML = '' })
const tick = async () => { for (let i = 0; i < 3; i++) await nextTick() }

describe('menu items prop', () => {
  it('MMenu renders the entries and reports the chosen one', async () => {
    const onSelect = vi.fn()
    const items: MenuItemData[] = [
      { label: 'Edit', icon: 'edit', id: 'edit', onSelect },
      { divider: true },
      { label: 'Share', children: [{ label: 'Email', id: 'email' }] },
    ]
    const w = mount(MMenu, { props: { items }, slots: { trigger: () => h('button', { class: 't' }, 'x') }, attachTo: document.body, global: { stubs: { transition: false } } })
    document.querySelector<HTMLElement>('.t')!.click()
    await tick()
    const menu = document.querySelector('[role=menu]')!
    const rows = [...menu.querySelectorAll('[role=menuitem]')]
    expect(rows.map((r) => r.querySelector('[data-m3-menu-label]')!.textContent!.trim())).toEqual(['Edit', 'Share'])
    expect(menu.querySelector('hr')).not.toBeNull()
    expect(rows[1]!.getAttribute('aria-haspopup')).toBe('menu')
    ;(rows[0] as HTMLElement).click()
    await tick()
    expect(onSelect).toHaveBeenCalled()
    expect(w.emitted('select')?.[0]?.[0]).toMatchObject({ id: 'edit' })
    w.unmount()
  })

  it("expressive: divider 'gap' splits the groups", async () => {
    const w = mount(MMenu, {
      props: { variant: 'expressive', items: [{ label: 'A' }, { divider: 'gap' }, { label: 'B' }] },
      slots: { trigger: () => h('button', { class: 't' }, 'x') },
      attachTo: document.body,
      global: { stubs: { transition: false } },
    })
    document.querySelector<HTMLElement>('.t')!.click()
    await tick()
    expect(document.querySelectorAll('[data-m3-menu-group]')).toHaveLength(2)
    w.unmount()
  })

  it('MContextMenu takes items too', async () => {
    const w = mount(MContextMenu, { props: { items: [{ label: 'Copy', id: 'c' }] }, slots: { trigger: () => h('div', { class: 'a' }, 'area') }, attachTo: document.body, global: { stubs: { transition: false } } })
    document.querySelector('.a')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 5, clientY: 5 }))
    await tick()
    document.querySelector<HTMLElement>('[role=menuitem]')!.click()
    await tick()
    expect(w.emitted('select')?.[0]?.[0]).toMatchObject({ id: 'c' })
    w.unmount()
  })
})
