import { describe, it, expect, vi } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import MSegmentedButton from '../components/MSegmentedButton.vue'

describe('MSegmentedButton', () => {
  it('gives every segment the same width, sharing the group when it is stretched (Compose: weight 1f)', () => {
    const w = mount(MSegmentedButton, { props: { modelValue: 'a', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'Longer' }] } })
    expect(w.find('[role="group"]').classes()).toEqual(expect.arrayContaining(['inline-grid', 'grid-flow-col', 'auto-cols-[minmax(0,1fr)]']))
  })

  it('draws an outline per segment, overlapping by 1px, faded on a disabled one (40px tall in all)', () => {
    const w = mount(MSegmentedButton, { props: { modelValue: 'a', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B', disabled: true }] } })
    expect(w.find('[role="group"]').classes()).not.toContain('border')
    const [a, b] = w.findAll('button')
    expect(a!.classes()).toEqual(expect.arrayContaining(['border', 'border-outline', 'h-10', 'px-3']))
    expect(a!.classes()).not.toContain('-ms-px')
    expect(b!.classes()).toEqual(expect.arrayContaining(['border', 'border-outline/12', '-ms-px']))
  })

  it('keeps room for the icon and shifts a label with no icon back by half of it, so it stays centered', () => {
    const w = mount(MSegmentedButton, { props: { modelValue: 'a', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }, { value: 'c', label: 'C', icon: 'star' }] } })
    const [a, b, c] = w.findAll('button').map((x) => x.find<HTMLElement>('[data-segment-label]').element)
    expect(a!.style.transform).toBe('')
    expect(b!.style.transform).toBe('translateX(calc(-13px * var(--m3-dir, 1)))')
    expect(c!.style.transform).toBe('')
  })

  it('springs the check in (fade + scale from 0 at its bottom-start) and slides the labels, without an icon', async () => {
    const w = mount(MSegmentedButton, { props: { modelValue: 'a', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] }, attachTo: document.body })
    const [a, b] = w.findAll('button').map((x) => x.element)
    // Nothing plays on mount
    expect(w.findAll('*').flatMap((x) => x.element.getAnimations())).toHaveLength(0)
    await w.setProps({ modelValue: 'b' })
    // The old check leaves at once
    expect(a!.querySelector('[data-segment-check]')).toBeNull()
    const check = b!.querySelector<HTMLElement>('[data-segment-check]')!
    expect(check.classList).toContain('origin-bottom-left')
    const frames = check.getAnimations().map((x) => (x.effect as KeyframeEffect).getKeyframes())
    expect(frames.some((f) => Number(f[0]!.opacity) === 0 && Number(f.at(-1)!.opacity) === 1)).toBe(true)
    expect(frames.some((f) => f[0]!.transform === 'scale(0)' && f.at(-1)!.transform === 'scale(1)')).toBe(true)
    const slide = (btn: Element) => (btn.querySelector('[data-segment-label]')!.getAnimations()[0]!.effect as KeyframeEffect).getKeyframes()
    expect([slide(b!)[0]!.transform, slide(b!).at(-1)!.transform]).toEqual(['translateX(-13px)', 'translateX(0px)'])
    expect([slide(a!)[0]!.transform, slide(a!).at(-1)!.transform]).toEqual(['translateX(0px)', 'translateX(-13px)'])
    w.unmount()
  })

  it('crossfades the option icon and the check', async () => {
    const w = mount(MSegmentedButton, { props: { modelValue: 'a', options: [{ value: 'a', label: 'A', icon: 'star' }, { value: 'b', label: 'B', icon: 'home' }] }, attachTo: document.body })
    const b = w.findAll('button')[1]!.element
    const check = b.querySelector<HTMLElement>('[data-segment-check]')!
    const icon = b.querySelector<HTMLElement>('[data-segment-icon]')!
    expect([check.style.opacity, icon.style.opacity]).toEqual(['0', '1'])
    await w.setProps({ modelValue: 'b' })
    expect([check.style.opacity, icon.style.opacity]).toEqual(['1', '0'])
    const ends = (el: HTMLElement) => { const f = (el.getAnimations()[0]!.effect as KeyframeEffect).getKeyframes(); return [Number(f[0]!.opacity), Number(f.at(-1)!.opacity)] }
    expect(ends(check)).toEqual([0, 1])
    expect(ends(icon)).toEqual([1, 0])
    // The label doesn't move: the icon's room is always taken
    expect(b.querySelector('[data-segment-label]')!.getAnimations()).toHaveLength(0)
    w.unmount()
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
