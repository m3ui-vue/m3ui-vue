import { describe, it, expect, vi, afterEach } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import {
  clientRectToContent, edgeSpeed, elementToContent, marqueeHits, marqueeOp, rectFromPoints, resolveSelection, useMarquee,
  type MarqueeItem, type UseMarqueeOptions,
} from '../composables/_useMarquee'

function pointer(target: Element | Window, type: string, init: Partial<PointerEventInit> = {}) {
  const ev = new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, pointerId: 1, pointerType: 'mouse', ...init })
  target.dispatchEvent(ev)
  return ev
}

function box(el: HTMLElement, r: { left: number; top: number; width: number; height: number }) {
  el.getBoundingClientRect = () => ({ ...r, x: r.left, y: r.top, right: r.left + r.width, bottom: r.top + r.height, toJSON: () => ({}) }) as DOMRect
}

/** A container at (100, 50) in the viewport, items in content space laid out in a row of 50px squares */
function setup(opts: Partial<UseMarqueeOptions<string>> = {}, initial: string[] = []) {
  const el = document.createElement('div')
  document.body.appendChild(el)
  box(el, { left: 100, top: 50, width: 400, height: 300 })
  const container = ref<HTMLElement | null>(el)
  const selection = ref<string[]>(initial)
  const items: MarqueeItem<string>[] = ['a', 'b', 'c', 'd'].map((key, i) => ({ key, rect: { x: i * 60, y: 0, width: 50, height: 50 } }))
  const scope = effectScope()
  const m = scope.run(() => useMarquee({ container, selection, items: () => items, autoScroll: false, ...opts }))!
  return { el, selection, m, stop: () => { scope.stop(); el.remove() } }
}

afterEach(() => vi.useRealTimers())

describe('marquee math', () => {
  it('normalizes a rectangle dragged in any direction', () => {
    expect(rectFromPoints({ x: 50, y: 40 }, { x: 10, y: 60 })).toEqual({ x: 10, y: 40, width: 40, height: 20 })
  })

  it('intersect hits overlapping items, contain only enclosed ones', () => {
    const m = { x: 40, y: 10, width: 60, height: 20 }
    const a = { x: 0, y: 0, width: 50, height: 50 } // overlaps, not inside
    const b = { x: 50, y: 12, width: 10, height: 10 } // inside
    expect(marqueeHits(a, m, 'intersect')).toBe(true)
    expect(marqueeHits(a, m, 'contain')).toBe(false)
    expect(marqueeHits(b, m, 'intersect')).toBe(true)
    expect(marqueeHits(b, m, 'contain')).toBe(true)
    // Touching edges isn't overlapping; an item exactly the marquee's size is contained
    expect(marqueeHits({ x: 100, y: 10, width: 5, height: 5 }, m, 'intersect')).toBe(false)
    expect(marqueeHits({ ...m }, m, 'contain')).toBe(true)
  })

  it('maps client points through the container box, border, scroll and a scale transform', () => {
    const el = document.createElement('div')
    box(el, { left: 100, top: 50, width: 800, height: 600 })
    Object.defineProperty(el, 'offsetWidth', { value: 400 })
    Object.defineProperty(el, 'offsetHeight', { value: 300 })
    Object.defineProperty(el, 'clientLeft', { value: 2 })
    Object.defineProperty(el, 'clientTop', { value: 2 })
    el.scrollLeft = 30
    el.scrollTop = 70
    // Scaled ×2: 200 screen px from the left edge is 100 layout px, minus the border, plus the scroll
    expect(elementToContent(el, 300, 250)).toEqual({ x: 100 - 2 + 30, y: 100 - 2 + 70 })
    const r = clientRectToContent({ left: 300, top: 250, right: 340, bottom: 290 }, (x, y) => elementToContent(el, x, y))
    expect(r).toEqual({ x: 128, y: 168, width: 20, height: 20 })
  })

  it('reads modifiers: shift adds, ctrl/meta toggles, none replaces', () => {
    expect(marqueeOp({})).toBe('replace')
    expect(marqueeOp({ shiftKey: true })).toBe('add')
    expect(marqueeOp({ ctrlKey: true })).toBe('toggle')
    expect(marqueeOp({ metaKey: true })).toBe('toggle')
  })

  it('combines hits with the starting selection', () => {
    expect(resolveSelection(['a', 'b'], ['b', 'c'], 'replace')).toEqual(['b', 'c'])
    expect(resolveSelection(['a', 'b'], ['b', 'c'], 'add')).toEqual(['a', 'b', 'c'])
    expect(resolveSelection(['a', 'b'], ['b', 'c'], 'toggle')).toEqual(['a', 'c'])
  })

  it('auto-scroll speeds up towards the edge', () => {
    expect(edgeSpeed(200, 0, 400, 40, 16)).toBe(0)
    expect(edgeSpeed(20, 0, 400, 40, 16)).toBe(-8)
    expect(edgeSpeed(400, 0, 400, 40, 16)).toBe(16)
    expect(edgeSpeed(500, 0, 400, 40, 16)).toBe(16)
  })
})

describe('useMarquee', () => {
  it('needs the threshold before starting, so a click stays a click (and clears)', () => {
    const { el, selection, m, stop } = setup({}, ['a'])
    pointer(el, 'pointerdown', { clientX: 300, clientY: 200 })
    pointer(window, 'pointermove', { clientX: 302, clientY: 201 })
    expect(m.active.value).toBe(false)
    pointer(window, 'pointerup', { clientX: 302, clientY: 201 })
    expect(selection.value).toEqual([])
    stop()
  })

  it('selects live while dragging, in content space with scroll', () => {
    const { el, selection, m, stop } = setup()
    el.scrollLeft = 60 // content x = client x - 100 + 60
    pointer(el, 'pointerdown', { clientX: 150, clientY: 100 }) // content (110, 50)
    pointer(window, 'pointermove', { clientX: 120, clientY: 60 }) // content (80, 10): touches b only
    expect(m.active.value).toBe(true)
    expect(m.rect.value).toEqual({ x: 80, y: 10, width: 30, height: 40 })
    expect(selection.value).toEqual(['b'])
    pointer(window, 'pointermove', { clientX: 30, clientY: 60 }) // content (-10, 10): a and b
    expect(selection.value).toEqual(['a', 'b'])
    pointer(window, 'pointerup', { clientX: 30, clientY: 60 })
    expect(m.active.value).toBe(false)
    expect(m.rect.value).toBeNull()
    expect(selection.value).toEqual(['a', 'b'])
    stop()
  })

  it('works through a custom toContent (zoomed canvas)', () => {
    // Content drawn at ×2 from the container's corner: content = (client - origin) / 2
    const { el, selection, stop } = setup({ toContent: (x, y) => ({ x: (x - 100) / 2, y: (y - 50) / 2 }), mode: 'contain' })
    pointer(el, 'pointerdown', { clientX: 100 + 110, clientY: 50 - 10 })
    pointer(window, 'pointermove', { clientX: 100 + 2 * 115, clientY: 50 + 2 * 60 }) // content (55..115, -5..60)
    expect(selection.value).toEqual(['b'])
    stop()
  })

  it('shift adds to and ctrl toggles the starting selection', () => {
    const add = setup({}, ['d'])
    pointer(add.el, 'pointerdown', { clientX: 100, clientY: 60, shiftKey: true })
    pointer(window, 'pointermove', { clientX: 170, clientY: 70 })
    expect(add.selection.value).toEqual(['d', 'a', 'b'])
    pointer(window, 'pointerup', {})
    add.stop()

    const toggle = setup({}, ['a', 'd'])
    pointer(toggle.el, 'pointerdown', { clientX: 100, clientY: 60, ctrlKey: true })
    pointer(window, 'pointermove', { clientX: 170, clientY: 70 })
    expect(toggle.selection.value).toEqual(['d', 'b'])
    pointer(window, 'pointerup', {})
    toggle.stop()
  })

  it('Escape cancels and restores the previous selection', async () => {
    const onCancel = vi.fn()
    const { el, selection, m, stop } = setup({ onCancel }, ['d'])
    pointer(el, 'pointerdown', { clientX: 100, clientY: 60 })
    pointer(window, 'pointermove', { clientX: 230, clientY: 70 })
    expect(selection.value).toEqual(['a', 'b', 'c'])
    await nextTick() // the escape stack registers on the next tick
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(m.active.value).toBe(false)
    expect(selection.value).toEqual(['d'])
    expect(onCancel).toHaveBeenCalledWith(['d'])
    // The release after a cancel doesn't touch the selection
    pointer(window, 'pointerup', {})
    expect(selection.value).toEqual(['d'])
    stop()
  })

  it('does not start where canStart refuses', () => {
    const { el, m, stop } = setup({ canStart: () => false })
    pointer(el, 'pointerdown', { clientX: 100, clientY: 60 })
    pointer(window, 'pointermove', { clientX: 230, clientY: 70 })
    expect(m.active.value).toBe(false)
    stop()
  })

  it('touch: a swipe scrolls, a long press starts the marquee', () => {
    vi.useFakeTimers()
    const { el, selection, m, stop } = setup()
    pointer(el, 'pointerdown', { pointerType: 'touch', clientX: 100, clientY: 60 })
    pointer(window, 'pointermove', { pointerType: 'touch', clientX: 100, clientY: 90 })
    vi.advanceTimersByTime(600)
    expect(m.active.value).toBe(false)
    pointer(window, 'pointerup', { pointerType: 'touch' })

    pointer(el, 'pointerdown', { pointerType: 'touch', clientX: 100, clientY: 60 })
    vi.advanceTimersByTime(500)
    expect(m.active.value).toBe(true)
    const tm = new Event('touchmove', { bubbles: true, cancelable: true })
    el.dispatchEvent(tm)
    expect(tm.defaultPrevented).toBe(true)
    pointer(window, 'pointermove', { pointerType: 'touch', clientX: 170, clientY: 70 })
    expect(selection.value).toEqual(['a', 'b'])
    pointer(window, 'pointerup', { pointerType: 'touch' })
    stop()
  })

  it('auto-scrolls near the edge of the scroll container', () => {
    let frame: FrameRequestCallback | null = null
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frame = cb; return 1 })
    vi.stubGlobal('cancelAnimationFrame', () => { frame = null })
    const scroller = document.createElement('div')
    box(scroller, { left: 100, top: 50, width: 400, height: 300 })
    Object.defineProperty(scroller, 'scrollHeight', { value: 1000 })
    Object.defineProperty(scroller, 'clientHeight', { value: 300 })
    const { el, selection, stop } = setup({ autoScroll: true, scrollContainer: () => scroller })
    // The container is the scrolled content: its content space follows the scroller's scroll
    box(el, { left: 100, top: 50, width: 400, height: 300 })
    el.getBoundingClientRect = () => ({ left: 100, top: 50 - scroller.scrollTop, right: 500, bottom: 1050, width: 400, height: 1000 }) as DOMRect
    pointer(el, 'pointerdown', { clientX: 105, clientY: 55 })
    pointer(window, 'pointermove', { clientX: 120, clientY: 345 }) // 5px from the bottom edge
    expect(frame).not.toBeNull()
    for (let i = 0; i < 3; i++) frame!(0)
    expect(scroller.scrollTop).toBeGreaterThan(0)
    expect(selection.value).toEqual(['a'])
    pointer(window, 'pointerup', {})
    vi.unstubAllGlobals()
    stop()
  })
})
