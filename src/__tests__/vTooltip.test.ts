import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { defineComponent, h, nextTick, ref, withDirectives } from 'vue'
import { mount } from '@vue/test-utils'
import { vTooltip, type TooltipValue } from '../directives/vTooltip'

// A closing tooltip fades out before it's removed: the open one is the one the element points to
const shown = (el: Element) => {
  const id = el.getAttribute('aria-describedby')
  return id ? document.getElementById(id) : null
}
const pointer = (type: string, pointerType: string, x = 10) =>
  new PointerEvent(type, { pointerType, pointerId: 1, clientX: x, clientY: 10, bubbles: true })

describe('vTooltip', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    vi.useFakeTimers()
  })
  afterEach(() => vi.useRealTimers())

  function host(value: () => TooltipValue, onClick = vi.fn()) {
    const w = mount(defineComponent({
      setup: () => () => withDirectives(h('button', { class: 'btn', onClick }, 'Save'), [[vTooltip, value()]]),
    }), { attachTo: document.body })
    return { w, el: w.element as HTMLElement, onClick }
  }

  it('shows the text on hover after the delay, described by it, and hides on leave', () => {
    const { el } = host(() => 'Save changes')
    el.dispatchEvent(pointer('pointerenter', 'mouse'))
    vi.advanceTimersByTime(599)
    expect(shown(el)).toBeNull()
    vi.advanceTimersByTime(1)
    const tip = shown(el)!
    expect(tip.getAttribute('role')).toBe('tooltip')
    expect(tip.textContent).toBe('Save changes')
    el.dispatchEvent(pointer('pointerleave', 'mouse'))
    expect(el.hasAttribute('aria-describedby')).toBe(false)
  })

  it('takes options, and shows nothing when disabled or empty', () => {
    const { el } = host(() => ({ text: 'Later', delay: 100, placement: 'bottom' }))
    el.dispatchEvent(pointer('pointerenter', 'mouse'))
    vi.advanceTimersByTime(100)
    expect(shown(el)?.textContent).toBe('Later')

    const off = host(() => ({ text: 'Nope', disabled: true }))
    off.el.dispatchEvent(pointer('pointerenter', 'mouse'))
    vi.advanceTimersByTime(600)
    expect(shown(off.el)).toBeNull()
  })

  it('a long press shows it and swallows its click; a tap clicks', async () => {
    const { el, onClick } = host(() => 'Save')
    el.dispatchEvent(pointer('pointerdown', 'touch'))
    window.dispatchEvent(pointer('pointerup', 'touch'))
    el.click()
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(shown(el)).toBeNull()

    el.dispatchEvent(pointer('pointerdown', 'touch'))
    vi.advanceTimersByTime(500)
    expect(shown(el)?.textContent).toBe('Save')
    window.dispatchEvent(pointer('pointerup', 'touch'))
    el.click()
    expect(onClick).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1500)
    expect(shown(el)).toBeNull()
  })

  it('follows a new text while shown, hides when it empties, and cleans up on unmount', async () => {
    const text = ref('One')
    const { w, el } = host(() => text.value)
    el.dispatchEvent(pointer('pointerenter', 'mouse'))
    vi.advanceTimersByTime(600)
    text.value = 'Two'
    await nextTick()
    expect(shown(el)?.textContent).toBe('Two')
    text.value = ''
    await nextTick()
    expect(shown(el)).toBeNull()
    el.dispatchEvent(pointer('pointerenter', 'mouse'))
    vi.advanceTimersByTime(600)
    w.unmount()
    expect(document.querySelector('[role="tooltip"]')).toBeNull()
  })

  it('focus shows it after Tab or arrows, not when a script focuses it after Enter or a click (a dialog opening)', () => {
    const { el } = host(() => 'Save changes')
    // :focus-visible as a browser has it once the focus moved (happy-dom has none)
    const matches = el.matches.bind(el)
    el.matches = (sel: string) => sel === ':focus-visible' || matches(sel)
    const focus = () => { el.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); vi.advanceTimersByTime(700) }
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    focus()
    expect(shown(el)).toBeNull()
    el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    window.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse' }))
    focus()
    expect(shown(el)).toBeNull()
    el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }))
    focus()
    expect(shown(el)!.textContent).toBe('Save changes')
  })
  it('Escape hides it', () => {
    const { el } = host(() => 'Save')
    el.dispatchEvent(pointer('pointerenter', 'mouse'))
    vi.advanceTimersByTime(600)
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(shown(el)).toBeNull()
  })

  describe('caret', () => {
    // Trigger and tooltip boxes, as tooltipCaret.test.ts mocks them (happy-dom has no layout)
    const box = { left: 100, top: 300, width: 40, height: 40 }
    const rect = (r: typeof box) =>
      ({ ...r, right: r.left + r.width, bottom: r.top + r.height, x: r.left, y: r.top, toJSON: () => ({}) }) as DOMRect
    let spy: { mockRestore: () => void }
    beforeEach(() => {
      Object.assign(box, { left: 100, top: 300, width: 40, height: 40 })
      spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
        if (this.getAttribute('role') === 'tooltip') return rect({ left: 0, top: 0, width: 80, height: 32 })
        if (this.classList.contains('btn')) return rect(box)
        return rect({ left: 0, top: 0, width: 0, height: 0 })
      })
    })
    afterEach(() => spy.mockRestore())
    const caretOf = (el: Element) => shown(el)!.querySelector<HTMLElement>('span[aria-hidden="true"]')

    it('draws none unless asked, leaving the tooltip as before', () => {
      const { el } = host(() => ({ text: 'Save' }))
      el.dispatchEvent(pointer('pointerenter', 'mouse'))
      vi.advanceTimersByTime(600)
      expect(shown(el)!.children.length).toBe(0)
      expect(shown(el)!.textContent).toBe('Save')
    })

    it('points at the element middle from the edge facing it, in the tooltip color', () => {
      const { el } = host(() => ({ text: 'Save', caret: true }))
      el.dispatchEvent(pointer('pointerenter', 'mouse'))
      vi.advanceTimersByTime(600)
      const c = caretOf(el)!
      expect(shown(el)!.textContent).toBe('Save')
      expect(c.className).toContain('bg-inverse-surface')
      // tooltip at left 80 (centered on 100..140): the middle 120 is 40px in, the caret 16 wide
      expect(c.style.left).toBe('32px')
      expect(c.style.top).toBe('100%')
      expect(c.style.width).toBe('16px')
      expect(c.style.height).toBe('8px')
      expect(c.style.clipPath).toBe('polygon(0 0, 100% 0, 50% 100%)')
    })

    it('flips with the tooltip, and follows it when it repositions', async () => {
      box.top = 10
      const text = ref('Save')
      const { el } = host(() => ({ text: text.value, caret: true }))
      el.dispatchEvent(pointer('pointerenter', 'mouse'))
      vi.advanceTimersByTime(600)
      let c = caretOf(el)!
      expect(c.style.bottom).toBe('100%')
      expect(c.style.clipPath).toBe('polygon(50% 0, 100% 100%, 0 100%)')

      box.top = 300
      text.value = 'Saved'
      await nextTick()
      expect(shown(el)!.querySelectorAll('span').length).toBe(1)
      c = caretOf(el)!
      expect(c.style.top).toBe('100%')
      expect(c.style.bottom).toBe('')
      expect(c.style.clipPath).toBe('polygon(0 0, 100% 0, 50% 100%)')
    })

    it('beside the element, halfway down; takes a custom size', () => {
      box.left = 300
      const { el } = host(() => ({ text: 'Save', placement: 'left', caret: { width: 20, height: 10 } }))
      el.dispatchEvent(pointer('pointerenter', 'mouse'))
      vi.advanceTimersByTime(600)
      const c = caretOf(el)!
      expect(c.style.left).toBe('100%')
      expect(c.style.top).toBe('6px')
      expect(c.style.width).toBe('10px')
      expect(c.style.height).toBe('20px')
      expect(c.style.clipPath).toBe('polygon(0 0, 100% 50%, 0 100%)')
    })
  })
})
