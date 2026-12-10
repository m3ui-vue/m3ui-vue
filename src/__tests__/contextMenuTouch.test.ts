import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { h, nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import MContextMenu from '../components/MContextMenu.vue'
import MMenuItem from '../components/MMenuItem.vue'

// MContextMenu opens on a touch long press too (iOS Safari never sends contextmenu), not twice when Android also
// sends one; `disabled` leaves the page's own menu; `maxHeight` caps the panel
beforeEach(() => { document.body.innerHTML = '' })
afterEach(() => { vi.useRealTimers() })
const tick = async () => { for (let i = 0; i < 3; i++) await nextTick() }

function mountMenu(props: Record<string, unknown> = {}) {
  return mount(MContextMenu, {
    props,
    slots: { trigger: () => h('div', { class: 'area' }, 'area'), default: () => h(MMenuItem, null, () => 'Copy') },
    attachTo: document.body,
    global: { stubs: { transition: false } },
  })
}
const press = (el: Element) => el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, pointerType: 'touch', button: 0, clientX: 30, clientY: 40, bubbles: true }))

describe('MContextMenu touch, disabled, maxHeight', () => {
  it('a touch long press opens it at the finger', async () => {
    vi.useFakeTimers()
    const w = mountMenu()
    const area = document.querySelector('.area')!
    press(area)
    vi.advanceTimersByTime(520)
    await tick()
    expect(document.querySelector('[role=menu]')).not.toBeNull()
    expect(w.emitted('open')).toHaveLength(1)
    // Android's own contextmenu right after doesn't reopen it
    area.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 30, clientY: 40 }))
    await tick()
    expect(w.emitted('open')).toHaveLength(1)
    w.unmount()
  })

  it('longPress false: a long press does nothing', async () => {
    vi.useFakeTimers()
    const w = mountMenu({ longPress: false })
    press(document.querySelector('.area')!)
    vi.advanceTimersByTime(600)
    await tick()
    expect(document.querySelector('[role=menu]')).toBeNull()
    w.unmount()
  })

  it('disabled: right-click shows the page menu (not prevented), nothing opens', async () => {
    const w = mountMenu({ disabled: true })
    const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 5, clientY: 5 })
    document.querySelector('.area')!.dispatchEvent(ev)
    await tick()
    expect(ev.defaultPrevented).toBe(false)
    expect(document.querySelector('[role=menu]')).toBeNull()
    w.unmount()
  })

  it('maxHeight caps the scroller', async () => {
    const w = mountMenu({ maxHeight: 200 })
    document.querySelector('.area')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 5, clientY: 5 }))
    await tick()
    expect(document.querySelector<HTMLElement>('[role=menu] .overscroll-contain')!.style.maxHeight).toContain('200px')
    w.unmount()
  })
})
