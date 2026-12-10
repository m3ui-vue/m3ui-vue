import { describe, it, expect, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MContextMenu from '../components/MContextMenu.vue'
import MMenuItem from '../components/MMenuItem.vue'

// Opened with a pointer, the panel takes the focus (no item looks focused); opened from the keyboard (the Menu key,
// Shift+F10), the first item does
afterEach(() => { document.body.innerHTML = '' })

function mountMenu() {
  return mount(MContextMenu, {
    attachTo: document.body,
    slots: {
      trigger: () => h('div', { class: 'area' }, 'Right-click'),
      default: () => [h(MMenuItem, { label: 'Cut' }), h(MMenuItem, { label: 'Copy' })],
    },
  })
}
const settle = async () => { for (let i = 0; i < 3; i++) await nextTick() }
const items = () => [...document.body.querySelectorAll<HTMLElement>('.fixed button')]

describe('MContextMenu focus on open', () => {
  it('from a pointer: the panel, then the arrows reach the items', async () => {
    const w = mountMenu()
    w.find('.area').element.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 20, clientY: 20 }))
    await settle()
    const panel = document.activeElement as HTMLElement
    expect(panel.getAttribute('tabindex')).toBe('-1')
    expect(panel.contains(items()[0]!)).toBe(true)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(document.activeElement).toBe(items()[0])
    w.unmount()
  })

  it('from the Menu key: the first item', async () => {
    const w = mountMenu()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true }))
    w.find('.area').element.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }))
    await settle()
    expect(document.activeElement).toBe(items()[0])
    w.unmount()
  })
})
