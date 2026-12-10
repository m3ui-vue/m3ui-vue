import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MFabMenu from '../components/MFabMenu.vue'

const items = [
  { icon: 'mail', label: 'Reply' },
  { icon: 'people', label: 'Reply all' },
  { icon: 'forward', label: 'Forward' },
  { icon: 'snooze', label: 'Snooze' },
]

// happy-dom has no layout: a visible FAB (so following it never finds it scrolled away) and 120px wide rows
const rect = { top: 600, bottom: 656, left: 300, right: 356, width: 56, height: 56, x: 300, y: 600, toJSON() {} } as DOMRect
let rectSpy: ReturnType<typeof vi.spyOn>
let widthSpy: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
  rectSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect)
  widthSpy = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(120)
})
afterEach(() => {
  vi.useRealTimers()
  rectSpy.mockRestore()
  widthSpy.mockRestore()
  document.body.innerHTML = ''
})

const menu = (props: Record<string, unknown> = {}) =>
  mount(MFabMenu, { props: { icon: 'add', items, ...props }, attachTo: document.body })
const rows = () => [...document.body.querySelectorAll<HTMLElement>('button.rounded-full')]
const trigger = (w: ReturnType<typeof menu>) => w.find('button')
const frames = async (n: number) => {
  for (let i = 0; i < n; i++) {
    vi.advanceTimersByTime(16)
    await nextTick()
  }
}
const shown = (el: HTMLElement) => el.style.visibility !== 'hidden'

describe('MFabMenu', () => {
  it('is not modal by default: no scrim, and a click outside or a scroll keeps it open', async () => {
    const w = menu()
    await trigger(w).trigger('click')
    expect(document.body.querySelector('.bg-scrim\\/32')).toBeNull()
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    window.dispatchEvent(new Event('scroll'))
    await frames(2)
    expect(trigger(w).attributes('aria-expanded')).toBe('true')
    expect(w.emitted('update:modelValue')).toEqual([[true]])
    w.unmount()
  })

  it('is modal with `modal`: a scrim, and a click outside closes it', async () => {
    const w = menu({ modal: true })
    await trigger(w).trigger('click')
    expect(document.body.querySelector('.bg-scrim\\/32')).not.toBeNull()
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await nextTick()
    expect(trigger(w).attributes('aria-expanded')).toBe('false')
    w.unmount()
  })

  it('reveals the items one after another from the one nearest the FAB, and hides them farthest first', async () => {
    const w = menu()
    await trigger(w).trigger('click')
    const els = rows()
    expect(els).toHaveLength(4)
    // Not drawn before the stagger reaches them
    expect(els.every((el) => !shown(el))).toBe(true)
    await frames(3)
    expect(shown(els[0]!)).toBe(true)
    expect(shown(els[3]!)).toBe(false)
    // The nearest one is ahead in its own width spring too
    expect(parseFloat(els[0]!.style.width || '120')).toBeGreaterThan(parseFloat(els[1]!.style.width || '0'))
    await frames(60)
    expect(els.every((el) => el.style.width === '' && el.style.opacity === '' && shown(el))).toBe(true)

    await trigger(w).trigger('click')
    await frames(4)
    // The count runs down: the farthest goes first
    expect(parseFloat(els[3]!.style.opacity || '1')).toBeLessThan(parseFloat(els[0]!.style.opacity || '1'))
    await frames(60)
    expect(els.every((el) => !shown(el))).toBe(true)
    // Kept mounted after the first open, like Compose
    expect(rows()).toHaveLength(4)
    w.unmount()
  })

  it('grows each pill\'s real width, past its natural width on an Expressive spring', async () => {
    document.documentElement.dataset.m3MotionScheme = 'expressive'
    const w = menu()
    await trigger(w).trigger('click')
    let max = 0
    for (let i = 0; i < 60; i++) {
      await frames(1)
      max = Math.max(max, parseFloat(rows()[0]!.style.width || '0'))
    }
    // FastSpatial Expressive (damping 0.6) overshoots ~9%
    expect(max).toBeGreaterThan(125)
    delete document.documentElement.dataset.m3MotionScheme
    w.unmount()
  })

  it('morphs the trigger into the close button', async () => {
    const w = menu({ size: 'large' })
    await trigger(w).trigger('click')
    await frames(60)
    const b = trigger(w).element as HTMLElement
    expect(b.style.height).toBe('56px')
    expect(b.style.borderRadius).toBe('28px')
    expect(trigger(w).text()).toContain('close')
    expect(trigger(w).attributes('aria-label')).toBe('Toggle menu')
    w.unmount()
  })

  it('uses the FabMenuBaselineTokens item layout: 56dp rows, 24dp sides, 8dp icon gap, titleMedium, flat, 4dp apart', async () => {
    const w = menu()
    await trigger(w).trigger('click')
    const row = rows()[0]!
    expect(row.className).not.toMatch(/shadow-elevation/)
    expect(row.className).toContain('rounded-full')
    const inner = row.firstElementChild as HTMLElement
    expect(inner.className).toEqual(expect.stringContaining('min-h-14'))
    for (const c of ['px-6', 'gap-2', 'text-title-medium']) expect(inner.classList).toContain(c)
    expect(row.parentElement!.classList).toContain('gap-1')
    w.unmount()
  })

  it('moves focus in from the FAB with Tab or Down, back with Shift+Tab, and Escape closes it', async () => {
    const w = menu()
    await trigger(w).trigger('click')
    await frames(60)
    await trigger(w).trigger('keydown', { key: 'Tab' })
    expect(document.activeElement).toBe(rows()[0])
    rows()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
    expect(document.activeElement).toBe(rows()[1])
    rows()[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    rows()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(document.activeElement).toBe(trigger(w).element)
    await trigger(w).trigger('keydown', { key: 'ArrowDown' })
    rows()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }))
    expect(document.activeElement).toBe(trigger(w).element)

    rows()[0]!.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick()
    await nextTick()
    expect(trigger(w).attributes('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(trigger(w).element)
    w.unmount()
  })

  it('ends with a "Close menu" button for screen readers, Compose\'s custom action on the last item', async () => {
    const w = menu()
    await trigger(w).trigger('click')
    const close = [...document.body.querySelectorAll<HTMLElement>('button.sr-only')].find((b) => b.textContent === 'Close menu')
    expect(close).toBeTruthy()
    close!.click()
    await nextTick()
    expect(trigger(w).attributes('aria-expanded')).toBe('false')
    w.unmount()
  })

  it('follows v-model', async () => {
    const w = menu({ modelValue: true })
    expect(trigger(w).attributes('aria-expanded')).toBe('true')
    await w.setProps({ modelValue: false })
    expect(trigger(w).attributes('aria-expanded')).toBe('false')
    w.unmount()
  })
})
