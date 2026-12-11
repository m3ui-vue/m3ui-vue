import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MToolbar from '../components/MToolbar.vue'

// hideOnScroll (Compose's exitAlwaysScrollBehavior): the toolbar follows the scroll off the bottom edge, clamped
// to its distance from that edge plus its size; when the scroll stops it settles to the nearer end; while it's
// off its place it can't take focus (FloatingToolbar.kt: canFocus = false unless the offset is 0); keyboard focus
// inside keeps it there
afterEach(() => { vi.useRealTimers(); document.body.innerHTML = '' })

function setup() {
  const list = document.createElement('div')
  document.body.appendChild(list)
  const w = mount(MToolbar, { props: { variant: 'floating', hideOnScroll: list }, slots: { default: () => h('button', { class: 'b' }, 'add') }, attachTo: document.body })
  const el = w.element as HTMLElement
  // 64px tall, 4px above the window's bottom edge (768): 68px to go; the rect follows our translateY
  const shift = () => Number(/translateY\((-?[\d.]+)px\)/.exec(el.style.transform)?.[1] ?? 0)
  el.getBoundingClientRect = () => ({ top: 700 + shift(), bottom: 764 + shift(), left: 0, right: 300, width: 300, height: 64, x: 0, y: 700 + shift(), toJSON() {} }) as DOMRect
  const scrollTo = async (top: number) => {
    list.scrollTop = top
    list.dispatchEvent(new Event('scroll'))
    await nextTick()
  }
  return { w, el, shift, scrollTo }
}

describe('MToolbar hideOnScroll', () => {
  it('follows the scroll, clamped, and settles to the nearer end', async () => {
    vi.useFakeTimers()
    const { w, shift, scrollTo } = setup()
    await scrollTo(30)
    expect(shift()).toBe(30)
    await scrollTo(200)
    expect(shift()).toBe(68)
    await scrollTo(170)
    expect(shift()).toBe(38)
    // Stopped at 38 of 68 (more than half): finishes hiding
    vi.advanceTimersByTime(2000)
    await nextTick()
    vi.advanceTimersByTime(2000)
    expect(shift()).toBeCloseTo(68, 0)
    await scrollTo(150)
    vi.advanceTimersByTime(2000)
    await nextTick()
    vi.advanceTimersByTime(2000)
    // 48 of 68 hidden is still more than half; back up to 20 hidden: shows again
    await scrollTo(100)
    vi.advanceTimersByTime(2000)
    await nextTick()
    vi.advanceTimersByTime(2000)
    expect(shift()).toBeCloseTo(0, 0)
    w.unmount()
  })

  it('cannot take focus while off its place', async () => {
    vi.useFakeTimers()
    const { w, el, shift, scrollTo } = setup()
    expect(el.hasAttribute('inert')).toBe(false)
    await scrollTo(30)
    expect(el.hasAttribute('inert')).toBe(true)
    await scrollTo(200)
    expect(shift()).toBe(68)
    expect(el.hasAttribute('inert')).toBe(true)
    await scrollTo(0)
    expect(el.hasAttribute('inert')).toBe(false)
    w.unmount()
  })

  it('keyboard focus inside keeps it there', async () => {
    vi.useFakeTimers()
    const { w, el, shift, scrollTo } = setup()
    const b = el.querySelector<HTMLElement>('.b')!
    vi.spyOn(b, 'matches').mockImplementation((sel: string) => sel === ':focus-visible')
    b.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    await nextTick()
    await scrollTo(400)
    vi.advanceTimersByTime(2000)
    expect(shift()).toBeCloseTo(0, 0)
    expect(el.hasAttribute('inert')).toBe(false)
    w.unmount()
  })
})
