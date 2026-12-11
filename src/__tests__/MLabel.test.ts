import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MLabel from '../components/MLabel.vue'

// Compose's Label (Label.kt): shown while a press, a drag or a hover is active (HandleInteractions), always with
// isPersistent; no delay, not on focus; placed by the plain tooltip's provider (TooltipAnchorPosition.Above, 4dp).
afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

const label = () => document.querySelector<HTMLElement>('[data-label]')

function make(props: Record<string, unknown> = {}, slots: Record<string, string> = {}) {
  return mount(MLabel, {
    props: { text: '42', ...props },
    slots: { default: '<button class="thumb">thumb</button>', ...slots },
    attachTo: document.body,
  })
}

describe('MLabel', () => {
  it('shows at once while the content is pressed, also when the pointer leaves it mid-drag, and hides on release', async () => {
    const w = make()
    const anchor = w.find('span').element
    expect(label()).toBeNull()
    anchor.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 3, pointerType: 'touch' }))
    await nextTick()
    expect(label()?.textContent?.trim()).toBe('42')
    anchor.dispatchEvent(new PointerEvent('pointerleave', { pointerId: 3, pointerType: 'mouse' }))
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 3 }))
    await nextTick()
    expect(label()).not.toBeNull()
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 3 }))
    await nextTick()
    expect(label()).toBeNull()
    w.unmount()
  })

  it('shows while a mouse hovers, not on keyboard focus', async () => {
    const w = make()
    const anchor = w.find('span').element
    w.find('button').element.focus()
    await nextTick()
    expect(label()).toBeNull()
    anchor.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }))
    await nextTick()
    expect(label()).not.toBeNull()
    anchor.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }))
    await nextTick()
    expect(label()).toBeNull()
    w.unmount()
  })

  it('persistent always shows, placed above the content with the 4dp gap', async () => {
    const w = make({ persistent: true })
    const anchor = w.find('span').element
    anchor.getBoundingClientRect = () => ({ top: 200, bottom: 240, left: 100, right: 140, width: 40, height: 40, x: 100, y: 200, toJSON() {} }) as DOMRect
    await nextTick()
    const el = label()!
    el.getBoundingClientRect = () => ({ top: 0, bottom: 24, left: 0, right: 60, width: 60, height: 24, x: 0, y: 0, toJSON() {} }) as DOMRect
    ;(w.vm as unknown as { reposition: () => void }).reposition()
    await nextTick()
    expect(el.style.top).toBe('172px')
    expect(el.style.left).toBe('90px')
    expect(el.classList.contains('pointer-events-none')).toBe(true)
    w.unmount()
  })

  it('#label replaces the plain tooltip with its own content', async () => {
    const w = make({ persistent: true }, { label: '<b class="mine">custom</b>' })
    await nextTick()
    expect(label()!.querySelector('.mine')).not.toBeNull()
    expect(label()!.querySelector('.bg-inverse-surface')).toBeNull()
    w.unmount()
  })
})
