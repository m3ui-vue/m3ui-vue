import { getCurrentInstance, onBeforeUnmount, readonly, ref, shallowRef, toValue, watch, type MaybeRefOrGetter, type Ref } from 'vue'
import { useEscapeStack } from './_useEscapeStack'
import { haptic } from './haptics'

/*
 * Internal (not exported from index.ts): marquee ("rubber band") selection. Drag out a rectangle on empty space and
 * everything it touches (or fully contains) gets selected, live while dragging. MSelectionBox is the thin public
 * component on top; MFlow, MFloorPlan (and MDrawCanvas's lasso, for the gesture part) each have their own copy today
 * and are meant to move onto this one at a time.
 *
 * Coordinates: everything (the rectangle, the items) is in the container's *content* space: client point →
 * `toContent()`. The default maps through the container's box, border, scroll and an axis-aligned scale transform on
 * it, so cached item rects stay valid while the container scrolls under the pointer (auto-scroll). A zoom/pan canvas
 * passes its own `toContent` (screen → flow/plan units) and gives items in those units.
 *
 * Gesture:
 * - Mouse / pen: primary button on a place `canStart` accepts; it becomes a marquee once the pointer has moved
 *   `threshold` px (screen px, whatever the zoom), so a plain click stays a click (and, by default, clears the
 *   selection like a click on a file manager's background).
 * - Touch: a finger first scrolls, as always. Holding it still for `longPressDelay` ms starts the marquee (with a
 *   haptic tick); moving more than TOUCH_SLOP before that leaves it a scroll. Once started, a non-passive touchmove
 *   listener blocks the page from scrolling (touch-action can't change mid-gesture). `touch: 'off'` disables it.
 * - Modifiers, read at the start: Shift adds to the selection, Ctrl/Cmd toggles, none replaces it.
 * - Escape (through the escape stack, so a dialog around it stays open) cancels and restores the selection the drag
 *   started from. A disabled flip or unmount mid-drag cancels too.
 * - Near the edge of the scroll container (the container itself or its nearest scrolling ancestor) it auto-scrolls,
 *   faster the closer the pointer gets.
 */

export interface MarqueePoint {
  x: number
  y: number
}

export interface MarqueeRect {
  x: number
  y: number
  width: number
  height: number
}

/** `intersect`: an item is hit when it overlaps the rectangle at all. `contain`: only when fully inside it */
export type MarqueeMode = 'intersect' | 'contain'

/** How a gesture combines with the selection it started from */
export type MarqueeOp = 'replace' | 'add' | 'toggle'

export interface MarqueeItem<K> {
  key: K
  /** In content coordinates (the same space as `toContent`'s result) */
  rect: MarqueeRect
}

/** The rectangle spanned by two points, whatever their order */
export function rectFromPoints(a: MarqueePoint, b: MarqueePoint): MarqueeRect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) }
}

/**
 * Whether `item` is hit by the marquee `m`. Intersect is strict (touching edges isn't overlapping, so a zero-size
 * marquee hits nothing); contain is inclusive (an item exactly the marquee's size is inside it).
 */
export function marqueeHits(item: MarqueeRect, m: MarqueeRect, mode: MarqueeMode = 'intersect'): boolean {
  if (mode === 'contain') {
    return item.x >= m.x && item.y >= m.y && item.x + item.width <= m.x + m.width && item.y + item.height <= m.y + m.height
  }
  return item.x < m.x + m.width && item.x + item.width > m.x && item.y < m.y + m.height && item.y + item.height > m.y
}

/** The operation a pointer/keyboard event's modifiers ask for: Shift adds, Ctrl/Cmd toggles, none replaces */
export function marqueeOp(e: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean }): MarqueeOp {
  if (e.shiftKey) return 'add'
  if (e.ctrlKey || e.metaKey) return 'toggle'
  return 'replace'
}

/** The selection after combining `base` (what was selected when the gesture started) with `hits` */
export function resolveSelection<K>(base: readonly K[], hits: readonly K[], op: MarqueeOp): K[] {
  if (op === 'replace') return [...new Set(hits)]
  if (op === 'add') return [...new Set([...base, ...hits])]
  const hit = new Set(hits)
  const inBase = new Set(base)
  return [...base.filter((k) => !hit.has(k)), ...[...hit].filter((k) => !inBase.has(k))]
}

/** A client rect mapped into content space through `toContent` (both corners, so a scale applies to the size too) */
export function clientRectToContent(r: { left: number; top: number; right: number; bottom: number }, toContent: (x: number, y: number) => MarqueePoint): MarqueeRect {
  const a = toContent(r.left, r.top)
  const b = toContent(r.right, r.bottom)
  return rectFromPoints(a, b)
}

/**
 * The default client → content mapping for `el`: its border box on screen, minus its border, divided by an
 * axis-aligned scale transform on it (on-screen size over layout size), plus its scroll.
 */
export function elementToContent(el: HTMLElement, clientX: number, clientY: number): MarqueePoint {
  const r = el.getBoundingClientRect()
  const sx = el.offsetWidth ? r.width / el.offsetWidth : 1
  const sy = el.offsetHeight ? r.height / el.offsetHeight : 1
  return {
    x: (clientX - r.left) / (sx || 1) - el.clientLeft + el.scrollLeft,
    y: (clientY - r.top) / (sy || 1) - el.clientTop + el.scrollTop,
  }
}

/** The element whose scrolling auto-scroll drives: `el` itself or its nearest scrolling ancestor, else the page */
export function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let n: HTMLElement | null = el; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
    const s = getComputedStyle(n)
    const scrollsY = /(auto|scroll|overlay)/.test(s.overflowY) && n.scrollHeight > n.clientHeight
    const scrollsX = /(auto|scroll|overlay)/.test(s.overflowX) && n.scrollWidth > n.clientWidth
    if (scrollsY || scrollsX) return n
  }
  return (document.scrollingElement as HTMLElement | null) ?? document.documentElement
}

/** Speed (px per frame) for a pointer at `pos` along an axis spanning `start`..`end` with an `edge`-px hot zone */
export function edgeSpeed(pos: number, start: number, end: number, edge: number, max: number): number {
  if (edge <= 0) return 0
  if (pos < start + edge) return -max * Math.min(1, (start + edge - pos) / edge)
  if (pos > end - edge) return max * Math.min(1, (pos - (end - edge)) / edge)
  return 0
}

const TOUCH_SLOP = 8
const CONTROLS = 'input, textarea, select, button, a[href], label, [contenteditable]:not([contenteditable="false"])'

export interface UseMarqueeOptions<K> {
  /** The element the gesture starts on and whose content space the rectangle lives in */
  container: Ref<HTMLElement | null | undefined>
  /** The selection: read when a gesture starts, written live while it runs */
  selection: Ref<K[]>
  /** The selectable items, measured once when the marquee starts (content space, so scrolling doesn't stale them) */
  items: () => Iterable<MarqueeItem<K>>
  /**
   * Whether a press may start a marquee. Default: any press that isn't on a form control or link. Components pass
   * "not on an item" (pressing an item usually drags or clicks it).
   */
  canStart?: (e: PointerEvent) => boolean
  /** Client → content mapping. Default `elementToContent(container)` (box, border, scroll, scale) */
  toContent?: (clientX: number, clientY: number) => MarqueePoint
  mode?: MaybeRefOrGetter<MarqueeMode>
  /** Screen px the pointer has to move before a mouse/pen press becomes a marquee (default 4) */
  threshold?: MaybeRefOrGetter<number>
  disabled?: MaybeRefOrGetter<boolean>
  /** Scroll the scroll container when dragging near its edge (default true) */
  autoScroll?: MaybeRefOrGetter<boolean>
  /** Width in px of the edge zone that auto-scrolls (default 40) */
  autoScrollEdge?: number
  /** Top auto-scroll speed in px per frame (default 16) */
  autoScrollSpeed?: number
  /** The element auto-scroll scrolls. Default: the container or its nearest scrolling ancestor */
  scrollContainer?: () => HTMLElement | null
  /** Touch: `'long-press'` (default) holds still to start, so a swipe still scrolls; `'off'` never starts on touch */
  touch?: MaybeRefOrGetter<'long-press' | 'off'>
  /** Hold time in ms before a touch starts the marquee (default 450, as MFlow) */
  longPressDelay?: number
  /** A click (no drag) where a marquee could start applies an empty hit set: clears unless Shift/Ctrl (default true) */
  clearOnClick?: MaybeRefOrGetter<boolean>
  onStart?: (e: PointerEvent) => void
  /** The marquee was released; `selection` holds the result */
  onEnd?: (selection: K[], e: PointerEvent) => void
  /** Escape / disabled / unmount: the selection was restored to `restored` */
  onCancel?: (restored: K[]) => void
  /** A press that became a click instead of a marquee (after `clearOnClick` applied) */
  onClick?: (e: PointerEvent) => void
}

export function useMarquee<K>(options: UseMarqueeOptions<K>) {
  const { container, selection } = options
  /** The rectangle in content space while a marquee is shown, else null */
  const rect = shallowRef<MarqueeRect | null>(null)
  /** A marquee is running (past the threshold / long press) */
  const active = ref(false)
  /** A touch is being held, waiting for the long press */
  const pending = ref(false)

  const toContent = (x: number, y: number): MarqueePoint =>
    options.toContent ? options.toContent(x, y) : container.value ? elementToContent(container.value, x, y) : { x, y }

  let pointerId: number | null = null
  let pointerType = ''
  let startClient: MarqueePoint = { x: 0, y: 0 }
  let lastClient: MarqueePoint = { x: 0, y: 0 }
  let anchor: MarqueePoint = { x: 0, y: 0 }
  let base: K[] = []
  let op: MarqueeOp = 'replace'
  let cached: MarqueeItem<K>[] = []
  let written: K[] = []
  let longPress: ReturnType<typeof setTimeout> | undefined
  let raf = 0
  let scroller: HTMLElement | null = null
  let savedUserSelect = ''

  function write(next: K[]) {
    if (next.length === written.length && next.every((k, i) => k === written[i])) return
    written = next
    selection.value = next
  }

  function update() {
    if (!active.value) return
    const p = toContent(lastClient.x, lastClient.y)
    const r = rectFromPoints(anchor, p)
    rect.value = r
    const mode = toValue(options.mode) ?? 'intersect'
    const hits: K[] = []
    for (const it of cached) if (marqueeHits(it.rect, r, mode)) hits.push(it.key)
    write(resolveSelection(base, hits, op))
  }

  const onScroll = () => update()

  function activate(e: PointerEvent) {
    active.value = true
    pending.value = false
    cached = [...options.items()]
    written = [...selection.value]
    const el = container.value
    try { if (el && pointerId != null) el.setPointerCapture(pointerId) } catch { /* pointer already gone */ }
    savedUserSelect = document.body.style.userSelect
    document.body.style.userSelect = 'none'
    window.getSelection?.()?.removeAllRanges()
    scroller = options.scrollContainer?.() ?? scrollParent(el ?? null)
    const scrollTarget: EventTarget | null = scroller === document.scrollingElement || scroller === document.documentElement ? window : scroller
    scrollTarget?.addEventListener('scroll', onScroll, { passive: true })
    options.onStart?.(e)
    update()
    if (toValue(options.autoScroll) !== false) raf = requestAnimationFrame(tick)
  }

  function tick() {
    raf = 0
    if (!active.value) return
    const s = scroller
    if (s) {
      const page = s === document.scrollingElement || s === document.documentElement
      const box = page ? { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight } : s.getBoundingClientRect()
      const edge = options.autoScrollEdge ?? 40
      const max = options.autoScrollSpeed ?? 16
      const dx = s.scrollWidth > s.clientWidth ? edgeSpeed(lastClient.x, box.left, box.right, edge, max) : 0
      const dy = s.scrollHeight > s.clientHeight ? edgeSpeed(lastClient.y, box.top, box.bottom, edge, max) : 0
      if (dx || dy) {
        const bx = s.scrollLeft
        const by = s.scrollTop
        s.scrollLeft = bx + dx
        s.scrollTop = by + dy
        if (s.scrollLeft !== bx || s.scrollTop !== by) update()
      }
    }
    raf = requestAnimationFrame(tick)
  }

  function teardown() {
    clearTimeout(longPress)
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onCancelPointer)
    if (raf) cancelAnimationFrame(raf)
    raf = 0
    if (active.value) {
      const scrollTarget: EventTarget | null = scroller === document.scrollingElement || scroller === document.documentElement ? window : scroller
      scrollTarget?.removeEventListener('scroll', onScroll)
      document.body.style.userSelect = savedUserSelect
      const el = container.value
      try { if (el && pointerId != null && el.hasPointerCapture?.(pointerId)) el.releasePointerCapture(pointerId) } catch { /* gone */ }
    }
    scroller = null
    active.value = false
    pending.value = false
    rect.value = null
    pointerId = null
    cached = []
  }

  function onDown(e: PointerEvent) {
    if (pointerId != null || toValue(options.disabled)) return
    if (e.pointerType !== 'touch' && e.button !== 0) return
    if (e.pointerType === 'touch' && toValue(options.touch) === 'off') return
    const target = e.target as Element | null
    if (options.canStart ? !options.canStart(e) : target?.closest?.(CONTROLS)) return
    pointerId = e.pointerId
    pointerType = e.pointerType
    startClient = lastClient = { x: e.clientX, y: e.clientY }
    anchor = toContent(e.clientX, e.clientY)
    base = [...selection.value]
    op = marqueeOp(e)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancelPointer)
    if (pointerType === 'touch') {
      pending.value = true
      longPress = setTimeout(() => {
        if (!pending.value || pointerId !== e.pointerId) return
        haptic('longPress')
        activate(e)
      }, options.longPressDelay ?? 450)
    }
  }

  function onMove(e: PointerEvent) {
    if (e.pointerId !== pointerId) return
    lastClient = { x: e.clientX, y: e.clientY }
    if (active.value) return update()
    const moved = Math.hypot(e.clientX - startClient.x, e.clientY - startClient.y)
    if (pointerType === 'touch') {
      // Moved before the long press: it's a scroll, let it be
      if (moved > TOUCH_SLOP) teardown()
      return
    }
    if (moved >= (toValue(options.threshold) ?? 4)) activate(e)
  }

  function suppressNextClick() {
    const stop = (ev: Event) => {
      ev.stopPropagation()
      ev.preventDefault()
    }
    window.addEventListener('click', stop, { capture: true, once: true })
    setTimeout(() => window.removeEventListener('click', stop, { capture: true }))
  }

  function onUp(e: PointerEvent) {
    if (e.pointerId !== pointerId) return
    const wasActive = active.value
    teardown()
    if (wasActive) {
      suppressNextClick()
      options.onEnd?.(selection.value, e)
      return
    }
    if (toValue(options.clearOnClick) !== false) {
      written = [...base]
      write(resolveSelection(base, [], op))
    }
    options.onClick?.(e)
  }

  function onCancelPointer(e: PointerEvent) {
    if (e.pointerId !== pointerId) return
    if (active.value) cancel()
    else teardown()
  }

  /** Stops a running marquee and restores the selection it started from */
  function cancel() {
    if (!active.value && !pending.value) return
    const wasActive = active.value
    teardown()
    if (!wasActive) return
    written = [...base]
    selection.value = [...base]
    options.onCancel?.(selection.value)
  }

  // While a marquee runs, keep the page from scrolling under the finger and the long press from opening a menu
  const onTouchMove = (e: TouchEvent) => {
    if (active.value && e.cancelable) e.preventDefault()
  }
  const onContextMenu = (e: Event) => {
    if (active.value || (pending.value && pointerType === 'touch')) e.preventDefault()
  }

  useEscapeStack(active, cancel)

  watch(container, (el, old) => {
    if (old) {
      old.removeEventListener('pointerdown', onDown)
      old.removeEventListener('touchmove', onTouchMove)
      old.removeEventListener('contextmenu', onContextMenu)
    }
    if (el) {
      el.addEventListener('pointerdown', onDown)
      el.addEventListener('touchmove', onTouchMove, { passive: false })
      el.addEventListener('contextmenu', onContextMenu)
    }
  }, { immediate: true, flush: 'sync' })

  watch(() => toValue(options.disabled), (d) => {
    if (d) cancel()
  })

  if (getCurrentInstance()) {
    onBeforeUnmount(() => {
      cancel()
      teardown()
      const el = container.value
      if (el) {
        el.removeEventListener('pointerdown', onDown)
        el.removeEventListener('touchmove', onTouchMove)
        el.removeEventListener('contextmenu', onContextMenu)
      }
    })
  }

  return {
    rect: readonly(rect),
    active: readonly(active),
    pending: readonly(pending),
    cancel,
    /** Content-space point of a client point, through the same mapping the marquee uses */
    toContent,
  }
}
