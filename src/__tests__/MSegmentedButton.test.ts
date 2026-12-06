import { describe, it, expect, vi } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import MSegmentedButton from '../components/MSegmentedButton.vue'

describe('MSegmentedButton', () => {
  it('lets the segments share the width when the group is stretched (a flex column, w-full)', () => {
    const w = mount(MSegmentedButton, { props: { modelValue: 'a', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] } })
    for (const b of w.findAll('button')) expect(b.classes()).toContain('grow')
  })

  it("shrinks into a group narrower than its labels instead of running past it", () => {
    const w = mount(MSegmentedButton, { props: { modelValue: 'a', options: [{ value: 'a', label: 'Classic' }, { value: 'b', label: 'Immersive', icon: 'star' }] } })
    // Capped at its container (a base-layer class, so a consumer's max-w-* still wins), not a utility
    const group = w.find('[role="group"]')
    expect(group.classes()).toContain('m3-segmented')
    expect(group.classes().some((c) => c.startsWith('max-w-'))).toBe(false)
    for (const b of w.findAll('button')) {
      expect(b.classes()).toContain('min-w-0')
      expect(b.findAll('span').at(-1)!.classes()).toEqual(expect.arrayContaining(['min-w-0', 'truncate']))
    }
  })

  it('shows a cut label whole in a tooltip, and only a cut one', async () => {
    vi.useFakeTimers()
    // happy-dom has no layout: "Immersive" overflows its box, "Classic" doesn't
    const sw = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollWidth')
    const cw = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
    Object.defineProperty(HTMLElement.prototype, 'scrollWidth', { configurable: true, get() { return this.textContent === 'Immersive' ? 80 : 50 } })
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return 50 } })
    try {
      const w = mount(MSegmentedButton, {
        props: { modelValue: 'a', options: [{ value: 'a', label: 'Classic' }, { value: 'b', label: 'Immersive' }] },
        attachTo: document.body,
      })
      await nextTick()
      const hover = (b: Element) => b.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse', pointerId: 1, bubbles: true }))
      const [classic, immersive] = w.findAll('button').map((b) => b.element)
      hover(classic!)
      vi.advanceTimersByTime(700)
      expect(classic!.getAttribute('aria-describedby')).toBeNull()
      hover(immersive!)
      vi.advanceTimersByTime(700)
      const id = immersive!.getAttribute('aria-describedby')
      expect(id && document.getElementById(id)?.textContent).toBe('Immersive')
      w.unmount()
    } finally {
      if (sw) Object.defineProperty(HTMLElement.prototype, 'scrollWidth', sw)
      if (cw) Object.defineProperty(HTMLElement.prototype, 'clientWidth', cw)
      vi.useRealTimers()
    }
  })
})
